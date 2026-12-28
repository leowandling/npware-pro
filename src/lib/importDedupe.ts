export type RawImportRow = Record<string, unknown>

export interface ExistingEmployeeLike {
  id: string | number
  first_name?: string | null
  last_name?: string | null
  email?: string | null
  phone?: string | null
  sen_number?: number | string | null
}

export interface ExistingPositionLike {
  id?: string | number
  position_title?: string | null
}

export interface ExistingEmployerLike {
  id?: string | number
  name?: string | null
  company_name?: string | null
  legal_name?: string | null
}

export const norm = (s: unknown) => String(s || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '')
export const normPhone = (s: unknown) => {
  const str = String(s || '').trim()
  const num = /e\+/i.test(str) ? String(Math.round(Number(str))) : str
  return num.replace(/\D/g, '').slice(-10)
}
export const cleanCo = (s: unknown) => norm(String(s || '').replace(/\b(inc|llc|corp|ltd|co|company|productions|events|entertainment)\b/gi, ''))

export function parseCsvRows(raw: string): Record<string, string>[] {
  const lines = raw.split(/\r?\n/).map(l => l.trim()).filter(Boolean)
  if (lines.length < 2) return []
  const sep = lines[0].includes('\t') ? '\t' : ','
  const split = (line: string) => {
    const out: string[] = []; let cur = '', q = false
    for (const ch of line) {
      if (ch === '"') q = !q
      else if (ch === sep && !q) { out.push(cur.trim()); cur = '' }
      else cur += ch
    }
    out.push(cur.trim()); return out
  }
  const headers = split(lines[0]).map(h => h.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, ''))
  return lines.slice(1).map(l => {
    const vals = split(l); const obj: Record<string, string> = {}
    headers.forEach((h, i) => { obj[h] = vals[i] || '' })
    return obj
  })
}

export function mapStatusFields(r: RawImportRow) {
  const status = String(r.status || '').trim()
  const ms = String(r.m_s || r.ms || r.member_status || '').trim()
  const stLow = status.toLowerCase()
  const active = !/(archived|inactive|deceased|terminated)/i.test(stLow)
  const isMember = /\bmember\b/i.test(stLow) || /^(y|yes|true|1|m|member)$/i.test(ms)
  const tag = [status && `Status: ${status}`, ms && `M.S.: ${ms}`].filter(Boolean).join(' | ')
  const notes = [tag, r.notes].filter(Boolean).join(' — ')
  return { status, ms, active, is_overhire: !isMember, cs_notes: notes }
}

export function classifyEmployees(incoming: RawImportRow[], existing: ExistingEmployeeLike[]) {
  const seenPhones = new Set(existing.map(e => normPhone(e.phone)).filter(p => p.length === 10));
  return incoming.map((r, idx) => {
    const first = String(r.first || r.first_name || r.firstname || '').trim()
    const last = String(r.last || r.last_name || r.lastname || '').trim()
    const email = String(r.email || r.e_mail_address || '').trim().toLowerCase()
    const phone = normPhone(r.cell || r.phone || r.mobilephone || r.mobile)
    const sen = Number(r.sen || r.sen_number || 0) || null
    const st = mapStatusFields(r)
    const doh = r.d_o_h ? String(r.d_o_h) : r.doh ? String(r.doh) : null
    const address = String(r.street || r.address || '')
    const mapped = { ...r, first_name: first, last_name: last, email, phone, sen_number: sen, doh, address, ...st }
    if (!first || !last || /^(test|recycle)$/i.test(first) || /^(test|recycle)$/i.test(last) || /^\d+$/.test(last)) {
      return { idx, status: 'invalid', reason: 'Blank or test/recycle row', data: mapped, include: false }
    }
    const existingMatch = existing.find(e => (phone.length === 10 && normPhone(e.phone) === phone) || (email && norm(e.email) === norm(email)))
    const dupPhoneInBatch = !existingMatch && phone.length === 10 && seenPhones.has(phone)
    if (phone.length === 10) seenPhones.add(phone)
    if (existingMatch) return { idx, status: 'duplicate', reason: `Matches ${existingMatch.first_name} ${existingMatch.last_name} (email/phone)`, matchId: existingMatch.id, data: mapped, include: false }
    if (dupPhoneInBatch) return { idx, status: 'duplicate', reason: 'Duplicate phone number in upload batch', data: mapped, include: false }
    const sameNames = existing.filter(e => norm(e.first_name) === norm(first) && norm(e.last_name) === norm(last))
    if (sameNames.length > 0) {
      const m = sameNames[0]
      const diff = (email && m.email && norm(m.email) !== norm(email)) || (phone.length === 10 && m.phone && normPhone(m.phone) !== phone)
      return { idx, status: 'collision', reason: diff ? `Same name as #${m.sen_number || m.id} — different contact` : `Same name as #${m.sen_number || m.id} — verify contact`, matchId: m.id, data: mapped, include: false }
    }
    return { idx, status: 'new', reason: st.status ? `New (${st.status})` : 'New technician', data: mapped, include: true }
  })
}


