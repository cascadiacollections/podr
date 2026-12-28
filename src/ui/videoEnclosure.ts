import { hasWebHost } from '../utils/helpers';
import type { IEnclosure } from './Result';

/** Prefer the feed's media type. Never probe the URL or infer from query strings. */
export const isVideoEnclosure = ({ link, type, isItemLink }: IEnclosure): boolean => {
  if (isItemLink || !/^https?:\/\//i.test(link) || !hasWebHost(link)) {
    return false;
  }

  const declared = type?.trim();
  const mime = declared?.split(';', 1)[0].trim().toLowerCase();
  if (declared && mime !== 'application/octet-stream') {
    // An explicit audio type (including audio/mp4) wins over the extension.
    return /^video\/[a-z0-9][a-z0-9!#$&^_.+-]*$/.test(mime ?? '');
  }

  try {
    const url = new URL(link);
    return /^https?:$/.test(url.protocol) && /\.(?:mp4|m4v|webm)$/i.test(url.pathname);
  } catch {
    return false;
  }
};
