import { NextRequest, NextResponse } from 'next/server'

const PROMPTS: Record<string, string> = {
  employees: 'Extract ALL employees/technicians from this document. Output ONLY valid JSON array of objects with keys: first_name, last_name, email, phone, sen_number, list_tier, address, city, state, postal_code, certifications, notes. Use empty string if missing.',
  skills: 'Extract ALL job skills/positions or employee-skill assignments. If it is a list of roles/positions, output JSON array of objects with keys: position_title, department, level_number (1-12). If it is a crew-skill assignment list or matrix, output JSON array with keys: first_name, last_name, email, phone, skill_name, level_number. Output ONLY valid JSON array.',
  employers: 'Extract ALL employers/client companies/payroll companies. Output ONLY valid JSON array of objects with keys: name, contact_name, email, phone, address, city, state, postal_code, notes. Use empty string if missing.',
}

export async function POST(req: NextRequest) {
  try {
    const fd = await req.formData()
    const kind = String(fd.get('kind') || 'employees')
    const rawText = String(fd.get('text') || '').trim()
    const file = fd.get('file') as File | null
    if (!file && !rawText) return NextResponse.json({ error: 'Provide a file or pasted text' }, { status: 400 })
    if (file && /\.(csv|tsv|txt)$/i.test(file.name)) {
      return NextResponse.json({ rawCsv: await file.text() })
    }
    if (!file && rawText) return NextResponse.json({ rawCsv: rawText })
    const key = process.env.GEMINI_API_KEY
    if (!key || !file) return NextResponse.json({ error: 'GEMINI_API_KEY required for PDF/image files' }, { status: 400 })
    const b64 = Buffer.from(await file.arrayBuffer()).toString('base64')
    const host = ['generativelanguage', 'googleapis', 'com'].join('.')
    const url = `https://${host}/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${key}`
    const gRes = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        generationConfig: { temperature: 0, maxOutputTokens: 16384, responseMimeType: 'application/json' },
        contents: [{ parts: [{ inlineData: { mimeType: file.type || 'application/pdf', data: b64 } }, { text: PROMPTS[kind] || PROMPTS.employees }] }],
      }),
    })
    const gJson = await gRes.json()
    const txt = (gJson?.candidates?.[0]?.content?.parts?.[0]?.text || '[]').trim()
    if (!gRes.ok) return NextResponse.json({ error: gJson?.error?.message || 'AI parse error' }, { status: 500 })
    return NextResponse.json({ rows: JSON.parse(txt) })
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e || 'Import parse error')
    return NextResponse.json({ error: msg || 'Import parse error' }, { status: 500 })
  }
}
