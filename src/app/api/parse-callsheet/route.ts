import { extractWorkbookBlocks, extractMatrixCalls, extractStackedDailyFromText, type MatrixCallRow } from '@/lib/excelSheetExtractor'
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { loadGlobalParserContext } from '@/lib/globalParserContext'
import {
  chunkLargeCallSheetText,
  enforceDefaultEndTime,
  localParseCallSheetText,
  normalizeAliasKey,
  normalizeHHMM,
  resolveCanonicalSkillName,
} from '@/lib/parserCore'
import {
  resolveCallLinePay,
  type RateEngineLevelRateRef,
  type RateEngineOverrideRef,
  type RateEnginePositionRef,
} from '@/lib/rateSheetRules'

const MODELS = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.8-flash']

type GeminiContentPart =
  | { text: string }
  | { inline_data: { mime_type: string; data: string } }

interface MsgReaderInstance {
  getFileData(): { subject?: string; body?: string } | null | undefined
}

type MsgReaderConstructor = new (buf: ArrayBufferLike | Uint8Array) => MsgReaderInstance

interface RawParsedCallRow {
  date?: unknown
  start_time?: string | null
  end_time?: string | null
  phase?: unknown
  role_name?: unknown
  qty?: unknown
  silo?: unknown
  notes?: unknown
}

interface RawParsedCallSheet {
  project_name?: string
  job_number?: string
  employer_name?: string
  payroll_company?: string
  venue_name?: string
  start_date?: string
  end_date?: string
  notes?: string
  calls?: RawParsedCallRow[]
  [key: string]: unknown
}

async function extractTextFromPdfBuffer(buf: Buffer): Promise<string> {
  try {
    const { extractText } = await import('unpdf')
    const result = await extractText(new Uint8Array(buf), { mergePages: true })
    if (Array.isArray(result?.text)) return result.text.join('\n').trim()
    return String(result?.text || '').trim()
  } catch {
    return ''
  }
}

async function extractTextFromMsgBuffer(buf: Buffer): Promise<string> {
  try {
    const mod = (await import('@kenjiuno/msgreader')) as unknown as {
      default?: MsgReaderConstructor
    } & MsgReaderConstructor
    const MsgReader: MsgReaderConstructor = mod.default || mod
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)
    const reader = new MsgReader(ab)
    const data = reader.getFileData()
    return [data?.subject || '', data?.body || ''].filter(Boolean).join('\n\n').trim()
  } catch {
    return ''
  }
}

