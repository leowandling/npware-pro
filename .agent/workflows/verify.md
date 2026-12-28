---
description: Run TypeScript, Next.js build, and UTF-8 BOM verification
---
1. Run 
px tsc --noEmit and 
pm run build in the terminal.
2. Verify 0 files in src/ contain a UTF-8 BOM.
3. Report any errors cleanly before finishing.