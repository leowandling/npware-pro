import fs from 'fs'
import { createClient } from '@supabase/supabase-js'

const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split(/\r?\n/).filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY)

function parseCsvLine(line) {
  const out = []; let cur = '', inQ = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === '"') { inQ = !inQ } else if (ch === ',' && !inQ) { out.push(cur.trim()); cur = '' } else { cur += ch }
  }
  out.push(cur.trim()); return out
}

const raw = fs.readFileSync('skills_matrix.csv')
const text = (raw[0] === 0xFF && raw[1] === 0xFE) ? raw.toString('utf16le') : raw.toString('utf8').replace(/^\uFEFF/, '')
const lines = text.split(/\r?\n/).filter(l => l.includes(','))
const headers = parseCsvLine(lines[0])
console.log('Detected headers:', headers.slice(0, 12))

const nonSkills = new Set(['Last', 'First', '134 Member', 'aaWR@callsteward.com', 'ALL PEOPLE', 'dispatched by', 'RSS feed'])
const skillCols = headers.map((h, idx) => ({ name: h.replace(/\s+/g, ' ').trim(), idx })).filter(c => c.idx >= 2 && c.name && !nonSkills.has(c.name))

const { data: existingSkills, error: e1 } = await sb.from('skills').select('*')
if (e1) console.error('Skills select error:', e1.message)
const skillMap = new Map((existingSkills || []).map(s => [s.skill_name.toLowerCase(), s.id]))

const toCreate = skillCols.filter(c => !skillMap.has(c.name.toLowerCase())).map(c => ({
  skill_name: c.name, skill_code: c.name.toUpperCase().replace(/[^A-Z0-9]+/g, '_').slice(0, 32),
  requires_cert_expiry: /OSHA|ETCP|CPR|AVIXA|Dante/i.test(c.name),
}))
if (toCreate.length) {
  const { data: inserted, error: e2 } = await sb.from('skills').insert(toCreate).select()
  if (e2) console.error('Skills insert error:', e2.message)
  ;(inserted || []).forEach(s => skillMap.set(s.skill_name.toLowerCase(), s.id))
}

const { data: crew } = await sb.from('crew_members').select('id, first_name, last_name').limit(5000)
const crewMap = new Map((crew || []).map(c => [`${(c.last_name || '').toLowerCase().trim()}|${(c.first_name || '').toLowerCase().trim()}`, c.id]))

const memberIds = [], links = [], seenLinks = new Set()
for (let r = 1; r < lines.length; r++) {
  const cols = parseCsvLine(lines[r])
  const empId = crewMap.get(`${(cols[0] || '').toLowerCase()}|${(cols[1] || '').toLowerCase()}`)
  if (!empId) continue
  if (cols[9] === '134 Member') memberIds.push(empId)
  for (const sc of skillCols) {
    if (cols[sc.idx]) {
      const sid = skillMap.get(sc.name.toLowerCase())
      if (sid && !seenLinks.has(empId + ':' + sid)) { seenLinks.add(empId + ':' + sid); links.push({ employee_id: empId, skill_id: sid, priority_tier: 1 }) }
    }
  }
}

await sb.from('crew_members').update({ is_overhire: true, roster_classification: 'OVERHIRE', home_local_code: null }).neq('id', '00000000-0000-0000-0000-000000000000')
for (let i = 0; i < memberIds.length; i += 200) {
  await sb.from('crew_members').update({ is_overhire: false, roster_classification: 'MEMBER', home_local_code: '134' }).in('id', memberIds.slice(i, i + 200))
}
await sb.from('employee_skills').delete().neq('employee_id', '00000000-0000-0000-0000-000000000000')
for (let i = 0; i < links.length; i += 500) {
  const { error: e3 } = await sb.from('employee_skills').insert(links.slice(i, i + 500))
  if (e3) { console.error('Link insert error:', e3.message); break }
}
console.log(`Synced ${skillMap.size} skills, ${memberIds.length} Local 134 Members, and ${links.length} skill assignments!`)