async function callGeminiOnce(params: {
  key: string
  parts: GeminiContentPart[]
}): Promise<{ ok: true; model: string; parsed: RawParsedCallSheet } | { ok: false; error: string }> {
  let lastErr = 'Gemini request failed'
  for (const model of MODELS) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(params.key)}`
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 40000)
    try {
      const res = await fetch(url, {
        method: 'POST',
        signal: ctrl.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: params.parts }],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.1,
            maxOutputTokens: 8192,
          },
        }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        lastErr = `${model}: ${json?.error?.message || res.status}`
        continue
      }
      const out = json?.candidates?.[0]?.content?.parts?.[0]?.text || ''
      const parsed = JSON.parse(out.replace(/^```json\s*|\s*```$/g, '').trim()) as RawParsedCallSheet
      return { ok: true, model, parsed }
    } catch (e: unknown) {
      const isAbort = e instanceof Error && e.name === 'AbortError'
      const msg = e instanceof Error ? e.message : String(e || 'Parse error')
      lastErr = `${model}: ${isAbort ? 'Timed out after 40s' : msg}`
    } finally {
      clearTimeout(timer)
    }
  }
  return { ok: false, error: lastErr }
}

async function loadServerRateSheetContext(params: {
  employerId: string
  rateSheetId: string
}): Promise<{
  error?: string
  status?: number
  positions: RateEnginePositionRef[]
  overrides: RateEngineOverrideRef[]
  levelRates: RateEngineLevelRateRef[]
}> {
  const { employerId, rateSheetId } = params
  if (!rateSheetId) return { positions: [], overrides: [], levelRates: [] }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !key) return { positions: [], overrides: [], levelRates: [] }

  const sb = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  const [rsRes, lrRes, ovRes, posRes] = await Promise.all([
    sb
      .from('contracts')
      .select('id, is_active, employer_id')
      .eq('id', rateSheetId)
      .maybeSingle(),
    sb
      .from('contract_level_rates')
      .select('contract_id, level_number, base_pay_rate, show_call_rate')
      .eq('contract_id', rateSheetId),
    sb
      .from('rate_sheet_position_overrides')
      .select('rate_sheet_id, position_id, override_level, override_hourly_rate')
      .eq('rate_sheet_id', rateSheetId),
    sb.from('positions').select('id, position_title, level_number, default_level'),
  ])

  if (rsRes.data) {
    if (rsRes.data.is_active === false) {
      return {
        error: 'The selected Rate Sheet is inactive. Please pick an active Rate Sheet for this Employer.',
        status: 400,
        positions: [],
        overrides: [],
        levelRates: [],
      }
    }
    if (
      employerId &&
      rsRes.data.employer_id &&
      String(rsRes.data.employer_id) !== String(employerId)
    ) {
      return {
        error: 'The selected Rate Sheet does not belong to the selected Employer.',
        status: 400,
        positions: [],
        overrides: [],
        levelRates: [],
      }
    }
  }

  return {
    positions: (posRes.data || []) as RateEnginePositionRef[],
    overrides: (ovRes.data || []) as RateEngineOverrideRef[],
    levelRates: (lrRes.data || []) as RateEngineLevelRateRef[],
  }
}

function attachResolvedCallRates<
  T extends {
    role_name: string
    alias_position_id?: number | string | null
  },
>(
  calls: T[],
  rateCtx: {
    rateSheetId: string
    positions: RateEnginePositionRef[]
    overrides: RateEngineOverrideRef[]
    levelRates: RateEngineLevelRateRef[]
  }
) {
  if (!rateCtx.rateSheetId || rateCtx.positions.length === 0) return calls

  const posById = new Map(rateCtx.positions.map((p) => [String(p.id), p]))
  const posByNormTitle = new Map(
    rateCtx.positions.map((p) => [normalizeAliasKey(p.position_title), p])
  )
  const ovByPosId = new Map(
    rateCtx.overrides
      .filter((o) => o.position_id != null)
      .map((o) => [String(o.position_id), o])
  )

  return calls.map((call) => {
    const pos =
      (call.alias_position_id != null ? posById.get(String(call.alias_position_id)) : undefined) ||
      posByNormTitle.get(normalizeAliasKey(call.role_name)) ||
      null
    if (!pos) return call
    const resolved = resolveCallLinePay({
      position: pos,
      override: ovByPosId.get(String(pos.id)) || null,
      levelRates: rateCtx.levelRates,
      rateSheetId: rateCtx.rateSheetId,
    })
    return {
      ...call,
      position_id: Number(pos.id),
      resolved_level: resolved.levelNumber,
      base_pay_rate: resolved.basePayRate,
      show_call_rate: resolved.showCallRate,
      is_rate_override: resolved.isOverride,
    }
  })
}

export async function POST(req: NextRequest) {
  const fd = await req.formData()
  const mode = String(fd.get('mode') || 'cloud')
  const employerId = String(fd.get('employerId') || fd.get('employer_id') || '').trim()
  const rateSheetId = String(fd.get('rateSheetId') || fd.get('rate_sheet_id') || '').trim()
  const requireEmployer = String(fd.get('requireEmployer') ?? 'false') === 'true'
  const rawTextInput = String(fd.get('text') || '')
  const customRules = String(fd.get('customRules') || '').trim()
  const employerFormatHint = String(fd.get('employerFormatHint') || '').trim()
  const expandShorthand = String(fd.get('expandShorthand') ?? 'true') === 'true'
  const splitByRoomSilo = String(fd.get('splitByRoomSilo') ?? 'false') === 'true'
  const file = fd.get('file') as File | null

  if ((requireEmployer || Boolean(rateSheetId)) && !employerId) {
    return NextResponse.json(
      { error: 'Please select an Employer before parsing a call sheet.' },
      { status: 400 }
    )
  }

  const [ctx, rateCtx] = await Promise.all([
    loadGlobalParserContext(),
    loadServerRateSheetContext({ employerId, rateSheetId }),
  ])
  if (rateCtx.error) {
    return NextResponse.json({ error: rateCtx.error }, { status: rateCtx.status || 400 })
  }
  const anchorDate = /^\d{4}-\d{2}-\d{2}$/.test(String(fd.get('anchorDate') || '')) ? String(fd.get('anchorDate')) : new Date().toISOString().slice(0, 10)
  const rawDefaultEndTime = String(fd.get('defaultEndTime') || ctx.globalSettings.default_call_end_time || '23:59').trim()
  const defaultEndTime = !rawDefaultEndTime || rawDefaultEndTime === '00:00' ? '23:59' : (normalizeHHMM(rawDefaultEndTime, '23:59') || '23:59')
  const stripPrefixes = ctx.globalSettings.strip_venue_prefixes !== false
  let excelSheetNames: string[] = []
  let matrixCalls: MatrixCallRow[] = []

  // Prepare file / text payload cleanly (supporting PDF, MSG, EML, CSV/TXT, Images)
  let extractedFileText = ''
  let inlineAttachment: { mime_type: string; data: string } | null = null
  let isPdf = false
  let isScannedPdf = false

  if (file && file.size > 0) {
    const buf = Buffer.from(await file.arrayBuffer())
    const name = file.name.toLowerCase()
    isPdf = name.endsWith('.pdf') || buf.subarray(0, 5).toString('ascii') === '%PDF-'
    if (isPdf) {
      inlineAttachment = { mime_type: 'application/pdf', data: buf.toString('base64') }
      extractedFileText = await extractTextFromPdfBuffer(buf)
      if (!extractedFileText || extractedFileText.length < 20) {
        isScannedPdf = true
      }
    } else if (name.endsWith('.msg')) {
      extractedFileText = await extractTextFromMsgBuffer(buf)
    } else if (name.endsWith('.eml')) {
      const rawEml = buf.toString('utf8')
      extractedFileText = rawEml.slice(0, 40000)
      const pdfMatch = rawEml.match(
        /Content-Type:\s*application\/pdf[\s\S]*?Content-Transfer-Encoding:\s*base64\s+([A-Za-z0-9+/=\r\n]+)/i
      )
      if (pdfMatch?.[1]) {
        inlineAttachment = {
          mime_type: 'application/pdf',
          data: pdfMatch[1].replace(/\s+/g, ''),
        }
      }
    } else if (/\.(xlsx|xls|xlsm|ods|csv|tsv)$/i.test(name)) {
      const blocks = extractWorkbookBlocks(buf)
      excelSheetNames = blocks.map((b) => b.sheetName)
      matrixCalls = extractMatrixCalls(buf, { anchorDate, defaultEndTime })
      extractedFileText = blocks.map((b) => b.text).join('\n\n')
    } else if (/\.(csv|txt|tsv|md)$/i.test(name)) {
      const raw = buf.toString('utf8')
      extractedFileText = name.endsWith('.csv')
        ? raw
            .split(/\r?\n/)
            .map((r) =>
              r
                .split(',')
                .map((c) => c.trim())
                .join(' | ')
            )
            .join('\n')
        : raw
    } else {
      const mime = file.type && file.type !== 'application/octet-stream' ? file.type : 'image/png'
      inlineAttachment = { mime_type: mime, data: buf.toString('base64') }
    }
  }

  const combinedText = [rawTextInput.trim(), extractedFileText.trim()].filter(Boolean).join('\n\n')

  const runLocalFallback = (warning?: string) => {
    if (isScannedPdf && !combinedText) {
      return NextResponse.json(
        {
          error:
            'This PDF appears to be a scanned image with no selectable text. Use AI Parse Call Sheet (Vision OCR) or paste text manually.',
          isScannedPdf: true,
          warning,
        },
        { status: 422 }
      )
    }
    if (!combinedText) {
      return NextResponse.json(
        { error: 'No readable text found to parse locally. Drop a text/PDF/CSV file or paste call sheet text.' },
        { status: 400 }
      )
    }
    const textResult = localParseCallSheetText(combinedText, {
      defaultEndTime,
      aliases: ctx.aliases,
      knownPrefixes: ctx.knownPrefixes,
      stripPrefixes,
    })
    const stackedCalls = textResult.calls.length === 0 && matrixCalls.length === 0 ? extractStackedDailyFromText(combinedText, { anchorDate, defaultEndTime }) : []
    const fallbackCalls = matrixCalls.length > 0 ? matrixCalls : stackedCalls
    const localResult = textResult.calls.length === 0 && fallbackCalls.length > 0 ? { ...textResult, start_date: fallbackCalls[0].date, end_date: fallbackCalls[fallbackCalls.length - 1].date, calls: fallbackCalls } : textResult
    const localCallsWithRates = attachResolvedCallRates(localResult.calls, {
      rateSheetId,
      positions: rateCtx.positions,
      overrides: rateCtx.overrides,
      levelRates: rateCtx.levelRates,
    })
    return NextResponse.json({
      ...localResult,
      calls: localCallsWithRates,
      employer_name: '',
      payroll_company: '',
      venue_name: '',
      job_number: '',
      notes: warning
        ? `Parsed via local fallback (${warning}). Review calls carefully before saving.`
        : 'Parsed offline via localParse fallback.',
      parser_mode: 'local_fallback',
      isScannedPdf,
    })
  }

  if (mode === 'local') {
    return runLocalFallback()
  }

  const key = process.env.GEMINI_API_KEY
  if (!key) {
    return runLocalFallback('Missing GEMINI_API_KEY')
  }

  const aliasHintBlock = ctx.aliases.length
    ? '\nCanonical Skill Alias Dictionary (map abbreviations cleanly, ZERO venue/employer prefixes):\n' +
      ctx.aliases
        .slice(0, 50)
        .map((a) => `- "${a.alias_text}" -> "${a.canonical_skill_name}"`)
        .join('\n')
    : ''

  const buildPrompt = (batchIdx?: number, totalBatches?: number) => `Extract stagehand / arena / concert / corporate labor call sheet into strict JSON:
{"project_name":"","job_number":"","employer_name":"","payroll_company":"","venue_name":"","start_date":"YYYY-MM-DD","end_date":"YYYY-MM-DD","notes":"","calls":[{"date":"YYYY-MM-DD","start_time":"HH:MM","end_time":"${defaultEndTime}","phase":"LOAD_IN|SHOW|STRIKE","role_name":"","qty":1,"silo":"Main Call","notes":""}]}
${totalBatches && totalBatches > 1 ? `NOTE: This is batch ${batchIdx! + 1} of ${totalBatches} from a large multi-day call sheet. Extract every labor row present in this batch.\n` : ''}Rules:
- Extract EVERY labor call row from EVERY day/section faithfully with its exact date (YYYY-MM-DD), 24h HH:MM start_time, role_name, integer qty, phase (LOAD_IN, SHOW, or STRIKE), and silo/room when grouped.
- ${splitByRoomSilo ? 'SPLIT BY ROOM / SILO MODE ACTIVE: Keep separate call entries per ballroom, hall, room, or stage area; populate each row\'s silo field with the exact room/area name.' : 'When multiple === SHEET: <Name> === sections exist, ALWAYS set silo to the exact <Name> of that sheet unless a sub-room is specified; otherwise use "Main Call".'}
- LOADER VS FLY LOADER (CRITICAL): Keep "Loader" / "Loaders" / "Truck Loader" strictly distinct from "Fly Loader". NEVER output "Fly Loader" unless the source text explicitly says "Fly Loader" or "Fly Rail".
- CLEAN CANONICAL ROLE NAMES: Strip venue/employer prefixes from role_name (e.g. "Steward" not "SAP Steward", "Audio A1" not "Encore A1"), EXCEPT NEVER strip "Head" or "Lead" from leadership titles Ã¢â‚¬â€ always keep "Head Electrician", "Head Rigger", "Head Audio", "Head Carpenter", and "Lead" roles exact and never downgrade them to plain "Electrician" or "Rigger".
- Footer / Bottom-of-Page Date Lists: Match dates in chronological order to each non-empty day section that has labor rows. Ignore empty day headers with 0 labor rows.
- Arena/concert grids: expand every non-zero cell in a Department x Call-Time matrix into its own call object, inheriting the show/call date from the header or column.
${expandShorthand ? '- Expand standard stagehand abbreviations into full canonical role titles using the Skill Alias Dictionary below.' : '- Keep role titles verbatim as written on the call sheet (still strip venue/employer prefixes).'}
- END-TIME LOCK (CRITICAL): If no explicit end_time is specified on a call, ALWAYS set end_time to "${defaultEndTime}". NEVER default unstated or missing end times to "00:00" or midnight; use "${defaultEndTime}" (11:59 PM). ONLY set end_time to "00:00" if the source document explicitly specifies midnight, 12:00 AM, 12 AM, or 00:00.
- Never confuse hours (ST/OT/Hrs/Total/In/Out shift end) with headcount Qty. When identical single-head rows appear under the same date, start_time, phase, silo, and role_name, sum their Qty.
- MATRIX / HORIZONTAL SPREADSHEET CALL SHEETS (e.g. "DAYS OUT FROM SHOW", "CALL TIME" across columns, and positions down Column A): Transpose every non-empty numeric cell into its own labor call using the column's DAY/ACTIVITY as phase (LOAD_IN, SHOW, or STRIKE), the column's CALL TIME as start_time, Column A as role_name, and the cell number as qty. If only "DAYS OUT FROM SHOW" offsets exist (e.g. 5, 4, 3, 2, 1, 0, -1, -2) without calendar dates, compute sequential YYYY-MM-DD dates starting from today (offset 5 = today, 4 = +1 day, ..., 0 = +5 days, -1 = +6 days, -2 = +7 days).
- PLANT / EQUIPMENT TABS: Also extract rows from plant/equipment tabs (forklifts, cherry pickers, scissorlifts, telehandlers, cranes, pallet trucks, gators, buggies) as calls with role_name = the equipment name, qty = the cell number, and silo = that sheet's name. Ignore only the footer spec notes.
- Preserve all days (Set Up / Load In, every Show Day, and Strike / Load Out) as separate dated call entries. Carry active date headers across page breaks when a date appears at the bottom of a page and its rows continue on the next page.
- RELATIVE TOUR MATRICES ("DAYS OUT FROM SHOW: 5, 4, 3, 2, 1, 0, -1, -2"): When a sheet uses relative day offsets instead of calendar dates, anchor DAYS OUT = 0 (SHOW DAY) to "${anchorDate}" and compute each column date as anchorDate minus DAYS OUT (e.g., DAYS OUT = 4 -> 4 days before anchorDate; DAYS OUT = -1 -> 1 day after anchorDate). Include plant/equipment rental rows under their own sheet silo.
${aliasHintBlock}
${customRules ? `\nContract / Rate Sheet Parsing Rules:\n${customRules}\n` : ''}${employerFormatHint ? `\nEmployer Format Memory (Apply these recurring mappings & silos automatically):\n${employerFormatHint}\n` : ''}- Return valid JSON only.`

  let mergedResult: RawParsedCallSheet | null = null
  let usedModel = ''
  let batchCount = 1

  if (inlineAttachment) {
    // Visual / PDF attachment path (handles scanned PDFs & images via Gemini Vision OCR)
    const parts: GeminiContentPart[] = [{ text: buildPrompt() }]
    if (combinedText) parts.push({ text: combinedText.slice(0, 45000) })
    parts.push({ inline_data: inlineAttachment })

    const res = await callGeminiOnce({ key, parts })
    if (!res.ok) {
      return runLocalFallback(res.error)
    }
    mergedResult = res.parsed
    usedModel = res.model
    if ((!Array.isArray(mergedResult?.calls) || mergedResult.calls.length === 0) && combinedText) {
      return runLocalFallback('Vision returned 0 rows; used extracted text parser')
    }
  } else {
    // Text / CSV / MSG batching path for large multi-day call sheets on gemini-3.5-flash-lite
    const chunks = chunkLargeCallSheetText(combinedText, 18000)
    if (chunks.length === 0) {
      return NextResponse.json({ error: 'Upload a call sheet file or paste text first.' }, { status: 400 })
    }
    batchCount = chunks.length
    console.log('[parse-callsheet] sheets:', excelSheetNames, 'textLen:', combinedText.length, 'chunks:', chunks.length)
    const batchResults: Awaited<ReturnType<typeof callGeminiOnce>>[] = []
    for (let i = 0; i < chunks.length; i += 2) {
      const slice = chunks.slice(i, i + 2)
      const resSlice = await Promise.all(
        slice.map((chunk: string, offset: number) =>
          callGeminiOnce({
            key,
            parts: [{ text: buildPrompt(i + offset, chunks.length) }, { text: chunk }],
          })
        )
      )
      batchResults.push(...resSlice)
    }

    const successes = batchResults.filter((r): r is { ok: true; model: string; parsed: RawParsedCallSheet } => r.ok)
    if (successes.length === 0) {
      const firstErr = batchResults.find((r) => !r.ok)
      return runLocalFallback(!firstErr || firstErr.ok ? 'All Gemini batches failed' : firstErr.error)
    }

    console.log('[parse-callsheet] batch ok:', successes.length, '/', batchResults.length, 'calls:', successes.map((s) => s.parsed?.calls?.length || 0))
    usedModel = successes[0].model
    mergedResult = {
      project_name: successes.find((s) => s.parsed?.project_name)?.parsed.project_name || '',
      job_number: successes.find((s) => s.parsed?.job_number)?.parsed.job_number || '',
      employer_name: successes.find((s) => s.parsed?.employer_name)?.parsed.employer_name || '',
      payroll_company: successes.find((s) => s.parsed?.payroll_company)?.parsed.payroll_company || '',
      venue_name: successes.find((s) => s.parsed?.venue_name)?.parsed.venue_name || '',
      start_date: '',
      end_date: '',
      notes: Array.from(
        new Set(successes.map((s) => String(s.parsed?.notes || '').trim()).filter(Boolean))
      ).join(' | '),
      calls: successes.flatMap((s) => (Array.isArray(s.parsed?.calls) ? s.parsed.calls : [])),
    }
    if (!mergedResult.calls?.length && combinedText) {
      return runLocalFallback('Batch Gemini returned 0 rows; used local parser')
    }
  }

  // Post-process & harden every parsed call row (23:59 end-time lock, clean canonical roles, silos)
  const extraPrefixes = [
    ...ctx.knownPrefixes,
    ...(mergedResult?.venue_name ? [String(mergedResult.venue_name)] : []),
    ...(mergedResult?.employer_name ? [String(mergedResult.employer_name)] : []),
  ]

  const rawCalls: RawParsedCallRow[] = Array.isArray(mergedResult?.calls) ? mergedResult.calls : []
  const hasDocMidnight = /(?:12(?::00)?\s*(?:a\.?m\.?|am)|midnight|00:00|24:00)/i.test(combinedText)
  const normalizedCalls = rawCalls
    .map((c: RawParsedCallRow) => {
      const startTime = normalizeHHMM(c?.start_time, '08:00') || '08:00'
      const rawEnd = String(c?.end_time || '').trim()
      const isZeroEnd = rawEnd === '00:00' || rawEnd === '0:00' || rawEnd === '24:00' || rawEnd === '0'
      const hasRowExplicitMidnight =
        hasDocMidnight ||
        /(?:12(?::00)?\s*(?:a\.?m\.?|am)|midnight|00:00|24:00)/i.test(String(c?.notes || '')) ||
        /(?:12(?::00)?\s*(?:a\.?m\.?|am)|midnight|00:00|24:00)/i.test(String(c?.role_name || ''))
      const resolvedEnd = isZeroEnd && !hasRowExplicitMidnight ? defaultEndTime : (rawEnd || defaultEndTime)
      const endTime = enforceDefaultEndTime(startTime, resolvedEnd, defaultEndTime)
      const rawRole = String(c?.role_name || '').trim()
      const resolved = resolveCanonicalSkillName({
        rawRole: rawRole || 'Stagehand',
        aliases: expandShorthand ? ctx.aliases : [],
        knownPrefixes: extraPrefixes,
        stripPrefixes,
      })
      const rawSilo = String(c?.silo || '').trim()
      const silo = (typeof excelSheetNames !== 'undefined' && excelSheetNames.length > 1 && (!rawSilo || rawSilo.toLowerCase() === 'main call')) ? excelSheetNames[0] : (rawSilo || 'Main Call')
      const phaseRaw = String(c?.phase || 'LOAD_IN').toUpperCase()
      const phase =
        phaseRaw === 'SHOW' || phaseRaw === 'STRIKE' ? phaseRaw : 'LOAD_IN'

      return {
        date: String(c?.date || '').trim(),
        start_time: startTime,
        end_time: endTime,
        phase,
        role_name: resolved.canonical || rawRole || 'Stagehand',
        raw_role_name: rawRole,
        alias_position_id: resolved.matchedAlias?.position_id ?? null,
        alias_skill_id: resolved.matchedAlias?.skill_id ?? null,
        qty: Math.max(1, Math.round(Number(c?.qty) || 1)),
        silo,
        notes: String(c?.notes || '').trim(),
      }
    })
    .filter((c) => c.qty > 0)

  const dates = normalizedCalls
    .map((c) => c.date)
    .filter((d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    .sort()

  const callsWithRates = attachResolvedCallRates(normalizedCalls, {
    rateSheetId,
    positions: rateCtx.positions,
    overrides: rateCtx.overrides,
    levelRates: rateCtx.levelRates,
  })

  return NextResponse.json({
    ...mergedResult,
    start_date: mergedResult?.start_date || dates[0] || '',
    end_date: mergedResult?.end_date || dates[dates.length - 1] || dates[0] || '',
    calls: callsWithRates,
    model: usedModel,
    batch_count: batchCount,
    isScannedPdf,
    default_end_time_applied: defaultEndTime,
    excel_sheets: typeof excelSheetNames !== 'undefined' ? excelSheetNames : [],
  })
}
