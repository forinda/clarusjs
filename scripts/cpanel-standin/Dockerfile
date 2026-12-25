# A stand-in for a cPanel account (#1799 D3): cPanel itself can't run in Docker (its licence is tied to a public IP), so
# this lays out what matters for uploads the way cPanel does. An account user with ~/public_html as the document root,
# Apache 2.4 with Phusion Passenger running the Node app (~/site, startup file dist/app.cjs), configured in the domain's
# virtual host as cPanel's Application Manager does (account.conf). Run by scripts/cpanel-smoke.sh, which packs this
# checkout's clarusjs and @clarusjs/deploy into the build context.
# ponytail: Debian's Apache and Passenger, not EasyApache 4 or LiteSpeed; a host's own modules (mod_security) aren't here.
FROM node:24-bookworm-slim AS build
WORKDIR /site
COPY *.tgz ./
COPY site/ ./
RUN npm install --no-audit --no-fund && npm run build && npm prune --omit=dev

FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends apache2 libapache2-mod-passenger \
  && rm -rf /var/lib/apt/lists/* && a2enmod passenger headers rewrite mime >/dev/null && a2dissite 000-default >/dev/null
# The account: its home is 711, as on cPanel, so Apache can reach public_html and nothing else
RUN useradd -m -d /home/user user && chmod 711 /home/user
COPY --from=build --chown=user:user /site /home/user/site
RUN mkdir /home/user/public_html && chown user:user /home/user/public_html
COPY account.conf /etc/apache2/sites-available/account.conf
RUN a2ensite account >/dev/null
EXPOSE 80
CMD ["apachectl", "-D", "FOREGROUND"]
