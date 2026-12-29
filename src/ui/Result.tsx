import { FunctionComponent } from 'preact';
import { memo } from 'preact/compat';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'preact/hooks';

import { isResumable } from './resumePositions';
import { isVideoEnclosure } from './videoEnclosure';

const SECONDS_PER_MINUTE = 60 as const;
const MINUTES_PER_HOUR = 60 as const;

/**
 * Date formatting for episodes from this year, where the year is noise
 */
const DATE_FORMAT_OPTIONS = {
  month: 'short',
  day: 'numeric',
} as const satisfies Intl.DateTimeFormatOptions;

/**
 * Date formatting for older episodes
 */
const DATED_FORMAT_OPTIONS = {
  ...DATE_FORMAT_OPTIONS,
  year: 'numeric',
} as const satisfies Intl.DateTimeFormatOptions;

/**
 * Formats a duration the way people say it: "1 hr 5 min", "42 min".
 * @param duration - Duration in seconds
 * @returns The formatted duration, or an empty string when it is unknown
 */
export function formatDuration(duration: number): string {
  if (!duration || !Number.isFinite(duration) || duration <= 0) {
    return '';
  }

  const totalMinutes = Math.round(duration / SECONDS_PER_MINUTE);

  if (totalMinutes < 1) {
    return '< 1 min';
  }

  const hours = Math.floor(totalMinutes / MINUTES_PER_HOUR);
  const minutes = totalMinutes % MINUTES_PER_HOUR;

  if (hours === 0) {
    return `${minutes} min`;
  }

  return minutes === 0 ? `${hours} hr` : `${hours} hr ${minutes} min`;
}

/**
 * Formats a position in an episode as a clock reads it: "4:05", "1:02:09".
 * @param seconds - Position in seconds, rounded down to the whole second
 */
