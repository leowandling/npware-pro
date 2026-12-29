import fs from "fs";
import { createClient } from "@supabase/supabase-js";
const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
const normPhone = (p) => { const d = String(p||"").replace(/\D/g,""); return d.length===11&&d.startsWith("1")?d.slice(1):d; };
const parseCsvLine = (line) => {
  const out = []; let cur = "", inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') { if (inQ && line[i+1] === '"') { cur += '"'; i++; } else inQ = !inQ; }
    else if (ch === ',' && !inQ) { out.push(cur); cur = ""; }
    else cur += ch;
  }
  out.push(cur); return out;
};
const csvPath = "C:\\Users\\lwand\\Downloads\\callsteward_notes_parsed.csv";
const lines = fs.readFileSync(csvPath, "utf8").split(/\r?\n/).filter(Boolean).slice(1);
const rows = lines.map(l => {
  const [name="", email="", cell="", note="", csNote=""] = parseCsvLine(l);
  const cleanCs = csNote.replace(/^\{"name":"CS Notes","value":"([\s\S]*)"\}$/, "$1").trim();
  const combined = [cleanCs, note.trim() ? "Note: " + note.trim() : ""].filter(Boolean).join(" | ");
  return { name: name.trim(), email: email.trim().toLowerCase(), cell: normPhone(cell), combined };
}).filter(r => r.combined);
const crew = [];
for (let from = 0; ; from += 1000) {
  const { data, error } = await sb.from("crew_members").select("id, first_name, last_name, email, phone").range(from, from + 999);
  if (error) throw error;
  crew.push(...(data || []));
  if (!data || data.length < 1000) break;
}
const byEmail = new Map(), byPhone = new Map(), byName = new Map();
const add = (map, key, id) => { if (!key) return; if (!map.has(key)) map.set(key, new Set()); map.get(key).add(id); };
for (const c of crew) {
  if (c.email) add(byEmail, c.email.trim().toLowerCase(), c.id);
  const ph = normPhone(c.phone); if (ph.length >= 10) add(byPhone, ph, c.id);
  const nm = ((c.last_name||"").trim().toLowerCase() + ", " + (c.first_name||"").trim().toLowerCase()).replace(/\s+/g," ").trim();
  if (nm) add(byName, nm, c.id);
}
const updates = [];
for (const r of rows) {
  const ids = new Set();
  if (r.email && byEmail.has(r.email)) for (const id of byEmail.get(r.email)) ids.add(id);
  if (r.cell.length >= 10 && byPhone.has(r.cell)) for (const id of byPhone.get(r.cell)) ids.add(id);
  const nk = r.name.toLowerCase().replace(/\s+/g," ").trim();
  if (byName.has(nk)) for (const id of byName.get(nk)) ids.add(id);
  for (const id of ids) updates.push({ id, cs_notes: r.combined });
}
const unique = Array.from(new Map(updates.map(u => [u.id, u])).values());
console.log("Rows with notes:", rows.length, "| Matched crew rows to update:", unique.length);
for (let i = 0; i < unique.length; i += 30) {
  await Promise.all(unique.slice(i, i + 30).map(async u => {
    const { error } = await sb.from("crew_members").update({ cs_notes: u.cs_notes }).eq("id", u.id);
    if (error) throw error;
  }));
  if ((i + 30) % 300 === 0 || i + 30 >= unique.length) console.log("Updated:", Math.min(i + 30, unique.length), "/", unique.length);
}
const { data: check } = await sb.from("crew_members").select("first_name, last_name, cs_notes").in("last_name", ["Belleville","Campbell","LaRive"]).not("cs_notes", "is", null);
console.log("Verified sample:", check);
