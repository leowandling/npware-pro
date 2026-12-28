import { NextRequest, NextResponse } from 'next/server'
import { resolveContractEmployerMatch } from '@/lib/employerMatch'
import { loadGlobalParserContext } from '@/lib/globalParserContext'
import {
  extractAnnualIncreasesFromText,
  normalizeAnnualIncreases,
  normalizeClauses,
  type AnnualWageIncrease,
  type ContractClause,
} from '@/lib/masterContracts'
import {
  normalizeContractBenefits,
  normalizeExtractedRules,
  type ExtractedContractBenefits,
  type ExtractedContractRules,
} from '@/lib/rateSheetRules'

const MODELS = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.8-flash']
const MAX_CHUNK_CHARS = 48000

type GeminiContentPart =
  | { text: string }
  | { inline_data: { mime_type: string; data: string } }

interface ExtractedPdfPages {
  pages: string[]
  formattedText: string
  totalChars: number
}

async function extractAllPdfPages(buf: Buffer): Promise<ExtractedPdfPages> {
  try {
    const { extractText } = await import('unpdf')
    const result = await extractText(new Uint8Array(buf), { mergePages: false })
    const rawPages = Array.isArray(result?.text)
      ? result.text.map((p) => String(p || '').trim())
      : [String(result?.text || '').trim()]

    const pages = rawPages.map((p) => p.replace(/\r\n/g, '\n').trim())
    const totalChars = pages.reduce((sum, p) => sum + p.length, 0)
    const formattedText = pages
      .map((pageText, idx) => `[Page ${idx + 1}]\n${pageText}`)
      .join('\n\n')
    return { pages, formattedText, totalChars }
  } catch {
    return { pages: [], formattedText: '', totalChars: 0 }
  }
}

function chunkPagedDocument(pages: string[], maxChars = MAX_CHUNK_CHARS): Array<{ startPage: number; endPage: number; text: string }> {
  const chunks: Array<{ startPage: number; endPage: number; text: string }> = []
  let curParts: string[] = []
  let curLen = 0
  let chunkStartPage = 1

  for (let i = 0; i < pages.length; i++) {
    const pageNum = i + 1
    const block = `[Page ${pageNum}]\n${pages[i]}`
    if (curLen + block.length > maxChars && curParts.length > 0) {
      chunks.push({
        startPage: chunkStartPage,
        endPage: pageNum - 1,
        text: curParts.join('\n\n'),
      })
      curParts = [block]
      curLen = block.length
      chunkStartPage = pageNum
    } else {
      curParts.push(block)
      curLen += block.length + 2
    }
  }

  if (curParts.length > 0) {
    chunks.push({
      startPage: chunkStartPage,
      endPage: pages.length,
      text: curParts.join('\n\n'),
    })
  }
  return chunks
}

function chunkPlainText(rawText: string, maxChars = MAX_CHUNK_CHARS): Array<{ startPage: number; endPage: number; text: string }> {
  const clean = String(rawText || '').replace(/\r\n/g, '\n').trim()
  if (!clean) return []
  if (clean.length <= maxChars) return [{ startPage: 1, endPage: 1, text: clean }]

  const lines = clean.split('\n')
  const chunks: Array<{ startPage: number; endPage: number; text: string }> = []
  let cur: string[] = []
  let curLen = 0
  let idx = 1

  for (const line of lines) {
    if (curLen + line.length + 1 > maxChars && cur.length > 0) {
      chunks.push({ startPage: idx, endPage: idx, text: cur.join('\n') })
      cur = [line]
      curLen = line.length + 1
      idx++
    } else {
      cur.push(line)
      curLen += line.length + 1
    }
  }
  if (cur.length > 0) {
    chunks.push({ startPage: idx, endPage: idx, text: cur.join('\n') })
  }
  return chunks
}

