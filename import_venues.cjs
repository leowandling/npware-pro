require('dotenv').config({ path: '.env.local' });
const fs = require('fs');
const { createClient } = require('@supabase/supabase-js');
const s = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

function parseCsv(txt) {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < txt.length; i++) {
    const c = txt[i], n = txt[i + 1];
    if (q) {
      if (c === '"' && n === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else {
      if (c === '"') q = true;
      else if (c === ',') { row.push(cell); cell = ''; }
      else if (c === '\r' && n === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; i++; }
      else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += c;
    }
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

(async () => {
  const file = process.argv[2] || 'venues_export.csv';
  if (!fs.existsSync(file)) { console.error('CSV not found:', file); process.exit(1); }
  const { data: existing } = await s.from('venues').select('venue_name');
  const seen = new Set((existing || []).map(v => (v.venue_name || '').toLowerCase().trim()));
  const rows = parseCsv((()=>{ const b=fs.readFileSync(file); return (b.includes(0) ? b.toString('utf16le') : b.toString('utf8')).replace(/^\uFEFF/, ''); })()).slice(1).map(r => {
    const name = (r[1] || '').replace(/_x000d_/gi, ' ').replace(/\s+/g, ' ').trim();
    const addr = (r[2] || '').replace(/_x000d_/gi, ' ').replace(/\s+/g, ' ').trim();
    const phone = (r[3] && r[3] !== '0') ? r[3].trim() : null;
    if (!name || seen.has(name.toLowerCase())) return null;
    seen.add(name.toLowerCase());
    return { venue_name: name, address: addr || null, phone };
  }).filter(Boolean);
  if (!rows.length) { console.log('All venues already imported! Total in DB:', seen.size); return; }
  const { data, error } = await s.from('venues').insert(rows).select('id, venue_name');
  console.log('Inserted:', data?.length, 'Error:', error);
})();


