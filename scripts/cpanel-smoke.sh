#!/bin/sh
# #1799 D3: on a cPanel account, Apache itself serves what cpanelStorage() writes to ~/public_html/uploads, under that
# folder's .htaccess, without the app. Checked in a stand-in (scripts/cpanel-standin: Apache with Passenger, laid out as
# cPanel does), with this checkout's clarusjs and @clarusjs/deploy packed as a registry would serve them.
# Run from the repo root after pnpm install: sh scripts/cpanel-smoke.sh. CI runs it in the Docker job (ci.yml).
set -eu
pnpm --filter clarusjs --filter @clarusjs/deploy build >/dev/null
work=$(mktemp -d)
cp -r scripts/cpanel-standin/. "$work"
for p in clarusjs deploy; do (cd "packages/$p" && pnpm pack --pack-destination "$work" >/dev/null); done
# the site depends on the tarballs, as an upload from a registry install would
node -e "
const fs = require('fs'), f = process.argv[1] + '/site/package.json', p = JSON.parse(fs.readFileSync(f))
const tgz = (s) => 'file:./' + fs.readdirSync(process.argv[1]).find((n) => s.test(n))
p.dependencies.clarusjs = tgz(/^clarusjs-\d.*\.tgz$/); p.dependencies['@clarusjs/deploy'] = tgz(/^clarusjs-deploy-\d.*\.tgz$/)
fs.writeFileSync(f, JSON.stringify(p, null, 2))" "$work"
docker build -q -t clarusjs-cpanel-standin "$work" >/dev/null
id=$(docker run -d -p 127.0.0.1:3996:80 clarusjs-cpanel-standin)
trap 'docker rm -f "$id" >/dev/null 2>&1 || true' EXIT
url=http://127.0.0.1:3996
fail() { echo "cpanel smoke: $1" >&2; docker logs "$id" >&2; exit 1; }
header() { curl -s -o /dev/null -D - "$url$1" | tr -d '\r' | grep -i "^$2:" | cut -d' ' -f2- || true; }
# Passenger starts the app on the first request
for _ in $(seq 1 100); do curl -sf "$url/" >/dev/null && break; sleep 0.2; done

curl -sf "$url/" | grep -q 'Served by the cPanel stand-in' || fail 'the app (Passenger) did not serve /'
# the app stores an upload in ~/public_html/uploads by default (it has ~/public_html) and answers its URL
printf 'hello from the smoke' > "$work/hello.txt"
up=$(curl -sf -H "Origin: $url" -F "file=@$work/hello.txt" "$url/api/upload") || fail 'POST /api/upload failed'
file=$(echo "$up" | sed -n 's/.*"url":"\([^"]*\)".*/\1/p')
case "$file" in /uploads/smoke/*) ;; *) fail "unexpected upload URL: $up" ;; esac
docker exec "$id" test -f "/home/user/public_html${file}" || fail "the upload is not in ~/public_html$file"
docker exec "$id" test -f /home/user/public_html/uploads/.htaccess || fail 'no .htaccess in ~/public_html/uploads'
# Apache serves it (the site has no /uploads route: the app would answer 404), under the folder's .htaccess
[ "$(curl -sf "$url$file")" = 'hello from the smoke' ] || fail "Apache did not serve $file"
[ "$(header "$file" x-content-type-options)" = nosniff ] || fail 'no X-Content-Type-Options: nosniff on an upload'
[ "$(header "$file" content-security-policy)" = sandbox ] || fail 'no Content-Security-Policy: sandbox on an upload'
# an uploaded page is a download, a script is never run or sent, and the folder isn't listed
printf '<h1>page</h1>' > "$work/page.html"
page=$(curl -sf -H "Origin: $url" -F "file=@$work/page.html" "$url/api/upload" | sed -n 's/.*"url":"\([^"]*\)".*/\1/p')
[ "$(header "$page" content-disposition)" = attachment ] || fail 'an uploaded .html is not sent as an attachment'
docker exec -u user "$id" sh -c 'echo "<?php echo 1;" > /home/user/public_html/uploads/smoke/shell.php.jpg'
[ "$(curl -s -o /dev/null -w '%{http_code}' "$url/uploads/smoke/shell.php.jpg")" = 403 ] || fail 'a .php.jpg in uploads is not refused'
# a folder isn't a file, so it goes on to the app (404); a listing would be Apache's "Index of" page
! curl -s "$url/uploads/smoke/" | grep -q 'Index of' || fail 'the uploads folder is listed'
echo 'cpanel smoke: ok'
