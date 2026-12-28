---
description: Run full TypeScript, lint, and NPware Pro rule compliance audit
---
1. Run 
px tsc --noEmit and 
pm run lint in the terminal to catch build or type errors.
2. Scan src/ for any violations of GEMINI.md: hardcoded union names/rates, venue-prefixed skill names, unmasked SSNs, or missing 	ableNav integration.
3. Summarize findings grouped by severity (Critical -> Schema/Query -> Rule Violations) before modifying files.