import { FunctionComponent } from 'preact';

import { HN_CURATED_COLLECTION } from '../data/hnPodcasts';
import { IFeed } from '../utils/AppContext';
import { HnCuratedView } from './HnCuratedView';

export interface IHnCuratedPageProps {
  readonly favoriteUrls: ReadonlySet<string>;
  readonly lastOpenedUrl: string;
  readonly onBack: () => void;
  readonly onOpen: (feed: IFeed) => void;
  readonly onToggleFavorite: (feed: IFeed) => void;
}

/**
 * Lazy-loaded entry for the Hacker News curated list so the 24-show dataset
 * and OPML exporter stay out of the main app entrypoint bundle.
 */
const HnCuratedPage: FunctionComponent<IHnCuratedPageProps> = ({
  favoriteUrls,
  lastOpenedUrl,
  onBack,
  onOpen,
  onToggleFavorite,
}: IHnCuratedPageProps) => (
  <HnCuratedView
    collection={HN_CURATED_COLLECTION}
    favoriteUrls={favoriteUrls}
    lastOpenedUrl={lastOpenedUrl}
    onBack={onBack}
    onOpen={onOpen}
    onToggleFavorite={onToggleFavorite}
  />
);

export default HnCuratedPage;
