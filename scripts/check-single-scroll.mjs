import fs from 'node:fs'
import path from 'node:path'

const ROOTS = ['src/app', 'src/components']
const BAD = /max-h-\[[^\]]*vh\][^"'\n]*overflow-(auto|y-auto)|overflow-(auto|y-auto)[^"'\n]*max-h-\[[^\]]*vh\]/g
const ALLOW_FILES = new Set([
  path.normalize('src/components/CloneAnnualColaModal.tsx'),
])

const violations = []
function walk(dir) {
  if (!fs.existsSync(dir)) return
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walk(full)
    else if (entry.name.endsWith('.tsx')) {
      const rel = path.normalize(full)
      if (ALLOW_FILES.has(rel)) continue
      const lines = fs.readFileSync(full, 'utf8').split(/\r?\n/)
      lines.forEach((line, idx) => {
        if (BAD.test(line)) violations.push(`${rel}:${idx + 1}: ${line.trim()}`)
      })
    }
  }
}

for (const r of ROOTS) walk(r)
if (violations.length > 0) {
  console.error('Nested vertical scrollbar violation(s) detected:\n' + violations.join('\n'))
  process.exit(1)
}
console.log('Single-scrollbar check passed (0 nested vertical scroll containers).')