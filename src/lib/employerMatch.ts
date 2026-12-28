export interface EmployerCandidate {
  id: string | number
  legal_name?: string | null
  company_name?: string | null
  name?: string | null
  company?: string | null
  dba_name?: string | null
}

export interface EmployerMatchResult {
  detected_employer_name: string
  matched_employer_id: string | null
  matched_employer_name: string | null
  confidence: 'exact' | 'high' | 'none'
  is_multi_employer: boolean
}

const LEGAL_ENTITY_SUFFIXES = new Set([
  'inc',
  'incorporated',
  'llc',
  'ltd',
  'limited',
  'corp',
  'corporation',
  'co',
  'company',
  'lp',
  'llp',
  'pllc',
  'pc',
  'dba',
  'the',
])

const MULTI_EMPLOYER_RE =
  /\b(multi[\s-]?employer|multiple\s+employers?|area\s+(?:agreement|standards?|wide|rate)|various\s+employers?|all\s+employers?|signatory\s+employers?|independent\s+contractors?|general\s+(?:cba|agreement)|local\s+\d+\s+(?:standard|area|master))\b/i

export function isMultiEmployerOrAreaName(rawName?: string | null): boolean {
  const s = String(rawName || '').trim()
  if (!s) return false
  return MULTI_EMPLOYER_RE.test(s)
}

