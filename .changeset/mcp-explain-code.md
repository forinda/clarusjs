---
'@clarusjs/ai': patch
---

The MCP server's `explain` tool takes an error code (#2076): `{ code: "CL0004" }` returns why the rule exists, a wrong and a right example (`json` gives the fields), with no build needed. `check` names the tool under a coded diagnostic (`CL0004: explain with code CL0004, or https://clarusjs.com/errors/CL0004`), and the server's instructions, the AGENTS.md section and the skill give the loop: check, look a code up, fix, check again.
