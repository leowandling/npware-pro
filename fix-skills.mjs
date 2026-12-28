import fs from 'fs'
import { createClient } from '@supabase/supabase-js'

const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split(/\r?\n/).filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY)

function parseCsvLine(line) {
  const out = []; let cur = '', inQ = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === '"') inQ = !inQ
    else if (ch === ',' && !inQ) { out.push(cur.trim()); cur = '' }
    else cur += ch
  }
  out.push(cur.trim()); return out
}

const raw = fs.readFileSync('skills_matrix.csv')
const text = (raw[0] === 0xFF && raw[1] === 0xFE) ? raw.toString('utf16le') : raw.toString('utf8').replace(/^\uFEFF/, '')
const lines = text.split(/\r?\n/).filter(l => l.includes(','))
const headers = parseCsvLine(lines[0])
const nonSkills = new Set(['Last', 'First', '134 Member', 'aaWR@callsteward.com', 'ALL PEOPLE', 'dispatched by', 'RSS feed'])
const skillCols = headers.map((h, idx) => ({ name: h.replace(/\s+/g, ' ').trim(), idx })).filter(c => c.idx >= 2 && c.name && !nonSkills.has(c.name))

const { data: allSkills } = await sb.from('skills').select('id, skill_name')
const skillMap = new Map((allSkills || []).map(s => [s.skill_name.toLowerCase().trim(), s.id]))
const { data: crew } = await sb.from('crew_members').select('id, first_name, last_name').limit(5000)
const crewMap = new Map((crew || []).map(c => [`${(c.last_name || '').toLowerCase().trim()}|${(c.first_name || '').toLowerCase().trim()}`, c.id]))

const links = [], seen = new Set()
for (let r = 1; r < lines.length; r++) {
  const cols = parseCsvLine(lines[r])
  const empId = crewMap.get(`${(cols[0] || '').toLowerCase()}|${(cols[1] || '').toLowerCase()}`)
  if (!empId) continue
  for (const sc of skillCols) {
    const val = (cols[sc.idx] || '').trim()
    if (val && val.length > 0) {
      const sid = skillMap.get(sc.name.toLowerCase())
      if (sid && !seen.has(empId + ':' + sid)) { seen.add(empId + ':' + sid); links.push({ employee_id: empId, skill_id: sid, priority_tier: 1 }) }
    }
  }
}

const { error: delErr } = await sb.from('employee_skills').delete().not('employee_id', 'is', null)
if (delErr) console.error('Delete error:', delErr.message)
for (let i = 0; i < links.length; i += 500) {
  const { error } = await sb.from('employee_skills').insert(links.slice(i, i + 500))
  if (error) console.error('Insert error:', error.message)
}
const bal = crew.find(c => (c.last_name || '').toLowerCase() === 'ballerini')
const { data: balSk } = await sb.from('employee_skills').select('skills(skill_name)').eq('employee_id', bal.id)
console.log('Total links:', links.length, '| Steven Ballerini skills:', balSk?.map(x => x.skills?.skill_name))