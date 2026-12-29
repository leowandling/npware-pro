import fs from "fs";

const parseCsv = (text) => {
  const rows = [];
  let row = [], cur = "", inQ = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      if (inQ && text[i + 1] === '"') { cur += '"'; i++; }
      else inQ = !inQ;
    } else if (ch === ',' && !inQ) {
      row.push(cur); cur = "";
    } else if ((ch === '\n' || (ch === '\r' && text[i + 1] === '\n')) && !inQ) {
      if (ch === '\r') i++;
      row.push(cur); rows.push(row); row = []; cur = "";
    } else if (ch !== '\r') {
      cur += ch;
    }
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows;
};

const esc = (s) => "'" + String(s).replace(/'/g, "''") + "'";
const normPhone = (p) => {
  const d = String(p || "").replace(/\D/g, "");
  return d.length === 11 && d.startsWith("1") ? d.slice(1) : d;
};

const raw = fs.readFileSync("C:\\Users\\lwand\\Downloads\\callsteward_notes_parsed.csv", "utf8");
const rows = parseCsv(raw).slice(1);
const vals = [];

for (const [name = "", email = "", cell = "", note = "", csNote = ""] of rows) {
  const cleanCs = csNote.trim();
  const cleanNote = note.trim();
  const combined = [cleanCs, cleanNote ? "Note: " + cleanNote : ""].filter(Boolean).join(" | ");
  const em = email.trim().toLowerCase();
  const ph = normPhone(cell);
  const nm = name.trim().toLowerCase().replace(/\s+/g, " ");
  if (!combined || (!em && ph.length < 10 && !nm)) continue;
  vals.push(`(${esc(nm)}, ${esc(em)}, ${esc(ph)}, ${esc(combined)})`);
}

const sql = `WITH src(name_key, email_key, phone_key, note_val) AS (
  VALUES
    ${vals.join(",\n    ")}
)
UPDATE public.crew_members c
SET cs_notes = src.note_val
FROM src
WHERE (src.email_key <> '' AND LOWER(TRIM(COALESCE(c.email, ''))) = src.email_key)
   OR (LENGTH(src.phone_key) >= 10 AND RIGHT(REGEXP_REPLACE(COALESCE(c.phone, ''), '\\D', '', 'g'), 10) = src.phone_key)
   OR (src.name_key <> ' ' AND LOWER(REGEXP_REPLACE(TRIM(COALESCE(c.last_name, '')) || ', ' || TRIM(COALESCE(c.first_name, '')), '\\s+', ' ', 'g')) = src.name_key);
`;

fs.writeFileSync("C:\\Users\\lwand\\Downloads\\update_cs_notes.sql", sql, "utf8");
console.log("Wrote SQL with rows:", vals.length);
