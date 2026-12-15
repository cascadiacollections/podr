# Self-hosting Podr on Debian or FreeBSD

Podr builds to a directory of static files. There is no server runtime, no
serverless function, and no database, so hosting it needs nothing more than a web
server that can serve files and apply a few headers. `/` and `/privacy` are
files. Any other path is `404.html` with status 404. Podcast links stay on
`/?feed=` and need no extra route. The hosted site runs on Cloudflare Pages,
which is a convenience, not a requirement.

This document covers running Podr on your own Debian or FreeBSD host with free
software only, and configuring analytics that keeps visitor data on your box.
Everything in `deploy/` is a template: read it, adjust the hostname and paths,
and install it.

## What is in `deploy/`

| Path                                               | Purpose                                                                         |
| -------------------------------------------------- | ------------------------------------------------------------------------------- |
| `deploy/nginx/podr.conf`                           | nginx server block: TLS, real 404s, security headers, cache tiers               |
| `deploy/nginx/snippets/podr-security-headers.conf` | The security headers, included by every location in the server block            |
| `deploy/caddy/Caddyfile`                           | The same deployment for Caddy, which provisions TLS itself                      |
| `deploy/bin/podr-deploy.sh`                        | Fetches a build artifact and swaps it in atomically; also `rollback` and `list` |
| `deploy/systemd/podr-deploy.{service,timer}`       | Debian: run the deploy daily                                                    |
| `deploy/debian/default/podr`                       | Debian: deploy settings, installed as `/etc/default/podr`                       |
| `deploy/freebsd/periodic/daily/500.podr-deploy`    | FreeBSD: run the deploy daily via `periodic(8)`                                 |
| `deploy/freebsd/podr.conf`                         | FreeBSD: deploy settings, installed as `/usr/local/etc/podr.conf`               |

The nginx and Caddy configurations do what the hosted site does, and they were
verified by serving a real build: the same 404 for unknown paths and the same
security headers as `deploy/cloudflare/_headers`, apart from the hosted-only allowances
that `config/__tests__/securityHeaders.test.js` declares (analytics, ads, the
hosted API origin, HSTS preload), plus three cache tiers.

## Build the artifact

### Point the build at your Podr service

`PODR_API_BASE_URL` selects the Podr API origin at build time. It defaults to
`https://podr-service.cascadiacollections.workers.dev`, preserving the hosted
deployment. Set it to the HTTPS origin of the service you run on your Debian
host or FreeBSD jail:

```sh
PODR_API_BASE_URL=https://podr.example.org yarn build:ci
```

The value must be an origin (not a path), and the build rejects malformed or
plain-HTTP non-localhost values. The same resolved value is injected into the
browser bundle and used by the top-podcasts inliner, so search, podcast details,
and the initial top-podcasts payload always use one service. A service can run
as a regular Node or Deno HTTP process behind nginx or Caddy; it does not need a
Cloudflare account. Configure the reverse proxy so the API is available at the
same public origin as Podr, then use that origin above.