export function formatClock(seconds: number): string {
  const total = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  const hours = Math.floor(total / (SECONDS_PER_MINUTE * MINUTES_PER_HOUR));
  const minutes = Math.floor(total / SECONDS_PER_MINUTE) % MINUTES_PER_HOUR;
  const secs = String(total % SECONDS_PER_MINUTE).padStart(2, '0');

  return hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}:${secs}` : `${minutes}:${secs}`;
}

/** ISO 8601, as the feed service writes dates it could read: 2026-01-02[T03:04[:05[.678]]][Z|±hh[:]mm] */
const ISO_PUB_DATE =
  /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(?:Z|([+-])(\d{2}):?(\d{2}))?)?$/i;

/** RFC 822/2822, as RSS writes them: [Mon, ]2 Jan 2006[ 15:04[:05][ +0000|GMT]] */
const RFC_PUB_DATE =
  /^(?:[a-z]+,?\s*)?(\d{1,2})\s+([a-z]{3})[a-z]*\.?\s+(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*(?:([+-])(\d{2})(\d{2})|[a-z]{1,5}))?)?$/i;

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** Whether a numeric timezone offset is within 00:00–23:59 before Date parses it. */
function isValidOffset(hours: string | undefined, minutes: string | undefined): boolean {
  return (
    hours === undefined || minutes === undefined || (Number(hours) <= 23 && Number(minutes) <= 59)
  );
}

/** Whether the parts name a real day and time, before the engine rolls Feb 30 into March. */
function isCalendarDate(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number
): boolean {
  // Date.UTC maps years 0–99 to 1900–1999, losing the leap day in year 0000.
  const monthEnd = new Date(0);
  monthEnd.setUTCFullYear(year, month, 0);
  const daysInMonth = monthEnd.getUTCDate();

  return (
    month >= 1 &&
    month <= 12 &&
    day >= 1 &&
    day <= daysInMonth &&
    hour <= 23 &&
    minute <= 59 &&
    second <= 59
  );
}

/**
 * Reads a feed's publication date, strictly. The engine's own parser takes
 * nearly anything: "Episode 12" is December 2001, "+12026" a five-digit year,
 * and Feb 30 rolls into March. Only an ISO 8601 or RFC 822 date with a
 * four-digit year and a real day is read.
 * @param value - The date as given by the feed
 * @returns The date, or undefined when the field is not one
 */
export function parsePubDate(value: string): Date | undefined {
  if (!value || typeof value !== 'string') {
    return undefined;
  }

  const trimmed = value.trim();
  const iso = ISO_PUB_DATE.exec(trimmed);
  const rfc = iso ? null : RFC_PUB_DATE.exec(trimmed);
  let parts: number[];

  if (iso) {
    if (!isValidOffset(iso[8], iso[9])) {
      return undefined;
    }
    parts = [iso[1], iso[2], iso[3], iso[4], iso[5], iso[6]].map(part => Number(part ?? 0));
  } else if (rfc) {
    if (!isValidOffset(rfc[8], rfc[9])) {
      return undefined;
    }
    const month = MONTHS.indexOf(rfc[2].toLowerCase()) + 1;
    parts = [rfc[3], String(month), rfc[1], rfc[4], rfc[5], rfc[6]].map(part => Number(part ?? 0));
  } else {
    return undefined;
  }

  const [year, month, day, hour, minute, second] = parts;

  if (!isCalendarDate(year, month, day, hour, minute, second)) {
    return undefined;
  }

  // ECMAScript parses date-only ISO strings as UTC midnight, which shifts
  // them to the previous day (and previous year for Jan 1) west of UTC.
  // Construct local midnight to match the other timezone-less date formats.
  if (iso && iso[4] === undefined) {
    const localDate = new Date(year, month - 1, day);
    localDate.setFullYear(year, month - 1, day);
    return Number.isFinite(localDate.getTime()) ? localDate : undefined;
  }

  // ECMAScript only guarantees 0000–0099 years are kept literal for ISO
  // strings with a 'T' separator; V8's fallback parser remaps 0000–0049 to
  // 2000–2049 and 0050–0099 to 1950–1999.
  if (iso) {
    const normalized = trimmed.replace(/^(\d{4}-\d{2}-\d{2})[t ]/i, '$1T').replace(/z$/i, 'Z');
    const date = new Date(normalized);
    return Number.isFinite(date.getTime()) ? date : undefined;
  }

  if (rfc && year < 100) {
    if (rfc[7] !== undefined) {
      const date = new Date(0);
      date.setUTCFullYear(year, month - 1, day);
      date.setUTCHours(hour, minute, second, 0);
      const sign = rfc[7] === '-' ? -1 : 1;
      const offsetMinutes = sign * (Number(rfc[8]) * 60 + Number(rfc[9]));
      date.setTime(date.getTime() - offsetMinutes * 60_000);
      return Number.isFinite(date.getTime()) ? date : undefined;
    }

    const tzToken = /\s+([a-z]{1,5})$/i.exec(trimmed)?.[1].toUpperCase();
    if (!tzToken) {
      const localDate = new Date(0);
      localDate.setFullYear(year, month - 1, day);
      localDate.setHours(hour, minute, second, 0);
      return Number.isFinite(localDate.getTime()) ? localDate : undefined;
    }

    // Parse named timezones (GMT, EST, ...) with a leap-parity placeholder year
    // so V8 does not remap 0000–0099 into 1950–2049, then shift back.
    const placeholder = year % 4 === 0 ? 2000 : 2001;
    const replaced = trimmed.replace(
      /^((?:[a-z]+,?\s*)?\d{1,2}\s+[a-z]{3}[a-z]*\.?\s+)\d{4}/i,
      `$1${placeholder}`
    );
    const parsed = new Date(replaced);
    if (!Number.isFinite(parsed.getTime())) {
      return undefined;
    }
    parsed.setUTCFullYear(parsed.getUTCFullYear() - (placeholder - year));
    return Number.isFinite(parsed.getTime()) ? parsed : undefined;
  }

  const date = new Date(trimmed);
  return Number.isFinite(date.getTime()) ? date : undefined;
}

/**
 * Formats a publication date, leaving out the year for this year's episodes
 * @param isoString - The date as given by the feed
 * @param now - The current time, for deciding whether the year is needed
 * @returns The formatted date, or an empty string when there is none to show
 */
export function formatPubDate(isoString: string, now: Date = new Date()): string {
  const date = parsePubDate(isoString);

  if (!date) {
    return '';
  }

  return date.toLocaleDateString(
    undefined,
    date.getFullYear() === now.getFullYear() ? DATE_FORMAT_OPTIONS : DATED_FORMAT_OPTIONS
  );
}

/**
 * What an episode is called on screen. A feed can leave the title blank, and a
 * row whose button has no text has no name either.
 */
export function episodeTitle(title: string): string {
  return typeof title === 'string' && title.trim() ? title : 'Untitled episode';
}

/**
 * How two names compare when heard: case and runs of spaces do not count.
 */
function spokenKey(title: string): string {
  return episodeTitle(title).trim().replace(/\s+/g, ' ').toLocaleLowerCase();
}

/**
 * What tells each episode's button apart from another with the same title.
 * Feeds reuse titles ("Bonus", "Trailer", a recurring segment), and a screen
 * reader's list of buttons would otherwise hold several identical names.
 * @param results - The whole list, so a name does not change as more rows are shown
 * @param now - The current time, for formatting dates as the rows do
 * @returns For each result, in order: '' when its title is unique in the list;
 *   its date when that settles it; otherwise its place among the episodes with
 *   that title ("2 of 3"), after the date when there is one
 */
export function episodeDistinguishers(
  results: ReadonlyArray<IFeedItem>,
  now: Date = new Date()
): string[] {
  const groups = new Map<string, number[]>();
  results.forEach((result: IFeedItem, index: number) => {
    const key = spokenKey(result.title);
    const group = groups.get(key);
    if (group) {
      group.push(index);
    } else {
      groups.set(key, [index]);
    }
  });

  const distinguishers = results.map(() => '');
  for (const group of groups.values()) {
    if (group.length < 2) {
      continue;
    }
    const dates = group.map((index: number) => formatPubDate(results[index].pubDate, now));
    group.forEach((index: number, position: number) => {
      const date = dates[position];
      const dateIsUnique = Boolean(date) && dates.indexOf(date) === dates.lastIndexOf(date);
      const place = `${position + 1} of ${group.length}`;
      distinguishers[index] = dateIsUnique ? date : date ? `${date}, ${place}` : place;
    });
  }
  return distinguishers;
}

/**
 * Podcast episode enclosure information
 */
export interface IEnclosure {
  readonly link: string;
  readonly duration: number;
  /** MIME type supplied by the feed converter, when present */
  readonly type?: string;
  /** Legacy playable item link, not an enclosure supplied by the feed */
  readonly isItemLink?: true;
}

/**
 * Represents a podcast feed item/episode
 */
export interface IFeedItem {
  readonly guid: string;
  readonly title: string;
  readonly description: string;
  readonly pubDate: string;
  readonly enclosure: IEnclosure;
}

/**
 * Props for the Result component
 */
export interface IResultProps {
  readonly result: IFeedItem;
  readonly onClick: (result: IFeedItem) => void;
  /** Whether this episode is the one loaded in the player */
  readonly isCurrent?: boolean;
  /**
   * Said after the title when another episode in the list has the same one,
   * from {@link episodeDistinguishers}
   */
  readonly distinguisher?: string;
  /** Where the listener left this episode, in seconds; playing it resumes there */
  readonly resumeAt?: number;
  /** Whether the listener finished this episode or marked it as played */
  readonly isPlayed?: boolean;
  /**
   * Marks the episode as played, or unplayed when it is. Without it the row
   * has no such button.
   */
  readonly onTogglePlayed?: (result: IFeedItem, played: boolean) => void;
  /** Whether the episode is in the up-next queue */
  readonly isQueued?: boolean;
  /**
   * Plays the episode next, adds it to the end of the queue, or takes it out.
   * Without it the row has no queue menu.
   */
  readonly onQueue?: (result: IFeedItem, action: QueueAction) => void;
}

/** What an episode row's queue menu does */
export type QueueAction = 'next' | 'last' | 'remove';

const QueueIcon = ({ queued }: { readonly queued: boolean }) => (
  <svg
    className="episode__queue-icon"
    viewBox="0 0 24 24"
    width="16"
    height="16"
    aria-hidden="true"
    focusable="false"
  >
    <path
      d={queued ? 'M3 6h12M3 12h12M3 18h7M14 18l3 3 5-6' : 'M3 6h12M3 12h12M3 18h7M18 14v8M14 18h8'}
    />
  </svg>
);

/**
 * How far through an episode a position is, as a percentage for the progress
 * bar, or undefined when the length is unknown
 */
export function progressPercent(seconds: number, duration: number): number | undefined {
  if (!Number.isFinite(duration) || duration <= 0 || !Number.isFinite(seconds)) {
    return undefined;
  }

  return Math.min(100, Math.max(0, Math.round((seconds / duration) * 100)));
}

/**
 * An episode in the list: what it is, when it came out, how long it runs, and
 * enough of its description to tell it apart from its neighbours.
 *
 * The button is the title, and its accessible name is what it does to which
 * episode: "Play <title>", or "Pause or resume <title>" for the one in the
 * player. The verb stands for the ▶ or ♪ drawn before the title, so the name
 * reads in the row's visible order and contains the visible title (WCAG
 * 2.5.3). Every row's name differs: an episode whose title another shares
 * adds its date, or its place among them. The date and length describe the
 * button. The summary is plain text after it, read in browse mode but not on
 * every focus, since feeds put whole show notes there.
 *
 * The button's ::after stretches over the row, so the whole row is still one
 * pointer target, and the focus ring outlines the row. The one other control,
 * the ✓ that marks the episode as played or unplayed, sits above it at the
 * row's end, and is named for its episode the same way: "Mark <title> as
 * played". A played episode says "Played" after its length; one left partway
 * says where, with a bar showing how far that is when the feed gives a length.
 *
 * Before the ✓, a queue button ("Queue options for <title>") opens a row of
 * actions under the episode: "Play next" and "Add to queue", or "Remove from
 * queue" for one already queued, each named for the episode too. Choosing
 * one, or Escape from the button or an action, closes the row and puts focus
 * back on the queue button. A
 * queued episode says "In queue" after its length, and its button is filled.
 */
export const Result: FunctionComponent<IResultProps> = memo(
  ({
    onClick,
    result,
    isCurrent = false,
    distinguisher = '',
    resumeAt,
    isPlayed = false,
    onTogglePlayed,
    isQueued = false,
    onQueue,
  }: IResultProps) => {
    const { title, pubDate, enclosure, description } = result;
    const shownTitle = episodeTitle(title);

    // Feeds routinely omit the enclosure on trailer and note-only entries
    const isPlayable = Boolean(enclosure?.link);
    const enclosureDuration = enclosure?.duration ?? 0;

    const metaId = useId();
    const queueActionsId = useId();
    const [queueOpen, setQueueOpen] = useState(false);
    const queueToggleRef = useRef<HTMLButtonElement>(null);

    const closeQueue = useCallback(() => {
      setQueueOpen(false);
      queueToggleRef.current?.focus();
    }, []);

    const handleQueue = useCallback(
      (action: QueueAction) => {
        onQueue?.(result, action);
        closeQueue();
      },
      [closeQueue, onQueue, result]
    );

    const handleQueueKeyDown = useCallback(
      (event: KeyboardEvent) => {
        if (event.key === 'Escape' && !event.defaultPrevented) {
          event.preventDefault();
          closeQueue();
        }
      },
      [closeQueue]
    );

    const handleClick = useCallback(() => {
      onClick(result);
    }, [result, onClick]);

    const handleTogglePlayed = useCallback(() => {
      onTogglePlayed?.(result, !isPlayed);
    }, [result, isPlayed, onTogglePlayed]);

    const formattedDate = useMemo(() => formatPubDate(pubDate), [pubDate]);
    // An RFC 822 date is not a valid datetime attribute; the ISO form is
    const machineDate = useMemo(() => parsePubDate(pubDate)?.toISOString(), [pubDate]);
    const formattedDuration = useMemo(() => formatDuration(enclosureDuration), [enclosureDuration]);
    // Not on the episode in the player, whose own controls show where it is.
    // The feed's length rules out a position the player would not resume.
    const resumeClock =
      !isCurrent &&
      !isPlayed &&
      isPlayable &&
      resumeAt !== undefined &&
      isResumable(resumeAt, enclosureDuration)
        ? formatClock(resumeAt)
        : '';
    const progress =
      resumeClock && resumeAt !== undefined
        ? progressPercent(resumeAt, enclosureDuration)
        : undefined;
    // The player's own controls stand for the episode it holds
    const showPlayed = isPlayed && !isCurrent && isPlayable;
    const canMark = Boolean(onTogglePlayed) && isPlayable && !isCurrent;
    const canQueue = Boolean(onQueue) && isPlayable && !isCurrent;

    // Close the queue actions when queueing becomes unavailable so they do not
    // reopen unexpectedly if the row becomes queueable again later.
    useEffect(() => {
      if (!canQueue) {
        setQueueOpen(false);
      }
    }, [canQueue]);
    const showQueued = isQueued && canQueue;
    const video = enclosure && isVideoEnclosure(enclosure);
    const hasMeta = Boolean(
      formattedDate || formattedDuration || video || resumeClock || showPlayed || showQueued
    );
    const metaBeforeStatus = Boolean(formattedDate || formattedDuration || video);

    // Choosing the loaded episode again pauses or resumes it
    const verb = isCurrent ? 'Pause or resume' : 'Play';
    const status = isCurrent ? 'now playing' : isPlayable ? '' : 'no audio available';
    // One aside after the title. It opens with a space, so the name reads
    // the same whether or not a browser spaces out the hidden span.
    const aside = [distinguisher, status].filter(Boolean).join(', ');
    const after = aside ? ` (${aside})` : '';
    // Named like the play button, so each row's is unique too
    const named = `${shownTitle}${distinguisher ? ` (${distinguisher})` : ''}`;
    const markName = `Mark ${named} as ${isPlayed ? 'unplayed' : 'played'}`;
    // Each action's whole name is in one hidden span, so no browser spaces out
    // the colon: "Play next: <title>"
    const queueVerb = isQueued ? 'Remove from queue' : 'Add to queue';

    const className = isCurrent
      ? 'episode episode--current'
      : !isPlayable
        ? 'episode episode--unavailable'
        : showPlayed
          ? 'episode episode--played'
          : 'episode';

    return (
      <li className={className}>
        <span className="episode__play" aria-hidden="true">
          {isCurrent ? '♪' : '▶'}
        </span>
        <div className="episode__body">
          <button
            type="button"
            className="episode__button"
            onClick={handleClick}
            disabled={!isPlayable}
            aria-current={isCurrent ? 'true' : undefined}
            aria-describedby={hasMeta ? metaId : undefined}
          >
            <span className="visually-hidden">{verb} </span>
            {shownTitle}
            {after ? <span className="visually-hidden">{after}</span> : null}
          </button>
          {hasMeta ? (
            <span className="episode__meta" id={metaId}>
              {formattedDate ? <time dateTime={machineDate}>{formattedDate}</time> : null}
              {/* Spaces outside the hidden dot, so the description reads "Dec 5 1 hr" */}
              {formattedDate && formattedDuration ? (
                <>
                  {' '}
                  <span aria-hidden="true">·</span>{' '}
                </>
              ) : null}
              {formattedDuration ? <span>{formattedDuration}</span> : null}
              {video ? (
                <>
                  {formattedDate || formattedDuration ? (
                    <>
                      {' '}
                      <span aria-hidden="true">·</span>{' '}
                    </>
                  ) : null}
                  <span>Video</span>
                </>
              ) : null}
              {resumeClock || showPlayed ? (
                <>
                  {metaBeforeStatus ? (
                    <>
                      {' '}
                      <span aria-hidden="true">·</span>{' '}
                    </>
                  ) : null}
                  {resumeClock ? (
                    <span className="episode__resume">Resume at {resumeClock}</span>
                  ) : (
                    <span className="episode__played">
                      <span aria-hidden="true">✓ </span>Played
                    </span>
                  )}
                </>
              ) : null}
              {showQueued ? (
                <>
                  {metaBeforeStatus || resumeClock || showPlayed ? (
                    <>
                      {' '}
                      <span aria-hidden="true">·</span>{' '}
                    </>
                  ) : null}
                  <span className="episode__queued">In queue</span>
                </>
              ) : null}
            </span>
          ) : null}
          {progress !== undefined ? (
            // The resume time above says the same in words
            <span className="episode__progress" aria-hidden="true">
              <span className="episode__progress-fill" style={{ width: `${progress}%` }} />
            </span>
          ) : null}
          {description ? <p className="episode__summary">{description}</p> : null}
        </div>
        {canQueue ? (
          <button
            type="button"
            ref={queueToggleRef}
            className={
              isQueued
                ? 'episode__mark episode__queue episode__mark--played'
                : 'episode__mark episode__queue'
            }
            aria-expanded={queueOpen ? 'true' : 'false'}
            aria-controls={queueOpen ? queueActionsId : undefined}
            onClick={() => setQueueOpen((open: boolean) => !open)}
            onKeyDown={queueOpen ? handleQueueKeyDown : undefined}
            title="Queue"
          >
            <QueueIcon queued={isQueued} />
            <span className="visually-hidden">Queue options for {named}</span>
          </button>
        ) : null}
        {canQueue && queueOpen ? (
          // Escape from either action closes the row; the buttons handle the rest
          // oxlint-disable-next-line jsx-a11y/no-static-element-interactions
          <div
            className="episode__queue-actions"
            id={queueActionsId}
            onKeyDown={handleQueueKeyDown}
          >
            <button
              type="button"
              className="pill-button episode__queue-action"
              onClick={() => handleQueue('next')}
            >
              <span aria-hidden="true">Play next</span>
              <span className="visually-hidden">Play next: {named}</span>
            </button>
            <button
              type="button"
              className="pill-button episode__queue-action"
              onClick={() => handleQueue(isQueued ? 'remove' : 'last')}
            >
              <span aria-hidden="true">{queueVerb}</span>
              <span className="visually-hidden">
                {queueVerb}: {named}
              </span>
            </button>
          </div>
        ) : null}
        {canMark ? (
          <button
            type="button"
            className={isPlayed ? 'episode__mark episode__mark--played' : 'episode__mark'}
            onClick={handleTogglePlayed}
            title={isPlayed ? 'Mark unplayed' : 'Mark played'}
          >
            <span aria-hidden="true">✓</span>
            <span className="visually-hidden">{markName}</span>
          </button>
        ) : null}
      </li>
    );
  },
  // Enhanced comparison function for better memoization
  (prevProps: IResultProps, nextProps: IResultProps): boolean => {
    // Check if it's the same episode by GUID (most efficient)
    if (prevProps.result.guid !== nextProps.result.guid) {
      return false;
    }

    // Check if click handler reference changed (optimization for function identity)
    if (prevProps.onClick !== nextProps.onClick) {
      return false;
    }

    if (prevProps.isCurrent !== nextProps.isCurrent) {
      return false;
    }

    if (prevProps.distinguisher !== nextProps.distinguisher) {
      return false;
    }

    if (!Object.is(prevProps.resumeAt, nextProps.resumeAt)) {
      return false;
    }

    if (
      prevProps.isPlayed !== nextProps.isPlayed ||
      prevProps.onTogglePlayed !== nextProps.onTogglePlayed
    ) {
      return false;
    }

    if (prevProps.isQueued !== nextProps.isQueued || prevProps.onQueue !== nextProps.onQueue) {
      return false;
    }

    // Check critical fields that affect rendering
    const prevResult = prevProps.result;
    const nextResult = nextProps.result;

    return (
      prevResult.title === nextResult.title &&
      prevResult.description === nextResult.description &&
      prevResult.pubDate === nextResult.pubDate &&
      // Duration is numeric. Object.is matches Preact 11 hook deps: NaN equals NaN, and -0 does not equal 0.
      Object.is(prevResult.enclosure?.duration, nextResult.enclosure?.duration) &&
      prevResult.enclosure?.link === nextResult.enclosure?.link &&
      prevResult.enclosure?.type === nextResult.enclosure?.type &&
      prevResult.enclosure?.isItemLink === nextResult.enclosure?.isItemLink
    );
  }
);
