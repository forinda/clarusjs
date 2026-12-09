---
'@clarusjs/theme-docs': patch
---

Headings follow one 1.25 ramp: h2 is 25 px (was 22), h3 20 px (was 18), h1 31 to 39 px (was 30 to 40). Paragraphs,
lists and blockquotes on docs pages are at most 70ch wide (about 88 characters before), while code blocks and tables
keep the full column. Sidebar links and group titles are 14 px at every width (were 13 px, and 15 px in the phone
drawer). The theme uses only weights 400 to 700: what was 650 is now 600, and the progress board's numbers are 700
(were 800).