function parseClausesOffline(rawText: string): ContractClause[] {
  const clean = rawText.replace(/\r\n/g, '\n').trim()
  if (!clean) return []

  // Split by explicit [Page N] or legacy --- PAGE N --- markers so offline mode captures exact page numbers
  const pageMarkerRe = /^(?:\[Page\s+(\d+)\]|---\s*PAGE\s+(\d+)\s*---)\s*$/gim
  const markerMatches = Array.from(clean.matchAll(pageMarkerRe))

  const pageSegments: Array<{ page?: number; text: string }> = []
  if (markerMatches.length > 0) {
    if ((markerMatches[0].index ?? 0) > 0) {
      const pre = clean.slice(0, markerMatches[0].index).trim()
      if (pre) pageSegments.push({ page: 1, text: pre })
    }
    for (let i = 0; i < markerMatches.length; i++) {
      const m = markerMatches[i]
      const pageNum = Number(m[1] || m[2])
      const start = (m.index ?? 0) + m[0].length
      const end = i + 1 < markerMatches.length ? (markerMatches[i + 1].index ?? clean.length) : clean.length
      const body = clean.slice(start, end).trim()
      if (body) {
        pageSegments.push({
          page: Number.isFinite(pageNum) && pageNum >= 1 ? pageNum : undefined,
          text: body,
        })
      }
    }
  } else {
    pageSegments.push({ text: clean })
  }

  const clauses: ContractClause[] = []
  let seq = 1
  for (const seg of pageSegments) {
    const chunks = seg.text.split(
      /(?=^(?:ARTICLE|SECTION|CLAUSE|APPENDIX|EXHIBIT|SCHEDULE|SIDE\s+LETTER)\s+[A-Z0-9IVXLCDM.\-]+)/gim
    )
    for (const rawBlock of chunks) {
      const block = rawBlock.trim()
      if (!block) continue
      const lines = block
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
      const first = lines[0] || ''
      const m = first.match(
        /^((?:ARTICLE|SECTION|CLAUSE|APPENDIX|EXHIBIT|SCHEDULE|SIDE\s+LETTER)\s+[A-Z0-9IVXLCDM.\-]+)(?:[\s:—–-]+(.*))?$/i
      )
      const article = m ? m[1].trim() : `Article ${seq}`
      const heading = (m?.[2] || lines[1] || article).trim().slice(0, 140)
      const body = lines.slice(1).join('\n').trim() || block
      clauses.push({
        article,
        heading,
        ...(seg.page ? { page: seg.page } : {}),
        text: body,
      })
      seq++
    }
  }
  return clauses
}

