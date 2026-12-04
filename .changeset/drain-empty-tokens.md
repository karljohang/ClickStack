---
"@hyperdx/common-utils": patch
"@hyperdx/api": patch
"@hyperdx/cli": patch
---

fix: the Drain miner behind MCP `event_patterns` and `emerging_signals` and the
CLI drops the empty token it kept where a line starts or ends with whitespace or
a delimiter, as drain3's `str.split()` does. Some templates change, and some
lines move to a different pattern.
