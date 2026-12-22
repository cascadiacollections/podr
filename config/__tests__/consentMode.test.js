const fs = require('fs');
const path = require('path');

const template = require('lodash/template');

const { CONSENT_REGIONS } = require('../ads');

const source = fs.readFileSync(path.join(__dirname, '../../assets/index.html'), 'utf8');
const render = template(source);

/**
 * Renders the HTML template the way html-webpack-plugin does: lodash, with
 * `<%=` left raw. Only the options the consent block reads vary per case.
 *
 * @param {Record<string, unknown>} overrides
 * @returns {string}
 */
function renderPage(overrides) {
  return render({
    htmlWebpackPlugin: {
      options: {
        title: 'Podr',
        description: 'A podcast player',
        robots: '',
        canonicalUrl: 'https://podrapp.com/',
        ogTitle: 'Podr',
        ogDescription: 'A podcast player',
        siteOrigin: 'https://podrapp.com',
        jsonLd: 'app',
        analyticsProvider: 'none',
        analyticsSnippet: '',
        adsPublisherId: null,
        consentRegions: CONSENT_REGIONS,
        bodyHtml: '<p>Hi</p>',
        ...overrides,
      },
    },
  });
}

/** Bodies of each gtag consent default, in document order. */
function consentDefaults(html) {
  return [...html.matchAll(/gtag\('consent', 'default', \{([\s\S]*?)\}\);/g)].map(
    match => match[1]
  );
}

describe('Google consent default', () => {
  const snippet = "<script>gtag('config', 'G-TESTMEASURE');</script>";

  it('uses a region-scoped default for gtag even without an AdSense publisher id', () => {
    const html = renderPage({
      analyticsProvider: 'gtag',
      analyticsSnippet: snippet,
    });
    const defaults = consentDefaults(html);
    const [regional, everywhere] = defaults;

    expect(defaults).toHaveLength(2);
    expect(regional).toContain("analytics_storage: 'denied'");
    expect(regional).toContain("ad_storage: 'denied'");
    expect(regional).toContain("ad_user_data: 'denied'");
    expect(regional).toContain("ad_personalization: 'denied'");
    expect(regional).not.toContain('wait_for_update');
    expect(regional).toContain('region:');
    for (const region of CONSENT_REGIONS) {
      expect(regional).toContain(JSON.stringify(region));
    }
    expect(regional).toContain('"DE"');
    expect(regional).toContain('"GB"');
    expect(regional).toContain('"CH"');

    expect(everywhere).toContain("analytics_storage: 'granted'");
    expect(everywhere).toContain("ad_storage: 'granted'");
    expect(everywhere).toContain("ad_user_data: 'granted'");
    expect(everywhere).toContain("ad_personalization: 'granted'");
    expect(everywhere).not.toContain('region:');

    expect(html).not.toContain('fundingchoicesmessages.google.com');
    expect(html.indexOf("gtag('consent', 'default'")).toBeLessThan(html.indexOf("gtag('config'"));
  });

  it('keeps the consent prompt and wait_for_update when a publisher id is set', () => {
    const html = renderPage({
      analyticsProvider: 'gtag',
      adsPublisherId: 'pub-1234567890123456',
      analyticsSnippet: snippet,
    });
    const [regional, everywhere] = consentDefaults(html);

    expect(consentDefaults(html)).toHaveLength(2);
    expect(regional).toContain('wait_for_update: 500');
    expect(regional).toContain("analytics_storage: 'denied'");
    for (const region of CONSENT_REGIONS) {
      expect(regional).toContain(JSON.stringify(region));
    }
    expect(everywhere).toContain("analytics_storage: 'granted'");
    expect(everywhere).toContain("ad_storage: 'granted'");

    const consentAt = html.indexOf("gtag('consent', 'default'");
    const promptAt = html.indexOf(
      'https://fundingchoicesmessages.google.com/i/pub-1234567890123456?ers=1'
    );
    const configAt = html.indexOf("gtag('config'");

    expect(promptAt).toBeGreaterThan(-1);
    expect(consentAt).toBeLessThan(promptAt);
    expect(promptAt).toBeLessThan(configAt);
  });

  it('injects no consent default for a non-gtag build', () => {
    const html = renderPage({
      analyticsProvider: 'umami',
      analyticsSnippet: '<script defer src="https://stats.example.org/script.js"></script>',
    });

    expect(consentDefaults(html)).toEqual([]);
    expect(html).not.toContain('fundingchoicesmessages.google.com');
    expect(html).toContain('https://stats.example.org/script.js');
  });

  it('still loads the consent prompt for ads when analytics is off', () => {
    const html = renderPage({
      analyticsProvider: 'none',
      adsPublisherId: 'pub-1234567890123456',
    });

    expect(consentDefaults(html)).toEqual([]);
    expect(html).toContain(
      'https://fundingchoicesmessages.google.com/i/pub-1234567890123456?ers=1'
    );
  });
});