function buildGeminiPrompt(params: {
  knownEmployersList: string[]
  chunkIndex: number
  totalChunks: number
  startPage?: number
  endPage?: number
}): string {
  const { knownEmployersList, chunkIndex, totalChunks, startPage, endPage } = params
  const chunkNote =
    totalChunks > 1
      ? `\nMULTI-PAGE CHUNK ${chunkIndex + 1} OF ${totalChunks} (Pages ${startPage ?? '?'}–${endPage ?? '?'}): Extract EVERY article, section, subsection, appendix, side letter, wage schedule, and benefit clause in this page range WITHOUT skipping or condensing rules. Record the exact numeric page number from each "[Page N]" header.`
      : `\nRecord the exact numeric page number (1-indexed integer) from the "[Page N]" markers or PDF page on every clause in clauses_json.`

  const employersHint =
    knownEmployersList.length > 0
      ? `\nKnown Employers in database (if the CBA is with one of these employers or an affiliate/DBA of one, extract that employer's exact contracting name into detected_employer_name; ONLY use "Multi-Employer / Area Agreement" if the CBA genuinely covers multiple distinct signatory employers/association):\n${knownEmployersList
          .slice(0, 80)
          .map((e) => `- ${e}`)
          .join('\n')}`
      : ''

  return `Extract this Collective Bargaining Agreement (CBA) / Parent Master Contract into strict JSON:
{
  "title": "",
  "detected_employer_name": "",
  "employer_name": "",
  "contract_start_date": "YYYY-MM-DD",
  "contract_end_date": "YYYY-MM-DD",
  "notes": "",
  "default_rules_json": {
    "min_call_hours": null,
    "show_call_hours": null,
    "daily_ot_after_hours": null,
    "weekly_ot_after_hours": null,
    "daily_dt_after_hours": null,
    "ot_multiplier": null,
    "dt_multiplier": null,
    "hdt_multiplier": null,
    "overnight_dt_start": null,
    "overnight_dt_end": null,
    "turnaround_hours": null,
    "meal_penalty_after_hours": null,
    "alert_6th_day": null,
    "alert_7th_day": null,
    "hour_increment": null
  },
  "benefits": {
    "vacation_pct": null,
    "flex_pct": null,
    "ret_401k_pct": null,
    "dues_pct": null,
    "training_fund": null
  },
  "annual_increases_json": [
    {
      "effective_date": "2027-01-01",
      "year_label": "2027",
      "percent": 3.5,
      "cpi_mode": "FIXED",
      "notes": "3.5% general wage increase"
    }
  ],
  "clauses_json": [
    {
      "article": "Article 1",
      "section": "Section 1.1",
      "heading": "Recognition & Jurisdiction",
      "category": "Jurisdiction",
      "page": 1,
      "text": "Faithful summary or verbatim language of the section."
    }
  ]
}
Rules:${chunkNote}
- Extract the specific CBA title (e.g. "Employer / Venue Collective Bargaining Agreement 2026-2029"), contracting employer name into detected_employer_name (mirrored to employer_name), and exact contract_start_date / contract_end_date (YYYY-MM-DD).
- EMPLOYER MATCHING: If the contract names a specific contracting employer, company, or venue operator, put that exact employer name in detected_employer_name. Only set detected_employer_name to "Multi-Employer / Area Agreement" if the agreement genuinely binds multiple unrelated signatory employers or an employer association.
- Extract ALL Articles, Sections, Subsections, Appendices, Exhibits, Wage Schedules, Benefit Schedules, and Side Letters into clauses_json with exact article/appendix identifier, section number (if present), clear heading, short category (e.g. Overtime, Consecutive Days, Meals, Turnaround, Minimums, Show Calls, Holidays, Benefits, Wages, Jurisdiction, Discipline, Safety, Cancellation, Dispatch, Appendix, Side Letter), integer page number, and VERBATIM operative text (never omit numbers, thresholds, times, multipliers, or exceptions).
- EXHAUSTIVE RULE CAPTURE (CRITICAL): Always explicitly capture provisions governing consecutive workdays (6th consecutive day / sixth day, 7th consecutive day / seventh day, workweek rules, Saturday/Sunday premiums), daily & weekly overtime (1.5x), double time (2x / overnight window), turnaround & invaded turnaround, meal windows & penalties, minimum calls & show calls, holidays (named holidays & multipliers), and benefit/fringe funds with exact multipliers verbatim in clauses_json.
- Populate default_rules_json with structured values found in the CBA (leave null for any rule not mentioned):
  - min_call_hours (e.g. 4), show_call_hours (e.g. 3 or 3.5), daily_ot_after_hours (e.g. 8), weekly_ot_after_hours (e.g. 40), daily_dt_after_hours (e.g. 12), ot_multiplier (e.g. 1.5), dt_multiplier (e.g. 2), hdt_multiplier (e.g. 2.5), overnight_dt_start & overnight_dt_end (24h HH:MM e.g. "00:00" & "07:00"), turnaround_hours (e.g. 8 or 10), meal_penalty_after_hours (e.g. 5), alert_6th_day (boolean), alert_7th_day (boolean), hour_increment (0.5 or 1).
- BENEFITS / FRINGES: Extract benefit and fringe percentages into benefits using percentage numbers (e.g. 10 for 10%, 4 for 4%, null if not stated): vacation_pct (Vacation/PTO %), flex_pct (Flex / Health & Welfare %), ret_401k_pct (401k / Annuity / Pension / Retirement %), dues_pct (Working Dues / Check-off %), training_fund (Training & Education Fund %).
- ANNUAL WAGE / COLA SCHEDULE: Extract EVERY multi-year annual wage increase, general increase, or CPI/COLA adjustment mentioned anywhere in the CBA (including appendices and side letters) into annual_increases_json with effective_date (YYYY-MM-DD when known), year_label (e.g. "2027"), numeric percent (e.g. 3.5 for 3.5%, or null if tied purely to a future CPI index), cpi_mode ("FIXED", "CPI_PREVIOUS", or "CPI_LATEST"), and brief operative notes. NEVER include benefit or fringe contribution percentages (such as Flex Plan, Health & Welfare, 401k/Retirement/Pension/Annuity, Vacation %, Training Fund, or Working Dues) in annual_increases_json — put those strictly in benefits.
- Summarize key contract highlights (term, renewal notice window, holiday list, special premiums, side letters) in notes.
- Return valid JSON only.${employersHint}`
}

