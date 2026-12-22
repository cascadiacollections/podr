import { JSX } from 'preact';
import { useCallback } from 'preact/hooks';

export interface ISiteFooterProps {
  /** Opens the Hacker News curated collection in-app when on the home page. */
  readonly onOpenHnCollection?: () => void;
}

/**
 * Links every page carries. Plain anchors rather than JS-only buttons, so
 * crawlers, middle-clicks, and visitors without JavaScript still reach them.
 */
export const SiteFooter = ({ onOpenHnCollection }: ISiteFooterProps = {}): JSX.Element => {
  const handleHnClick = useCallback(
    (event: MouseEvent): void => {
      if (
        !onOpenHnCollection ||
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }

      event.preventDefault();
      onOpenHnCollection();
    },
    [onOpenHnCollection]
  );

  return (
    <footer className="app-footer">
      <a href="/?collection=hn" onClick={onOpenHnCollection ? handleHnClick : undefined}>
        HN 2026 podcasts
      </a>
      <a href="/privacy">Privacy policy</a>
      <a href="https://github.com/cascadiacollections/podr">Source code</a>
    </footer>
  );
};
