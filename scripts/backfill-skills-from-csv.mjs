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

const nick = { bill: 'william', billy: 'william', will: 'william', bob: 'robert', bobby: 'robert', rob: 'robert', rick: 'richard', dick: 'richard', rich: 'richard', mike: 'michael', jim: 'james', jimmy: 'james', joe: 'joseph', tom: 'thomas', tommy: 'thomas', dan: 'daniel', danny: 'daniel', dave: 'david', steve: 'steven', chris: 'christopher', matt: 'matthew', nick: 'nicholas', tony: 'anthony', ed: 'edward', eddie: 'edward', al: 'alan', alex: 'alexander', andy: 'andrew', ben: 'benjamin', chuck: 'charles', charlie: 'charles', frank: 'francis', greg: 'gregory', jeff: 'jeffrey', jon: 'jonathan', ken: 'kenneth', kenny: 'kenneth', larry: 'lawrence', marty: 'martin', pat: 'patrick', pete: 'peter', phil: 'philip', ray: 'raymond', ron: 'ronald', sam: 'samuel', tim: 'timothy', ted: 'theodore', vince: 'vincent', walt: 'walter', zac: 'zachary', zach: 'zachary' }
const normLast = (s) => String(s || '').toLowerCase().replace(/\b(jr|sr|ii|iii|iv)\b\.?/g, '').replace(/[^a-z]/g, '')
const firstTokens = (s) => {
  const clean = String(s || '').toLowerCase().replace(/"[^"]*"/g, ' ').replace(/\([^)]*\)/g, ' ').replace(/[^a-z\s]/g, ' ').trim().split(/\s+/).filter((t) => t.length > 1)
  const expanded = new Set(clean)
  for (const t of clean) {
    if (nick[t]) expanded.add(nick[t])
    for (const [k, v] of Object.entries(nick)) if (v === t) expanded.add(k)
  }
  return [...expanded]
}

const csvArg = process.argv[2]
const lines = fs.readFileSync(csvArg, 'utf8').split(/\r?\n/).filter(Boolean)
const headers = parseCsvLine(lines[0]).slice(2)
const csvRows = lines.slice(1).map((l) => {
  const cols = parseCsvLine(l)
  const skills = headers.filter((_, idx) => Boolean(cols[idx + 2])).map((h) => h.replace(/\s+/g, ' ').trim()).filter((h) => h && !/^(aawr@callsteward\.com|all people)$/i.test(h))
  return { nLast: normLast(cols[0]), fToks: firstTokens(cols[1]), skills }
}).filter((r) => r.nLast && r.skills.length > 0)

const fetchAll = async (q) => {
  const rows = []; let from = 0
  while (true) {
    const { data, error } = await q().range(from, from + 999)
    if (error) throw error
    if (!data || data.length === 0) break
    rows.push(...data)
    if (data.length < 1000) break
    from += 1000
  }
  return rows
}
const crew = await fetchAll(() => sb.from('crew_members').select('id, first_name, last_name, active').neq('active', false))
const { data: allSkills } = await sb.from('skills').select('id, skill_name')
const empSkills = await fetchAll(() => sb.from('employee_skills').select('employee_id, skill_id'))

const hasSkillSet = new Set((empSkills || []).map((r) => String(r.employee_id)))
const pairSet = new Set((empSkills || []).map((r) => `${r.employee_id}:${r.skill_id}`))
const skillByName = new Map((allSkills || []).map((s) => [String(s.skill_name).replace(/\s+/g, ' ').trim().toLowerCase(), s]))

const byLast = new Map()
for (const r of csvRows) {
  if (!byLast.has(r.nLast)) byLast.set(r.nLast, [])
  byLast.get(r.nLast).push(r)
}

const matched = []
const missingSkillNames = new Set()
for (const w of crew || []) {
  const wid = String(w.id)
  if (hasSkillSet.has(wid)) continue
  const candidates = byLast.get(normLast(w.last_name)) || []
  const wToks = firstTokens(w.first_name)
  const hit = candidates.find((c) => c.fToks.some((t) => wToks.includes(t))) || (candidates.length === 1 ? candidates[0] : null)
  if (!hit) continue
  matched.push({ wid, skills: hit.skills })
  for (const sk of hit.skills) if (!skillByName.has(sk.toLowerCase())) missingSkillNames.add(sk)
}

if (process.argv.includes('--apply')) {
  for (const name of missingSkillNames) {
    const { data: ins } = await sb.from('skills').insert({ skill_name: name }).select('id, skill_name').single()
    if (ins) skillByName.set(name.toLowerCase(), ins)
  }
}

const toInsert = []
for (const m of matched) {
  for (const sk of m.skills) {
    const s = skillByName.get(sk.toLowerCase())
    if (s && !pairSet.has(`${m.wid}:${s.id}`)) { pairSet.add(`${m.wid}:${s.id}`); toInsert.push({ employee_id: m.wid, skill_id: s.id }) }
  }
}

console.log({ matchedTechs: matched.length, newSkills: [...missingSkillNames], rowsToInsert: toInsert.length })
if (process.argv.includes('--apply')) {
  for (let i = 0; i < toInsert.length; i += 500) {
    const { error } = await sb.from('employee_skills').upsert(toInsert.slice(i, i + 500), { onConflict: 'employee_id,skill_id', ignoreDuplicates: true })
    if (error) console.error('Insert error:', error.message)
  }
  console.log('Backfill complete!')
}