async function callGeminiContractChunk(
  key: string,
  parts: GeminiContentPart[]
): Promise<{ ok: true; model: string; parsed: Record<string, unknown> } | { ok: false; error: string }> {
  let lastErr = 'Gemini CBA parse failed'
  for (const model of MODELS) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 55000)
    try {
      const res = await fetch(url, {
        method: 'POST',
        signal: ctrl.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.1,
            maxOutputTokens: 16384,
          },
        }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        lastErr = `${model}: ${json?.error?.message || res.status}`
        continue
      }
      const out = json?.candidates?.[0]?.content?.parts?.[0]?.text || ''
      const parsed = JSON.parse(out.replace(/^```json\s*|\s*```$/g, '').trim()) as Record<string, unknown>
      return { ok: true, model, parsed }
    } catch (e: unknown) {
      const isAbort = e instanceof Error && e.name === 'AbortError'
      const msg = e instanceof Error ? e.message : String(e || 'Parse error')
      lastErr = `${model}: ${isAbort ? 'Timed out after 55s' : msg}`
    } finally {
      clearTimeout(timer)
    }
  }
  return { ok: false, error: lastErr }
}

function mergeRulesWithBenefits(
  rules: ExtractedContractRules,
  benefits: ExtractedContractBenefits
): ExtractedContractRules {
  const merged: ExtractedContractRules = { ...rules }
  if (benefits.vacation_pct != null) merged.vacation_pct = benefits.vacation_pct
  if (benefits.flex_pct != null) merged.flex_pct = benefits.flex_pct
  if (benefits.ret_401k_pct != null) merged.ret_401k_pct = benefits.ret_401k_pct
  if (benefits.dues_pct != null) merged.dues_pct = benefits.dues_pct
  if (benefits.training_fund != null) merged.training_fund = benefits.training_fund
  return merged
}