export function normalizeEmployerName(raw?: string | null): string {
  const tokens = String(raw || '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9\s]+/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 0 && !LEGAL_ENTITY_SUFFIXES.has(t))
  return tokens.join(' ').trim()
}

function buildEmployerAcronym(raw?: string | null): string {
  const words = String(raw || '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^a-zA-Z0-9\s]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 0 && !/^(the|of|and|at|for|inc|llc|corp|ltd|co)$/i.test(w))
  if (words.length < 3) return ''
  const acro = words.map((w) => w[0]).join('').toLowerCase()
  return acro.length >= 3 && acro.length <= 6 ? acro : ''
}

export function getEmployerDisplayName(emp: EmployerCandidate): string {
  return String(
    emp.legal_name || emp.company_name || emp.name || emp.company || emp.dba_name || ''
  ).trim()
}

function getCandidateVariants(emp: EmployerCandidate): string[] {
  const out = new Set<string>()
  for (const field of [emp.legal_name, emp.company_name, emp.name, emp.company, emp.dba_name]) {
    const clean = String(field || '').trim()
    if (clean) out.add(clean)
  }
  return Array.from(out)
}

function containsWholePhrase(haystack: string, needle: string): boolean {
  if (!needle || needle.length < 4) return false
  return ` ${haystack} `.includes(` ${needle} `)
}

/**
 * Case-insensitive, normalized fuzzy matching of a parsed employer name against existing
 * `employers` rows. Returns a match ONLY for exact or unambiguous high-confidence matches,
 * and explicitly skips auto-matching for multi-employer / area agreements.
 */
export function matchEmployerByName(
  rawDetectedName: string | null | undefined,
  employers: EmployerCandidate[]
): EmployerMatchResult {
  const detected = String(rawDetectedName || '').replace(/\s+/g, ' ').trim()
  if (!detected) {
    return {
      detected_employer_name: '',
      matched_employer_id: null,
      matched_employer_name: null,
      confidence: 'none',
      is_multi_employer: false,
    }
  }

  if (isMultiEmployerOrAreaName(detected)) {
    return {
      detected_employer_name: detected,
      matched_employer_id: null,
      matched_employer_name: null,
      confidence: 'none',
      is_multi_employer: true,
    }
  }

  const normDetected = normalizeEmployerName(detected)
  if (!normDetected) {
    return {
      detected_employer_name: detected,
      matched_employer_id: null,
      matched_employer_name: null,
      confidence: 'none',
      is_multi_employer: false,
    }
  }

  const detTokens = normDetected.split(' ').filter((t) => t.length >= 2)
  const scored: Array<{ emp: EmployerCandidate; score: number; exact: boolean }> = []

  for (const emp of employers || []) {
    let bestScore = 0
    let isExact = false

    for (const variant of getCandidateVariants(emp)) {
      const normVar = normalizeEmployerName(variant)
      if (!normVar) continue

      if (normVar === normDetected) {
        bestScore = 1.0
        isExact = true
        break
      }

      // Strong whole-phrase containment (e.g. "Encore Global" <-> "Encore", "Live Nation Worldwide" <-> "Live Nation")
      if (containsWholePhrase(normDetected, normVar) || containsWholePhrase(normVar, normDetected)) {
        const minLen = Math.min(normDetected.length, normVar.length)
        const maxLen = Math.max(normDetected.length, normVar.length)
        const ratio = minLen / maxLen
        const score = ratio >= 0.45 ? 0.92 : 0.85
        if (score > bestScore) bestScore = score
        continue
      }

      // Acronym match (e.g. "SJCC" <-> "San Jose Convention Center")
      const varAcro = buildEmployerAcronym(variant)
      const detAcro = buildEmployerAcronym(detected)
      if (
        (varAcro && normDetected === varAcro) ||
        (detAcro && normVar === detAcro)
      ) {
        const score = 0.88
        if (score > bestScore) bestScore = score
        continue
      }

      // Token overlap similarity
      const varTokens = normVar.split(' ').filter((t) => t.length >= 2)
      if (detTokens.length > 0 && varTokens.length > 0) {
        const varSet = new Set(varTokens)
        const overlap = detTokens.filter((t) => varSet.has(t)).length
        if (overlap > 0) {
          const minCount = Math.min(detTokens.length, varTokens.length)
          const unionCount = new Set([...detTokens, ...varTokens]).size
          const containment = overlap / minCount
          const jaccard = overlap / unionCount
          if ((containment >= 0.75 && jaccard >= 0.45) || (overlap >= 2 && containment >= 0.65 && jaccard >= 0.45)) {
            const score = 0.78 + jaccard * 0.14
            if (score > bestScore) bestScore = score
          }
        }
      }
    }

    if (bestScore >= 0.82) {
      scored.push({ emp, score: bestScore, exact: isExact })
    }
  }

  if (scored.length === 0) {
    return {
      detected_employer_name: detected,
      matched_employer_id: null,
      matched_employer_name: null,
      confidence: 'none',
      is_multi_employer: false,
    }
  }

  scored.sort((a, b) => Number(b.exact) - Number(a.exact) || b.score - a.score)
  const top = scored[0]
  const runnerUp = scored[1]

  // Avoid ambiguous auto-selection if two different employers tie closely without an exact match
  if (!top.exact && runnerUp && top.score - runnerUp.score < 0.06) {
    return {
      detected_employer_name: detected,
      matched_employer_id: null,
      matched_employer_name: null,
      confidence: 'none',
      is_multi_employer: false,
    }
  }

  return {
    detected_employer_name: detected,
    matched_employer_id: String(top.emp.id),
    matched_employer_name: getEmployerDisplayName(top.emp),
    confidence: top.exact ? 'exact' : 'high',
    is_multi_employer: false,
  }
}

/**
 * Lightweight heuristic employer extractor for offline plain-text CBA parsing.
 */
export function detectEmployerFromPlainText(
  rawText: string,
  employers: EmployerCandidate[]
): string {
  const header = String(rawText || '')
    .split(/\r?\n/)
    .slice(0, 30)
    .join('\n')
  if (!header.trim()) return ''

  // Check explicit "Employer:" or "Company:" label
  const labelMatch = header.match(/^(?:employer|company|client)\s*[:\-–]\s*(.+)$/im)
  if (labelMatch?.[1]) return labelMatch[1].trim().slice(0, 90)

  // Check "between <Employer> and <Union>" agreement header
  const betweenMatch = header.match(
    /\bbetween\s+([A-Z][A-Za-z0-9&.,'\-\s]{2,70}?)\s+(?:\([^)]+\)\s+)?and\s+(?:I\.?A\.?T\.?S\.?E\.?|Local\s+\d+|the\s+Union)/i
  )
  if (betweenMatch?.[1]) return betweenMatch[1].trim()

  // Otherwise check if any existing employer name appears cleanly in the header
  const normHeader = normalizeEmployerName(header)
  const sortedEmps = [...(employers || [])].sort(
    (a, b) => getEmployerDisplayName(b).length - getEmployerDisplayName(a).length
  )
  for (const emp of sortedEmps) {
    const disp = getEmployerDisplayName(emp)
    const normDisp = normalizeEmployerName(disp)
    if (normDisp.length >= 4 && containsWholePhrase(normHeader, normDisp)) {
      return disp
    }
  }

  return ''
}

/**
 * Multi-signal employer resolver for Master CBAs & Rate Sheets:
 * 1. Tries AI-detected employer name against `employers`.
 * 2. Falls back to matching against contract title and opening cover text so known employers
 *    match automatically instead of defaulting to Multi-Employer unless genuinely multi-employer.
 */
export function resolveContractEmployerMatch(params: {
  detectedEmployerName?: string | null
  contractTitle?: string | null
  documentText?: string | null
  employers: EmployerCandidate[]
}): EmployerMatchResult {
  const { detectedEmployerName, contractTitle, documentText, employers } = params
  const primary = matchEmployerByName(detectedEmployerName, employers)
  if (primary.matched_employer_id) return primary

  const headerSnippet = String(documentText || '').slice(0, 4000)
  const explicitlyMultiInDoc =
    /\b(multi[\s-]?employer|area\s+standards?\s+agreement|signatory\s+employers?\s+association|various\s+employers?)\b/i.test(
      headerSnippet
    )

  // Try matching known employer from title (e.g. "Encore Global Collective Bargaining Agreement 2026-2029")
  if (contractTitle && (!primary.is_multi_employer || !explicitlyMultiInDoc)) {
    const titleHit = matchEmployerByName(contractTitle, employers)
    if (titleHit.matched_employer_id) {
      return {
        ...titleHit,
        detected_employer_name: primary.detected_employer_name || titleHit.matched_employer_name || '',
      }
    }
    // Also check if any known employer name appears as a whole phrase inside the normalized title
    const normTitle = normalizeEmployerName(contractTitle)
    if (normTitle) {
      const sorted = [...(employers || [])].sort(
        (a, b) => getEmployerDisplayName(b).length - getEmployerDisplayName(a).length
      )
      for (const emp of sorted) {
        const disp = getEmployerDisplayName(emp)
        const normDisp = normalizeEmployerName(disp)
        if (normDisp.length >= 4 && containsWholePhrase(normTitle, normDisp)) {
          return {
            detected_employer_name: primary.detected_employer_name || disp,
            matched_employer_id: String(emp.id),
            matched_employer_name: disp,
            confidence: 'high',
            is_multi_employer: false,
          }
        }
      }
    }
  }

  // Try detecting known employer from cover page / opening text
  if (headerSnippet && (!primary.is_multi_employer || !explicitlyMultiInDoc)) {
    const fromDoc = detectEmployerFromPlainText(headerSnippet, employers)
    if (fromDoc) {
      const docMatch = matchEmployerByName(fromDoc, employers)
      if (docMatch.matched_employer_id) {
        return docMatch
      }
      if (!primary.detected_employer_name) {
        return docMatch
      }
    }
  }

  return primary
}
