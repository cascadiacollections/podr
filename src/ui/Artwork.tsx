import { FunctionComponent } from 'preact';

import { toSecureHttpUrl } from '../utils/helpers';

export interface IArtworkProps {
  /** Preferred image. A non-web URL is treated as missing. */
  readonly src: string;
  /** Optional higher-resolution source for a 2x srcset. */
  readonly largeSrc?: string;
  readonly className: string;
  readonly width: number;
  readonly height: number;
  readonly lazy?: boolean;
  readonly draggable?: boolean;
}

/**
 * Encodes characters that break the HTML `srcset` candidate list grammar
 * (ASCII whitespace splits a URL from its descriptor, and leading/trailing
 * commas are consumed as candidate delimiters), while preserving interior
 * commas used in CDN transform paths.
 */
const toSrcSetUrl = (url: string): string =>
  url
    .replace(/[\t\n\f\r ]/g, encodeURIComponent)
    .replace(/^,+|,+$/g, (commas: string) => '%2C'.repeat(commas.length));

/**
 * Podcast artwork, or a sized stand-in when the feed has none.
 * The stand-in keeps the card, hero, and player from showing a broken image.
 */
export const Artwork: FunctionComponent<IArtworkProps> = ({
  src,
  largeSrc = '',
  className,
  width,
  height,
  lazy = true,
  draggable,
}: IArtworkProps) => {
  const artwork = toSecureHttpUrl(src);
  const artworkLarge = toSecureHttpUrl(largeSrc);
  const shown = artwork || artworkLarge;

  if (!shown) {
    return (
      <span className={`${className} artwork-fallback`} aria-hidden="true">
        🎧
      </span>
    );
  }

  return (
    <img
      className={className}
      src={shown}
      srcSet={
        artwork && artworkLarge
          ? `${toSrcSetUrl(artwork)} 1x, ${toSrcSetUrl(artworkLarge)} 2x`
          : undefined
      }
      width={width}
      height={height}
      alt=""
      loading={lazy ? 'lazy' : 'eager'}
      decoding="async"
      draggable={draggable}
    />
  );
};