export async function POST(req: NextRequest) {
  const fd = await req.formData()
  const text = String(fd.get('text') || '')
  const mode = String(fd.get('mode') || 'cloud')
  const file = fd.get('file') as File | null

  if (!text.trim() && (!file || file.size === 0)) {
    return NextResponse.json({ error: 'Upload a CBA PDF/text file or paste contract text first.' }, { status: 400 })
  }

  const ctx = await loadGlobalParserContext()

  let fileBuf: Buffer | null = null
  let isPdf = false
  let isPlainTextFile = false
  let extractedPdf: ExtractedPdfPages = { pages: [], formattedText: '', totalChars: 0 }
  let combinedRawText = text.trim()

  if (file && file.size > 0) {
    fileBuf = Buffer.from(await file.arrayBuffer())
    const name = file.name.toLowerCase()
    isPdf = name.endsWith('.pdf') || fileBuf.subarray(0, 5).toString('ascii') === '%PDF-'
    isPlainTextFile = /\.(txt|md|csv|tsv)$/i.test(name)

    if (isPdf) {
      extractedPdf = await extractAllPdfPages(fileBuf)
      if (extractedPdf.totalChars >= 120) {
        combinedRawText = combinedRawText
          ? `${combinedRawText}\n\n${extractedPdf.formattedText}`
          : extractedPdf.formattedText
      }
    } else if (isPlainTextFile) {
      const fileTxt = fileBuf.toString('utf8').trim()
      combinedRawText = combinedRawText ? `${combinedRawText}\n\n${fileTxt}` : fileTxt
    }
  }

  // Deterministic offline mode (supports pasted text, .txt/.md, and text-searchable PDFs across all pages)
  if (mode === 'offline') {
    if (!combinedRawText.trim()) {
      return NextResponse.json(
        { error: 'Offline parser requires pasted text, a .txt/.md file, or a text-searchable PDF. Use AI Parse for scanned PDFs or images.' },
        { status: 400 }
      )
    }
    const clauses_json = normalizeClauses(parseClausesOffline(combinedRawText))
    const baseRules = normalizeExtractedRules({}, combinedRawText)
    const benefits = normalizeContractBenefits({}, combinedRawText)
    const default_rules_json = mergeRulesWithBenefits(baseRules, benefits)
    const annual_increases_json = extractAnnualIncreasesFromText(combinedRawText)
    const dateMatches = combinedRawText.match(/\b(20\d{2}-\d{2}-\d{2})\b/g) || []
    const guessedTitle =
      combinedRawText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .find((l) => l.length > 3 && !/^(?:\[Page\s+\d+\]|---\s*PAGE\s+\d+\s*---)$/i.test(l))
        ?.slice(0, 100) || 'Master CBA Draft'

    const employerMatch = resolveContractEmployerMatch({
      contractTitle: guessedTitle,
      documentText: combinedRawText,
      employers: ctx.employers,
    })

    return NextResponse.json({
      ok: true,
      model: 'offline-parser',
      data: {
        title: guessedTitle,
        employer_name: employerMatch.detected_employer_name,
        detected_employer_name: employerMatch.detected_employer_name,
        matched_employer_id: employerMatch.matched_employer_id,
        matched_employer_name: employerMatch.matched_employer_name,
        employer_match_confidence: employerMatch.confidence,
        is_multi_employer: employerMatch.is_multi_employer,
        contract_start_date: dateMatches[0] || '',
        contract_end_date: dateMatches[1] || '',
        page_count: extractedPdf.pages.length || undefined,
        notes: extractedPdf.pages.length
          ? `Parsed offline across all ${extractedPdf.pages.length} PDF page(s).`
          : 'Parsed offline from plain text.',
        raw_text: combinedRawText,
        default_rules_json,
        benefits,
        annual_increases_json,
        clauses_json,
      },
    })
  }

  const key = process.env.GEMINI_API_KEY
  if (!key) {
    return NextResponse.json({ error: 'Missing GEMINI_API_KEY in .env.local' }, { status: 500 })
  }

  const knownEmployerNames = ctx.employers.map((e) => e.legal_name).filter(Boolean)

  // Decide between page-chunked full text extraction (best for multi-page PDFs with zero truncation)
  // vs inline multimodal PDF/image upload (for scanned image-only PDFs or photos).
  const useChunkedTextMode =
    (isPdf && extractedPdf.totalChars >= 120) ||
    (!isPdf && Boolean(combinedRawText.trim()) && (!fileBuf || isPlainTextFile))

  const chunkResults: Record<string, unknown>[] = []
  let usedModel = MODELS[0]

  if (useChunkedTextMode) {
    const chunks =
      extractedPdf.pages.length > 0
        ? chunkPagedDocument(extractedPdf.pages, MAX_CHUNK_CHARS)
        : chunkPlainText(combinedRawText, MAX_CHUNK_CHARS)

    for (let i = 0; i < chunks.length; i++) {
      const ch = chunks[i]
      const prompt = buildGeminiPrompt({
        knownEmployersList: knownEmployerNames,
        chunkIndex: i,
        totalChunks: chunks.length,
        startPage: ch.startPage,
        endPage: ch.endPage,
      })
      const chunkText =
        i === 0 && text.trim() && isPdf
          ? `${text.trim()}\n\n${ch.text}`
          : ch.text
      const res = await callGeminiContractChunk(key, [{ text: prompt }, { text: chunkText }])
      if (!res.ok) {
        if (chunkResults.length === 0) {
          return NextResponse.json({ error: res.error }, { status: 502 })
        }
        break
      }
      usedModel = res.model
      chunkResults.push(res.parsed)
    }
  } else {
    const prompt = buildGeminiPrompt({
      knownEmployersList: knownEmployerNames,
      chunkIndex: 0,
      totalChunks: 1,
    })
    const parts: GeminiContentPart[] = [{ text: prompt }]
    if (combinedRawText.trim()) parts.push({ text: combinedRawText })
    if (file && fileBuf && fileBuf.length > 0) {
      const name = file.name.toLowerCase()
      const mime = isPdf
        ? 'application/pdf'
        : /\.(jpe?g)$/i.test(name)
          ? 'image/jpeg'
          : name.endsWith('.webp')
            ? 'image/webp'
            : file.type && file.type !== 'application/octet-stream'
              ? file.type
              : 'image/png'
      parts.push({ inline_data: { mime_type: mime, data: fileBuf.toString('base64') } })
    }
    const res = await callGeminiContractChunk(key, parts)
    if (!res.ok) {
      return NextResponse.json({ error: res.error }, { status: 502 })
    }
    usedModel = res.model
    chunkResults.push(res.parsed)
  }

  // Merge all chunks cleanly without losing appendices, side letters, rules, benefits, or COLA schedules
  let title = ''
  let rawDetectedEmployer = ''
  let contract_start_date = ''
  let contract_end_date = ''
  const notesParts: string[] = []
  const mergedAiRules: Record<string, unknown> = {}
  const mergedAiBenefits: Record<string, unknown> = {}
  const rawClausesAll: unknown[] = []
  const rawIncreasesAll: unknown[] = []

  for (const parsed of chunkResults) {
    if (!title && typeof parsed.title === 'string' && parsed.title.trim()) {
      title = parsed.title.trim()
    }
    const candEmp = String(parsed.detected_employer_name || parsed.employer_name || '').trim()
    if (!rawDetectedEmployer && candEmp) {
      rawDetectedEmployer = candEmp
    }
    if (!contract_start_date && typeof parsed.contract_start_date === 'string' && parsed.contract_start_date.trim()) {
      contract_start_date = parsed.contract_start_date.trim()
    }
    if (!contract_end_date && typeof parsed.contract_end_date === 'string' && parsed.contract_end_date.trim()) {
      contract_end_date = parsed.contract_end_date.trim()
    }
    if (typeof parsed.notes === 'string' && parsed.notes.trim()) {
      notesParts.push(parsed.notes.trim())
    }

    const rObj = (parsed.default_rules_json || parsed.rules_json) as Record<string, unknown> | undefined
    if (rObj && typeof rObj === 'object' && !Array.isArray(rObj)) {
      for (const [k, v] of Object.entries(rObj)) {
        if (v !== null && v !== undefined && v !== '' && mergedAiRules[k] === undefined) {
          mergedAiRules[k] = v
        }
      }
    }

    const bObj = parsed.benefits as Record<string, unknown> | undefined
    if (bObj && typeof bObj === 'object' && !Array.isArray(bObj)) {
      for (const [k, v] of Object.entries(bObj)) {
        if (v !== null && v !== undefined && v !== '' && mergedAiBenefits[k] === undefined) {
          mergedAiBenefits[k] = v
        }
      }
    }

    const cls = parsed.clauses_json || parsed.clauses
    if (Array.isArray(cls)) rawClausesAll.push(...cls)

    const incs = parsed.annual_increases_json || parsed.annual_increases
    if (Array.isArray(incs)) rawIncreasesAll.push(...incs)
  }

  // Normalize & deduplicate clauses while preserving page numbers
  const normalizedClausesRaw = normalizeClauses(rawClausesAll)
  const seenClauseKeys = new Set<string>()
  const clauses_json: ContractClause[] = []
  for (const c of normalizedClausesRaw) {
    const keyStr = `${c.article.toLowerCase()}|${(c.section || '').toLowerCase()}|${c.heading.toLowerCase()}|${c.page ?? ''}`
    if (seenClauseKeys.has(keyStr)) continue
    seenClauseKeys.add(keyStr)
    clauses_json.push(c)
  }

  // Combine full text + notes + clauses so deterministic fallbacks catch anything across all pages
  const combinedFallbackText = [
    combinedRawText,
    ...notesParts,
    ...clauses_json.map((c) => `${c.heading}: ${c.text}`),
  ]
    .filter(Boolean)
    .join('\n')

  const baseRules = normalizeExtractedRules(mergedAiRules, combinedFallbackText)
  const benefits = normalizeContractBenefits(
    { ...mergedAiRules, ...mergedAiBenefits },
    combinedFallbackText
  )
  const default_rules_json = mergeRulesWithBenefits(baseRules, benefits)

  // Merge and deduplicate annual wage increases / COLA entries
  const parsedIncreases = normalizeAnnualIncreases(rawIncreasesAll)
  const fallbackIncreases = extractAnnualIncreasesFromText(combinedFallbackText)
  const incSeen = new Set<string>()
  const annual_increases_json: AnnualWageIncrease[] = []
  for (const inc of [...parsedIncreases, ...fallbackIncreases]) {
    const dk = `${inc.effective_date || inc.year_label}|${inc.percent ?? 'cpi'}`
    if (incSeen.has(dk)) continue
    incSeen.add(dk)
    annual_increases_json.push(inc)
  }

  // Improved employer fuzzy matching against employers table (detected name -> title -> cover text)
  const employerMatch = resolveContractEmployerMatch({
    detectedEmployerName: rawDetectedEmployer,
    contractTitle: title,
    documentText: combinedRawText,
    employers: ctx.employers,
  })

  // Preserve complete untruncated raw_text with [Page X] markers (falling back to reconstructed clauses for scanned PDFs)
  const finalRawText =
    combinedRawText.trim() ||
    clauses_json
      .map(
        (c) =>
          `${c.page ? `[Page ${c.page}]\n` : ''}${c.article}${c.section ? `, ${c.section}` : ''} — ${c.heading}\n${c.text}`
      )
      .join('\n\n')

  return NextResponse.json({
    ok: true,
    model: usedModel,
    data: {
      title,
      employer_name: employerMatch.detected_employer_name,
      detected_employer_name: employerMatch.detected_employer_name,
      matched_employer_id: employerMatch.matched_employer_id,
      matched_employer_name: employerMatch.matched_employer_name,
      employer_match_confidence: employerMatch.confidence,
      is_multi_employer: employerMatch.is_multi_employer,
      contract_start_date,
      contract_end_date,
      page_count: extractedPdf.pages.length || undefined,
      chunks_parsed: chunkResults.length,
      notes: notesParts.join('\n\n'),
      raw_text: finalRawText,
      default_rules_json,
      benefits,
      annual_increases_json,
      clauses_json,
    },
  })
}
