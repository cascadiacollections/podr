import { JSX } from 'preact';
import { useEffect } from 'preact/hooks';

import { SiteFooter } from './SiteFooter';

export const PRIVACY_PATH = '/privacy';

/** Keep in step with PRIVACY_LASTMOD in config/sitemap.js (2026-12-09). */
const LAST_UPDATED = 'December 9, 2026';

/** The <title> of the prerendered /privacy document. config/pages.js reads this. */
export const PRIVACY_DOCUMENT_TITLE = 'Privacy policy · Podr';

const CONTACT_EMAIL = 'kevin@cascadiacollections.com';
const MEASUREMENT_ID = 'G-19Z3SPSJPY';
/** GA4 session cookie: `_ga_` plus the measurement id with the `G-` prefix removed. */
const GA_SESSION_COOKIE = `_ga_${MEASUREMENT_ID.replace(/^G-/, '')}`;

/**
 * The privacy policy for podrapp.com. It names the Google Analytics cookies,
 * the regional consent default, and how a visitor opts out. AdSense also
 * requires the advertising disclosures below.
 */
export const PrivacyPolicy = (): JSX.Element => {
  useEffect(() => {
    document.title = PRIVACY_DOCUMENT_TITLE;
  }, []);

  return (
    <div>
      <header className="app-bar">
        <p className="app-brand-heading">
          <a className="app-brand" href="/">
            <span className="app-brand__mark" aria-hidden="true">🎧</span>
            <span>Podr</span>
          </a>
        </p>
      </header>

      <main className="app-main legal">
        <h1>Privacy policy</h1>
        <p className="legal__updated">Last updated {LAST_UPDATED}</p>

        <p>
          Podr (podrapp.com) is an open source podcast player. This page explains what data
          the site and the services it uses collect, and the choices you have.
        </p>

        <h2>What stays on your device</h2>
        <p>
          Your favorite podcasts and the episodes you last opened are stored in your
          browser&apos;s local storage. We never receive that list, and clearing your site data
          removes it.
        </p>

        <h2>Search and podcast lookups</h2>
        <p>
          To find podcasts and load their episodes, the site sends your search text, and the
          address of each podcast feed you open, to the Podr API, which runs on Cloudflare
          Workers. The API looks podcasts up through Apple&apos;s iTunes Search API and the
          podcast&apos;s own feed. Like any web server it sees your IP address, which it uses to
          rate-limit requests, and Cloudflare keeps request logs, including the requested
          address, for a limited time. We do not use this to build a profile of you. Episode
          audio and artwork load directly from the podcast&apos;s host and Apple, which see
          your IP address too.
        </p>

        <h2>Google Analytics</h2>
        <p>
          We use Google Analytics 4 (measurement ID {MEASUREMENT_ID}) to understand how the site
          is used: which pages are visited, roughly where visitors come from, the browser and
          device, and events such as when a search is made (but not what you searched for), which
          episodes are played, which podcasts are added to or removed from favorites, and errors.
          Google Analytics estimates a coarse location from your IP address and does not store the
          full address. We are the controller of this information, and Google processes it on our
          behalf as a processor, under its own{' '}
          <a href="https://policies.google.com/privacy">privacy policy</a> and{' '}
          <a href="https://business.safety.google/adsprocessorterms/">data processing terms</a>.
        </p>
        <p>
          When analytics storage is allowed, Google Analytics sets two first-party cookies on this
          site. <code>_ga</code> distinguishes browsers and lasts up to two years.{' '}
          <code>{GA_SESSION_COOKIE}</code> stores session state for this
          property and lasts up to two years. In the EEA, the UK and Switzerland, consent for
          analytics and advertising storage is denied by default. Elsewhere it is granted by
          default, so those analytics cookies are set when you visit. Where analytics cookies are
          off, Google may still receive these events without cookies or identifiers. You can see{' '}
          <a href="https://policies.google.com/technologies/partner-sites">
            how Google uses information from sites that use its services
          </a>
          , or install the{' '}
          <a href="https://tools.google.com/dlpage/gaoptout">Google Analytics opt-out add-on</a>.
        </p>

        <h2>Advertising</h2>
        <p>
          Podr may show ads served by Google AdSense. Google and its partners use cookies to serve
          ads based on your previous visits to this and other websites. Google&apos;s use of
          advertising cookies, including the DoubleClick cookie, lets it and its partners serve
          ads to you based on those visits.
        </p>
        <p>
          Third-party vendors and ad networks may also serve ads on this site and set their own
          cookies or use web beacons to measure and personalize ads. Their use of that data is
          governed by their own privacy policies. You can learn more about these vendors and opt
          out of some of them at{' '}
          <a href="https://optout.aboutads.info">aboutads.info</a> and{' '}
          <a href="https://www.youronlinechoices.eu">youronlinechoices.eu</a>.
        </p>

        <h2>Your choices</h2>
        <ul>
          <li>
            Turn off personalized ads from Google in{' '}
            <a href="https://adssettings.google.com">Google Ads Settings</a>{' '}
            (adssettings.google.com).
          </li>
          <li>
            Outside the EEA, the UK and Switzerland, analytics and advertising storage is granted
            by default. In the EEA, the UK and Switzerland it is denied by default. When a consent
            prompt is shown, you can accept those cookies and change your choice later from the
            privacy and cookie settings link that prompt provides. When no prompt is shown,
            analytics and advertising cookies stay off for visitors in those regions. To opt out
            where storage is granted, install the Google Analytics opt-out add-on linked above.
          </li>
          <li>Block or delete cookies in your browser settings.</li>
        </ul>

        <h2>Contact</h2>
        <p>
          Questions about this policy: <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
        </p>
      </main>

      <SiteFooter />
    </div>
  );
};
