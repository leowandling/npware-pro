import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'

for (const f of ['.env.local', '.env']) {
  if (fs.existsSync(f)) {
    for (const line of fs.readFileSync(f, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '')
    }
  }
}

const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
const parseCsvLine = (line) => {
  const out = []; let cur = ''; let q = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === '"') { if (q && line[i + 1] === '"') { cur += '"'; i++ } else q = !q }
    else if (ch === ',' && !q) { out.push(cur.trim()); cur = '' }
    else cur += ch
  }
  out.push(cur.trim()); return out
}

const lev = (a, b) => {
  if (Math.abs(a.length - b.length) > 2) return 9
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i])
  for (let j = 0; j <= b.length; j++) dp[0][j] = j
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      dp[i][j] = a[i - 1] === b[j - 1] ? dp[i - 1][j - 1] : 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1])
  return dp[a.length][b.length]
}

const norm = (s) => String(s || '').toLowerCase().replace(/\b(jr|sr|ii|iii|iv)\b\.?/g, '').replace(/[^a-z]/g, '')
const toks = (s) => String(s || '').toLowerCase().replace(/[^a-z\s]/g, ' ').trim().split(/\s+/).filter((t) => t.length > 1)
const close = (a, b) => a === b || (a.length >= 3 && b.length >= 3 && (a.startsWith(b) || b.startsWith(a) || lev(a, b) <= 1))

const lines = fs.readFileSync(process.argv[2], 'utf8').split(/\r?\n/).filter(Boolean)
const headers = parseCsvLine(lines[0]).slice(2)
const csvRows = lines.slice(1).map((l) => {
  const cols = parseCsvLine(l)
  const skills = headers.filter((_, idx) => Boolean(cols[idx + 2])).map((h) => h.replace(/\s+/g, ' ').trim()).filter((h) => h && !/^(aawr@callsteward\.com|all people)$/i.test(h))
  return { last: cols[0] || '', first: cols[1] || '', nLast: norm(cols[0]), nFirst: norm(cols[1]), lToks: toks(cols[0]), fToks: toks(cols[1]), skills }
}).filter((r) => r.nLast && r.skills.length > 0)

const fetchAll = async (q) => {
  const rows = []; let from = 0
  while (true) {
    const { data, error } = await q().range(from, from + 999)
    if (error) throw error; if (!data?.length) break; rows.push(...data); if (data.length < 1000) break; from += 1000
  }
  return rows
}

const crew = await fetchAll(() => sb.from('crew_members').select('id, first_name, last_name, active').neq('active', false))
const { data: allSkills } = await sb.from('skills').select('id, skill_name')
const empSkills = await fetchAll(() => sb.from('employee_skills').select('employee_id, skill_id'))
const hasSkillSet = new Set(empSkills.map((r) => String(r.employee_id)))
const pairSet = new Set(empSkills.map((r) => `${r.employee_id}:${r.skill_id}`))
const skillByName = new Map((allSkills || []).map((s) => [String(s.skill_name).replace(/\s+/g, ' ').trim().toLowerCase(), s]))

const toInsert = []; let matched = 0
for (const w of crew) {
  const wid = String(w.id); if (hasSkillSet.has(wid)) continue
  const wL = norm(w.last_name), wF = norm(w.first_name), wFT = toks(w.first_name), wLT = toks(w.last_name)
  const hit = csvRows.find((c) => {
    const direct = close(wL, c.nLast) && (close(wF, c.nFirst) || wFT.some((a) => c.fToks.some((b) => close(a, b))))
    const swapped = close(wL, c.nFirst) && close(wF, c.nLast)
    const multiLast = wLT.length > 1 && wLT.every((t) => c.lToks.some((ct) => close(t, ct))) && wFT.some((a) => c.fToks.some((b) => close(a, b)))
    return direct || swapped || multiLast
  })
  if (!hit) continue
  matched++
  for (const sk of hit.skills) {
    const s = skillByName.get(sk.toLowerCase())
    if (s && !pairSet.has(`${wid}:${s.id}`)) { pairSet.add(`${wid}:${s.id}`); toInsert.push({ employee_id: wid, skill_id: s.id }) }
  }
}

console.log({ secondPassMatched: matched, rowsToInsert: toInsert.length })
if (process.argv.includes('--apply') && toInsert.length > 0) {
  for (let i = 0; i < toInsert.length; i += 500) {
    const { error } = await sb.from('employee_skills').upsert(toInsert.slice(i, i + 500), { onConflict: 'employee_id,skill_id', ignoreDuplicates: true })
    if (error) console.error('Upsert error:', error.message)
  }
  console.log('Second-pass backfill complete!')
}
