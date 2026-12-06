import { ComponentChild, render } from 'preact';

/**
 * Renders the app into #root in place of the prerendered document.
 *
 * #root ships with static markup for crawlers that do not run JavaScript
 * (assets/prerender). Preact 11's render() no longer adopts or removes markup
 * it did not create, so without clearing it the static header, main, and
 * footer stayed below the app: a second h1, a second main landmark, and a
 * duplicate page under the footer.
 */
export function mountPage(root: HTMLElement, page: ComponentChild): void {
  root.replaceChildren();
  render(page, root);
}