The API service needs to provide Podr's search (`/?q=`), top-podcasts
(`/?q=toppodcasts`), podcast-detail (`/podcast/<id>`), and feed-conversion
(`GET /feed?rss_url=<encoded URL>&count=<number>`) endpoints. The feed route
downloads and parses the RSS or Atom feed server-side and returns
`{ status, feed, items }`, items newest first, each with `title`, `pubDate`,
`guid` and `enclosure { link, duration }`. The browser never fetches feeds or
talks to a third-party converter
([#133](https://github.com/cascadiacollections/podr/issues/133)).

### Canonical origin and ads.txt

`PODR_SITE_ORIGIN` is the origin written into `sitemap.xml` and `robots.txt`.
It defaults to `https://podrapp.com`. Set it to the HTTPS origin of a
self-hosted site so the sitemap does not send crawlers to podrapp.com. The
sitemap lists `/` and `/privacy` only. `/?feed=` links are the home document,
not separate pages, and `lastmod` is never a date after the build.

`PODR_ADSENSE_PUBLISHER_ID`, when set to `pub-` plus 16 digits, replaces the
placeholder in the built `ads.txt`. Leave it unset to keep the placeholder.
The hosted site still needs the real AdSense publisher id before ads.txt will
authorize the domain.

`robots.txt`, `ads.txt`, and `sitemap.xml` are files in `dist/`. The same
sitemap is also written to `podr-sitemap.xml`. The nginx and Caddy templates
serve an existing file, then `404.html` with status 404. Do not replace that
with a rewrite that always returns the home document. Cloudflare Pages does
the same when the build contains a top-level `404.html`.

Run the API process under the host's normal supervisor (a systemd service on
Debian or `daemon(8)`/`runit` in a FreeBSD jail), and proxy it through the same
nginx or Caddy virtual host.

Podr needs Node 26 or newer (`engines` in `package.json`, `.node-version`).
Debian stable ships an older Node LTS, so building on the host itself means
installing Node from nodesource, `fnm`, or `nvm`.

The simpler arrangement is to keep building in CI, where Node 26 is already
configured, and give the host only the finished `dist/`. The `Node.js CI`
workflow already uploads it as the `www` artifact.

```sh
yarn install --frozen-lockfile
yarn build:ci
tar -czf podr-dist.tar.gz -C dist .
sha256sum podr-dist.tar.gz > podr-dist.tar.gz.sha256
```

Publish both files anywhere the host can reach over HTTPS. `podr-deploy.sh`
accepts a `.tar.gz` or a `.zip`, and it copes with an archive whose contents sit
one directory down — a GitHub Actions artifact unpacks either way.

### FreeBSD builds

The build no longer needs a native Sass compiler, so FreeBSD can build Podr as
well as serve it. SCSS is compiled only by webpack's `sass-loader` with `sass`
(Dart Sass compiled to pure JavaScript), which runs anywhere Node does.

Until #139, Heft also ran `@rushstack/heft-sass-plugin`. That task only generated
a `.d.ts` for `src/app.scss`, which nothing reads, and it needed `sass-embedded`,
which publishes no FreeBSD binary. `src/types/scss.d.ts` now declares `*.scss`
imports instead. `sass-embedded` is still installed, pulled in through
`@rushstack/heft-web-rig`. It has no install script, so it installs on FreeBSD
without its platform binary, and the build never calls it. `@parcel/watcher` and
`@unrs/resolver`, the native dependencies the build does use, ship `freebsd-x64`
builds.

Building on Linux and deploying the artifact still works, and is what CI does.

## Deploy

Install the script and its configuration, then run it once by hand.

### Debian

```sh
install -m 755 deploy/bin/podr-deploy.sh /usr/local/bin/podr-deploy.sh
install -m 644 deploy/debian/default/podr /etc/default/podr
$EDITOR /etc/default/podr          # set PODR_ARTIFACT_URL and PODR_CHECKSUM_URL

mkdir -p /srv/podr
podr-deploy.sh                     # first deploy
podr-deploy.sh list
```

Then schedule it, replacing the hosted site's daily rebuild:

```sh
install -m 644 deploy/systemd/podr-deploy.service /etc/systemd/system/
install -m 644 deploy/systemd/podr-deploy.timer /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now podr-deploy.timer
systemctl list-timers podr-deploy.timer
```

### FreeBSD

```sh
install -m 755 deploy/bin/podr-deploy.sh /usr/local/bin/podr-deploy.sh
install -m 644 deploy/freebsd/podr.conf /usr/local/etc/podr.conf
$EDITOR /usr/local/etc/podr.conf   # set PODR_ARTIFACT_URL and PODR_CHECKSUM_URL

mkdir -p /usr/local/www/podr
podr-deploy.sh
```

Schedule it with `periodic(8)`:

```sh
mkdir -p /usr/local/etc/periodic/daily
install -m 755 deploy/freebsd/periodic/daily/500.podr-deploy \
    /usr/local/etc/periodic/daily/
sysrc -f /etc/periodic.conf daily_podr_deploy_enable=YES
```

### How a deploy behaves

Each release is extracted into `$PODR_ROOT/releases/<UTC timestamp>/` and the
`$PODR_ROOT/current` symlink — the web server's document root — is repointed only
after the extraction succeeds. The swap is a rename, so no request ever sees a
missing or half-written document root, and the web server needs no reload.

```sh
podr-deploy.sh list       # installed releases, marking the live one
podr-deploy.sh rollback   # repoint current at the release before it
```

`PODR_KEEP` (default 5) old releases are retained for rollback; older ones are
pruned after each successful deploy.

Set `PODR_CHECKSUM_URL`. Without it the artifact is trusted on the strength of
TLS alone, and a mistaken or tampered upload deploys silently.

## Serve

Both configurations serve from `$PODR_ROOT/current` and assume the hostname
`podr.example.org`. Change both.

### nginx on Debian

```sh
apt install nginx-full          # gzip_static needs nginx-full or nginx-extras
install -m 644 deploy/nginx/snippets/podr-security-headers.conf /etc/nginx/snippets/
install -m 644 deploy/nginx/podr.conf /etc/nginx/sites-available/podr
ln -sf /etc/nginx/sites-available/podr /etc/nginx/sites-enabled/podr
$EDITOR /etc/nginx/sites-available/podr
nginx -t && systemctl reload nginx
```

TLS with certbot: `apt install python3-certbot-nginx && certbot --nginx -d podr.example.org`.

### nginx on FreeBSD

```sh
pkg install nginx
```

Copy the same two files to `/usr/local/etc/nginx/` (the snippet into
`/usr/local/etc/nginx/snippets/`), include `podr.conf` from `nginx.conf`, and
replace the `/etc/nginx` prefix in the `include` lines with `/usr/local/etc/nginx`.
Set `root` to `/usr/local/www/podr/current` to match `PODR_ROOT`, and use
`acme.sh` or `security/py-certbot` for certificates.

`gzip_static` serves the `.gz` files webpack already emitted rather than
compressing on every request. Confirm your nginx has the module:

```sh
nginx -V 2>&1 | grep -o with-http_gzip_static_module
```

If it does not, delete the `gzip_static` lines — nothing else depends on them.

### Caddy

```sh
apt install caddy          # Debian
pkg install caddy          # FreeBSD
```

Install `deploy/caddy/Caddyfile` as `/etc/caddy/Caddyfile` (Debian) or
`/usr/local/etc/caddy/Caddyfile` (FreeBSD), edit the hostname and root, then
`caddy validate --config <path>` and reload. Caddy obtains and renews
certificates itself, so there is no certbot step.

### Jails and containers

Nothing here needs privileges beyond writing `$PODR_ROOT`. A FreeBSD jail with
nginx and the deploy script, or a Debian container with the same, is a complete
Podr deployment. `podr-deploy.service` is already confined with `ProtectSystem=strict`
and `ReadWritePaths=/srv/podr`.

## Analytics without a third party

Analytics is opt-in at build time and **off by default**: an unconfigured build
injects no analytics script and `trackEvent` becomes a no-op, so a default Podr
build makes no third-party requests for telemetry at all.

Three environment variables select a provider (see `config/analytics.js`):

| Variable                  | Meaning                                                                                                                                 |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `PODR_ANALYTICS_PROVIDER` | `none` (default), `umami`, `plausible`, `goatcounter`, or `gtag`                                                                        |
| `PODR_ANALYTICS_HOST`     | Origin of your instance, e.g. `https://stats.example.org`. Required for the self-hosted providers; must be HTTPS unless it is localhost |
| `PODR_ANALYTICS_SITE_ID`  | Umami website id, Plausible domain, or GA measurement id. Not used by GoatCounter                                                       |

[Umami](https://umami.is/), [Plausible](https://plausible.io/self-hosted-web-analytics),
and [GoatCounter](https://www.goatcounter.com/) are all self-hostable free
software. `gtag` remains available for the hosted podrapp.com deployment, which
sets it in its Cloudflare Pages project settings
(see [CLOUDFLARE_PAGES.md](CLOUDFLARE_PAGES.md)).

```sh
PODR_ANALYTICS_PROVIDER=umami \
PODR_ANALYTICS_HOST=https://stats.example.org \
PODR_ANALYTICS_SITE_ID=b3f1... \
  yarn build:ci
```

A misconfiguration fails the build rather than shipping a broken snippet — a
provider with no host, a non-HTTPS host, or a missing site id all stop the build
with a message naming the variable.

The build prints every origin your Content-Security-Policy has to allow:

```
[podr] analytics provider: umami (Content-Security-Policy must allow https://stats.example.org)
```

Umami, Plausible, and GoatCounter serve the script and the collect endpoint
from that one origin, so add it to both `script-src` and `connect-src`. `gtag`
prints several hosts, and a `https://*.example.com` source does not match
`example.com` itself. Allow `https://www.googletagmanager.com` in `script-src`
only. Allow `https://*.google-analytics.com`,
`https://*.analytics.google.com`, `https://analytics.google.com`, and
`https://www.google.com` in `connect-src` only: gtag posts `page_view` to
`https://analytics.google.com/g/collect` and falls back to
`https://www.google.com/g/collect`. The shipped configurations list no
analytics origin, matching the tracker-free default.

## Content Security Policy for a self-hosted service

The nginx and Caddy templates use `connect-src 'self' https://itunes.apple.com`.
This is sufficient when Podr and its API service share an origin: the browser
can reach the service, while the service—not the browser—contacts any other
upstream. It also means a fully self-hosted build does not grant browser
connections to `workers.dev`.

If the API is intentionally hosted on a separate origin, add that origin to
`connect-src`. The hosted Cloudflare Pages configuration allows the `workers.dev` service
origin because its default build uses it.