export function classifySkills(incoming: RawImportRow[], existingPos: ExistingPositionLike[], existingCrew: ExistingEmployeeLike[] = []) {
  const seenPos = new Set(existingPos.map(p => norm(p.position_title)))
  const crewByName = new Map<string, ExistingEmployeeLike>()
  existingCrew.forEach(c => {
    const f = norm(String(c.first_name || '').split(/\s+/)[0])
    const l = norm(String(c.last_name || '').replace(/\b(jr|sr|ii|iii|iv)\b/gi, ''))
    if (f && l) crewByName.set(f + '|' + l, c)
  })
  const parsePerson = (r: RawImportRow) => {
    let first = String(r.first || r.first_name || r.firstname || '').trim()
    let last = String(r.last || r.last_name || r.lastname || '').trim()
    const full = String(r.employee || r.name || r.employee_name || r.technician || '').trim()
    if ((!first || !last) && full) {
      if (full.includes(',')) { const [l, f] = full.split(','); last = l.trim(); first = (f || '').trim() }
      else { const parts = full.split(/\s+/); first = parts[0] || ''; last = parts.slice(1).join(' ') }
    }
    return { first, last }
  }
  const flat: RawImportRow[] = []
  const skip = new Set(['first', 'first_name', 'firstname', 'last', 'last_name', 'lastname', 'employee', 'name', 'employee_name', 'technician', 'email', 'phone', 'cell', 'sen', 'sen_number', 'status', 'm_s', 'ms', 'd_o_h', 'doh', 'street', 'address', 'city', 'state', 'zip', 'postal_code', 'notes', 'id', '134_member', 'aawr_callsteward_com', 'all_people', 'dispatched_by', 'rss_feed', 'shpt', 'tsj'])
  incoming.forEach(r => {
    const keys = Object.keys(r)
    const { first, last } = parsePerson(r)
    const skillKey = keys.find(k => /^(skill|skills|position|positions|position_title|skill_name|tech_jobs|job|role|title)$/i.test(k))
    const rawSkill = skillKey ? String(r[skillKey] || '').trim() : ''
    if (rawSkill) {
      rawSkill.split(/[;,|]+/).map(s => s.trim()).filter(Boolean).forEach(s => flat.push({ first_name: first, last_name: last, skill_name: s }))
    } else if (keys.length > 3 && (first || last)) {
      keys.forEach(k => {
        const v = String(r[k] || '').trim()
        if (!skip.has(k) && v && !/^(0|no|n|false|-)$/i.test(v)) { const sName = /^audio\s*a-?2$/i.test(v) || /^audio_a2$/i.test(k) ? 'A-2' : (v.length > 2 && !/^(x|y|yes|true|1)$/i.test(v) ? v : k.replace(/_/g, ' ')); flat.push({ first_name: first, last_name: last, skill_name: sName }); }
      })
    } else { flat.push(r) }
  })
  return flat.map((r, idx) => {
    const rawTitle = String(r.position_title || r.skill_name || r.skill || r.title || '').trim()
    const title = rawTitle.replace(/^(local\s*\d+)\s*[-:]?\s*/i, '').trim()
    const { first, last } = parsePerson(r)
    if (!title) return { idx, status: 'invalid', reason: 'Missing skill title (cols: ' + Object.keys(r).slice(0, 6).join(', ') + ')', data: r, include: false }
    if (first && last) {
      const match = crewByName.get(norm(first.split(/\s+/)[0]) + '|' + norm(last.replace(/\b(jr|sr|ii|iii|iv)\b/gi, '')))
      if (!match) return { idx, status: 'collision', reason: `Crew "${first} ${last}" not found in DB`, data: { ...r, title, first_name: first, last_name: last }, include: false }
      return { idx, status: 'new', reason: `Assign "${title}" -> ${match.first_name} ${match.last_name}`, data: { ...r, title, crew_id: match.id, department: String(r.department || 'Stagehand') }, include: true }
    }
    if (seenPos.has(norm(title))) return { idx, status: 'duplicate', reason: 'Skill already exists', data: { ...r, title }, include: false }
    seenPos.add(norm(title))
    return { idx, status: 'new', reason: 'New skill/position', data: { ...r, title, department: String(r.department || 'Stagehand') }, include: true }
  })
}

export function classifyEmployers(incoming: RawImportRow[], existing: ExistingEmployerLike[]) {
  const seen = new Set(existing.map(e => cleanCo(e.name || e.company_name)))
  return incoming.map((r, idx) => {
    const name = String(r.name || r.company_name || r.employer || r.company || '').trim()
    if (!name) return { idx, status: 'invalid', reason: 'Missing company name', data: r, include: false }
    const key = cleanCo(name)
    if (seen.has(key)) return { idx, status: 'duplicate', reason: 'Employer already exists', data: { ...r, name }, include: false }
    const partial = existing.find(e => { const ek = cleanCo(e.name || e.company_name); return ek.length > 4 && (ek.includes(key) || key.includes(ek)); })
    if (partial) return { idx, status: 'collision', reason: `Similar to "${partial.name || partial.company_name}"`, data: { ...r, name }, include: false }
    seen.add(key)
    return { idx, status: 'new', reason: 'New employer', data: { ...r, name }, include: true }
  })
}


