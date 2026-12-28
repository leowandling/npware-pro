import { NextRequest, NextResponse } from 'next/server'
import { getDocumentProxy, extractText } from 'unpdf'

export async function POST(req: NextRequest) {
  try {
    const fd = await req.formData()
    const file = fd.get('file') as File | null
    if (!file) return NextResponse.json({ error: 'No file uploaded' }, { status: 400 })
    const bytes = new Uint8Array(await file.arrayBuffer())
    const key = process.env.GEMINI_API_KEY
    if (key) {
      const b64 = Buffer.from(bytes).toString('base64')
      const host = ['generativelanguage', 'googleapis', 'com'].join('.')
      const url = 'https://' + host + '/v1beta/models/gemini-3.5-flash-lite:generateContent?key=' + key
      const prompt = 'Extract EVERY person and their seniority rank number across ALL pages and ALL columns of this union seniority list. Read every column completely (do NOT skip numbers like 51-150). Output ONLY lines in exact CSV format: SenNumber,LastName,FirstName — strictly exclude all document titles, list names, headers, dates, page numbers, notes, and messages.'
      const gRes = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          generationConfig: { temperature: 0, maxOutputTokens: 16384 },
          contents: [{ parts: [{ inlineData: { mimeType: 'application/pdf', data: b64 } }, { text: prompt }] }],
        }),
      })
      const gJson = await gRes.json()
      const aiText = (gJson?.candidates?.[0]?.content?.parts?.[0]?.text || '').trim()
      if (gRes.ok && aiText) return NextResponse.json({ text: aiText })
      if (!gRes.ok) return NextResponse.json({ error: gJson?.error?.message || 'Gemini API error' }, { status: 500 })
    }
    const pdf = await getDocumentProxy(bytes)
    const res = await extractText(pdf, { mergePages: true })
    return NextResponse.json({ text: (res.text || '').trim() })
  } catch (e: unknown) {
    const causeMsg =
      e instanceof Error && e.cause instanceof Error
        ? e.cause.message
        : e && typeof e === 'object' && 'cause' in e && e.cause && typeof e.cause === 'object' && 'message' in e.cause && typeof e.cause.message === 'string'
          ? e.cause.message
          : undefined
    const msg = causeMsg || (e instanceof Error ? e.message : String(e || '')) || 'PDF parse error'
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}
