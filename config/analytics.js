'use strict';

/**
 * Build-time analytics configuration.
 *
 * Podr ships no analytics by default: an unconfigured build emits no third-party
 * script tag and `trackEvent` becomes a no-op. A deployment opts in through
 * environment variables, and every provider except `gtag` is self-hostable free
 * software, so a self-hosted Podr can keep its usage data on its own box.
 *
 *   PODR_ANALYTICS_PROVIDER  none | gtag | umami | plausible | goatcounter
 *   PODR_ANALYTICS_HOST      Origin of the analytics instance, e.g.
 *                            https://stats.example.org. Required for umami,
 *                            plausible, and goatcounter; ignored for gtag.
 *   PODR_ANALYTICS_SITE_ID   Umami website id, Plausible domain, or GA
 *                            measurement id. Ignored for goatcounter, which
 *                            identifies the site by its host.
 */

const SUPPORTED_PROVIDERS = ['none', 'gtag', 'umami', 'plausible', 'goatcounter'];

const GTAG_HOST = 'https://www.googletagmanager.com';

/**
 * `script-src` hosts for gtag. The snippet loads `gtag/js` from this origin.
 */
const GTAG_SCRIPT_ORIGINS = [GTAG_HOST];

/**
 * `connect-src` hosts for gtag.
 *
 * A host-source `https://*.analytics.google.com` matches subdomains such as
 * `region1.analytics.google.com`. It does not match the apex
 * `analytics.google.com`, and that is where gtag posts `page_view`
 * (`/g/collect`). When that post is refused, gtag falls back to
 * `https://www.google.com/g/collect`, and it also fetches
 * `https://www.google.com/ccm/geo`. The script host is not listed here:
 * a page_view does not fetch it (`script-src` is enough to load gtag.js).
 * `https://*.google-analytics.com` stays for `www` and the regional hosts.
 */
const GTAG_CONNECT_ORIGINS = [
  'https://*.google-analytics.com',
  'https://*.analytics.google.com',
  'https://analytics.google.com',
  'https://www.google.com',
];

/**
 * Escapes a value for interpolation into a double-quoted HTML attribute.
 *
 * @param {string} value
 * @returns {string}
 */
function escapeAttribute(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Escapes a value for interpolation into a single-quoted JavaScript string
 * literal inside an inline `<script>` tag.
 *
 * @param {string} value
 * @returns {string}
 */
function escapeJsString(value) {
  return String(value)
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')
    .replace(/</g, '\\u003c');
}

/**
 * @param {string} name - Environment variable name, for the error message
 * @param {string} host
 * @returns {string} The normalized origin
 */
function requireHost(name, host) {
  if (!host) {
    throw new Error(
      `${name} is required when PODR_ANALYTICS_PROVIDER selects a self-hosted provider.`
    );
  }

  let parsed;
  try {
    parsed = new URL(host);
  } catch {
    throw new Error(`${name} must be an absolute URL, got: ${host}`);
  }

  if (
    parsed.protocol !== 'https:' &&
    !(parsed.protocol === 'http:' && parsed.hostname === 'localhost')
  ) {
    throw new Error(`${name} must use https (http://localhost excepted), got: ${host}`);
  }

  if (
    parsed.origin === 'null' ||
    parsed.username ||
    parsed.password ||
    parsed.pathname !== '/' ||
    parsed.search ||
    parsed.hash
  ) {
    throw new Error(`${name} must be an origin, got: ${host}`);
  }

  return parsed.origin;
}

/**
 * @param {string} name - Environment variable name, for the error message
 * @param {string} siteId
 * @returns {string}
 */
function requireSiteId(name, siteId) {
  if (!siteId) {
    throw new Error(`${name} is required for the configured PODR_ANALYTICS_PROVIDER.`);
  }

  return siteId;
}

/**
 * Resolves the analytics configuration for a build.
 *
 * @param {NodeJS.ProcessEnv} [env] - Defaults to `process.env`
 * @returns {{ provider: string, snippet: string, origins: string[] }} The
 * provider name for DefinePlugin, the `<script>` markup to inject into the HTML
 * template, and the origins a deployment's Content-Security-Policy has to allow.
 */
function resolveAnalyticsConfig(env = process.env) {
  const provider = (env.PODR_ANALYTICS_PROVIDER || 'none').trim().toLowerCase();

  if (!SUPPORTED_PROVIDERS.includes(provider)) {
    throw new Error(
      `Unknown PODR_ANALYTICS_PROVIDER "${provider}". Supported: ${SUPPORTED_PROVIDERS.join(', ')}.`
    );
  }

  const host = (env.PODR_ANALYTICS_HOST || '').trim();
  const siteId = (env.PODR_ANALYTICS_SITE_ID || '').trim();

  switch (provider) {
    case 'gtag': {
      const measurementId = requireSiteId('PODR_ANALYTICS_SITE_ID', siteId);

      return {
        provider,
        origins: [...GTAG_SCRIPT_ORIGINS, ...GTAG_CONNECT_ORIGINS],
        snippet: [
          `<script async src="${GTAG_HOST}/gtag/js?id=${encodeURIComponent(measurementId)}"></script>`,
          '<script>',
          '  window.dataLayer = window.dataLayer || [];',
          '  function gtag(){dataLayer.push(arguments);}',
          "  gtag('js', new Date());",
          `  gtag('config', '${escapeJsString(measurementId)}');`,
          '</script>',
        ].join('\n    '),
      };
    }

    case 'umami': {
      const origin = requireHost('PODR_ANALYTICS_HOST', host);
      const websiteId = escapeAttribute(requireSiteId('PODR_ANALYTICS_SITE_ID', siteId));

      return {
        provider,
        origins: [origin],
        snippet:
          `<script defer src="${escapeAttribute(origin)}/script.js" ` +
          `data-website-id="${websiteId}"></script>`,
      };
    }

    case 'plausible': {
      const origin = requireHost('PODR_ANALYTICS_HOST', host);
      const domain = escapeAttribute(requireSiteId('PODR_ANALYTICS_SITE_ID', siteId));

      return {
        provider,
        origins: [origin],
        snippet:
          `<script defer data-domain="${domain}" ` +
          `src="${escapeAttribute(origin)}/js/script.js"></script>`,
      };
    }

    case 'goatcounter': {
      const origin = requireHost('PODR_ANALYTICS_HOST', host);
      const escapedOrigin = escapeAttribute(origin);

      return {
        provider,
        origins: [origin],
        // GoatCounter counts a pageview on load and needs no site id: the
        // endpoint it reports to identifies the site.
        snippet: `<script data-goatcounter="${escapedOrigin}/count" async src="${escapedOrigin}/count.js"></script>`,
      };
    }

    default:
      return { provider: 'none', origins: [], snippet: '' };
  }
}

module.exports = {
  resolveAnalyticsConfig,
  SUPPORTED_PROVIDERS,
  GTAG_SCRIPT_ORIGINS,
  GTAG_CONNECT_ORIGINS,
};
