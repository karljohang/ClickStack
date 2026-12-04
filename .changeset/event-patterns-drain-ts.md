---
"@hyperdx/app": patch
---

perf(app): Event Patterns mines with the TypeScript Drain port instead of
drain3 in Pyodide, so opening it no longer downloads a 14 MB Python runtime or
freezes the page while mining. Patterns are unchanged, and saved pattern
filters still apply.
