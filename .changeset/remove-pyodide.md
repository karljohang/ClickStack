---
'@hyperdx/app': patch
---

perf(app): pages no longer load `pyodide.js`, and the app drops 14 MB of
Pyodide and `drain3` assets it no longer uses.
