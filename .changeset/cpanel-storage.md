---
'@clarusjs/deploy': minor
---

`cpanelStorage()` from `@clarusjs/deploy/cpanel`: `app.files`, a folder for uploads outside the deployed project (`UPLOADS_DIR`, by default `~/public_html/uploads` on a cPanel account and `./.uploads` elsewhere), with put, get, getStream, stat, exists, delete, list, url and `respond()`. Its `.htaccess` refuses scripts, turns off listings, sends HTML, SVG and XML as downloads and sandboxes every file (#1799).
