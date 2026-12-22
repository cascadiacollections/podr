/**
 * Homepage copy that ships in the document and stays after the app mounts.
 *
 * config/pages.js copies HOME_LEDE into the home document's meta description.
 * assets/prerender/home.html repeats the heading, that sentence, and
 * HOME_FEATURES, so a crawler that does not run JavaScript still reads them.
 * The browse view renders the same words after it replaces that document.
 * A test keeps the copies the same.
 *
 * The features are only what the app does: search, the top chart, starring a
 * show onto this device, and playing an episode in the browser.
 */
export const HOME_HEADING = 'Podr podcast player';

export const HOME_LEDE =
  'Podr is a free, open source podcast player for the web. Search podcasts, star your favorites to keep them offline, and listen right in the browser.';

export const HOME_FEATURES: readonly string[] = [
  'Search podcasts and play their episodes in the browser.',
  'Browse a chart of top podcasts.',
  'Star a podcast to keep it on this device, ready to open offline.',
];
