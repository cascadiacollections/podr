import { JSX } from 'preact';
import { useCallback, useLayoutEffect, useRef } from 'preact/hooks';

import { episodeTitle } from './Result';
import { IQueuedEpisode } from './upNext';
import { usePanelDisclosure } from './usePanelDisclosure';

export interface IUpNextMenuProps {
  readonly queue: ReadonlyArray<IQueuedEpisode>;
  readonly onPlayNow: (key: string) => void;
  readonly onRemove: (key: string) => void;
  readonly onMove: (key: string, offset: -1 | 1) => void;
  readonly onClear: () => void;
}

const HEADING_ID = 'player-bar-queue-heading';

type RowAction = 'up' | 'down' | 'remove';

/** Where focus goes once the list has re-rendered */
type FocusTarget = { readonly key: string; readonly action: RowAction } | 'heading';

const spokenKey = (text: string): string =>
  text.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase();

/**
 * What tells each queued episode's controls apart from another's with the
 * same title: '' when the title is unique in the queue, else its podcast, and
 * its place among them when that is shared too.
 */
export const queueDistinguishers = (queue: ReadonlyArray<IQueuedEpisode>): string[] => {
  const groups = new Map<string, number[]>();

  queue.forEach((entry: IQueuedEpisode, index: number) => {
    const key = spokenKey(episodeTitle(entry.title));
    groups.set(key, [...(groups.get(key) ?? []), index]);
  });

  const distinguishers = queue.map(() => '');

  for (const group of groups.values()) {
    if (group.length < 2) {
      continue;
    }

    const names = group.map((index: number) => queue[index].podcastName.trim());
    const nameKeys = names.map(spokenKey);
    group.forEach((index: number, position: number) => {
      const name = names[position];
      const key = nameKeys[position];
      const unique = Boolean(key) && nameKeys.indexOf(key) === nameKeys.lastIndexOf(key);
      const place = `${position + 1} of ${group.length}`;
      distinguishers[index] = unique ? name : name ? `${name}, ${place}` : place;
    });
  }

  return distinguishers;
};

const QueueIcon = (): JSX.Element => (
  <svg
    className="player-bar__sleep-icon"
    viewBox="0 0 24 24"
    width="16"
    height="16"
    aria-hidden="true"
    focusable="false"
  >
    <path d="M4 6h12M4 12h12M4 18h8M17 15l4 3-4 3z" />
  </svg>
);

/**
 * The up-next queue's control in the player bar, a disclosure like the sleep
 * timer beside it (and sharing its `name`, so one is open at a time). The
 * toggle shows how many episodes are queued; its name is "Up next, 3
 * episodes". The panel lists them in play order. Each title plays that
 * episode now ("Play <title> from <podcast>"); ↑, ↓ and ✕ move it or take it
 * out, and are named for it: "Move <title> up". Clear all empties the queue.
 *
 * Focus stays with what the listener was working on: on a moved episode's
 * same button, or the other one once it reaches an end; after a removal, on
 * the ✕ of the episode that took its place, or the one before; on the heading
 * once nothing is left.
 */
export const UpNextMenu = ({
  queue,
  onPlayNow,
  onRemove,
  onMove,
  onClear,
}: IUpNextMenuProps): JSX.Element => {
  const { detailsRef, toggleRef, close } = usePanelDisclosure();
  const headingRef = useRef<HTMLParagraphElement>(null);
  const buttonsRef = useRef(new Map<string, HTMLButtonElement>());
  const focusRef = useRef<FocusTarget | null>(null);
  const count = queue.length;
  const distinguishers = queueDistinguishers(queue);

  // Before paint, so focus never rests on the page while a row moves
  useLayoutEffect(() => {
    const target = focusRef.current;
    focusRef.current = null;

    if (target === 'heading') {
      headingRef.current?.focus();
    } else if (target) {
      buttonsRef.current.get(`${target.key} ${target.action}`)?.focus();
    }
  }, [queue]);

  const setButton = useCallback(
    (key: string, action: RowAction) =>
      (element: HTMLButtonElement | null): void => {
        const id = `${key} ${action}`;

        if (element) {
          buttonsRef.current.set(id, element);
        } else {
          buttonsRef.current.delete(id);
        }
      },
    []
  );

  const handleMove = (index: number, offset: -1 | 1): void => {
    const { key } = queue[index];
    const to = index + offset;
    // At an end the same button is disabled, so the other one takes focus
    const atEnd = to === 0 || to === count - 1;
    const action: RowAction = offset < 0 ? 'up' : 'down';
    const other: RowAction = offset < 0 ? 'down' : 'up';

    focusRef.current = { key, action: atEnd && count > 1 ? other : action };
    onMove(key, offset);
  };

  const handleRemove = (index: number): void => {
    const neighbour = queue[index + 1] ?? queue[index - 1];

    focusRef.current = neighbour ? { key: neighbour.key, action: 'remove' } : 'heading';
    onRemove(queue[index].key);
  };

  const handleClear = (): void => {
    focusRef.current = 'heading';
    onClear();
  };

  const handlePlay = (key: string): void => {
    onPlayNow(key);
    close(true);
  };

  return (
    <details ref={detailsRef} className="player-bar__queue" name="player-bar-panel">
      <summary
        ref={toggleRef}
        className={`player-bar__sleep-toggle${count > 0 ? ' player-bar__sleep-toggle--on' : ''}`}
      >
        <QueueIcon />
        <span className="visually-hidden">Up next, </span>
        {count}
        <span className="visually-hidden"> {count === 1 ? 'episode' : 'episodes'}</span>
      </summary>
      <section className="player-bar__queue-panel" aria-labelledby={HEADING_ID}>
        <p
          className="player-bar__keys-heading player-bar__queue-heading"
          id={HEADING_ID}
          ref={headingRef}
          tabIndex={-1}
        >
          Up next
        </p>
        {count > 0 ? (
          <>
            <ol className="player-bar__queue-list">
              {queue.map((entry: IQueuedEpisode, index: number) => {
                const title = episodeTitle(entry.title);
                const distinguisher = distinguishers[index];
                const named = distinguisher ? `${title} (${distinguisher})` : title;
                const podcast = entry.podcastName.trim();
                // "Play <title> from <podcast>", with the place too when the
                // podcast does not settle which
                const playName = `Play ${title}${podcast ? ` from ${podcast}` : ''}${
                  distinguisher && distinguisher !== podcast ? ` (${distinguisher})` : ''
                }`;

                return (
                  <li key={entry.key} className="player-bar__queue-item">
                    <button
                      type="button"
                      className="player-bar__queue-play"
                      onClick={() => handlePlay(entry.key)}
                    >
                      {/* Named in one hidden span, so no browser runs the lines together */}
                      <span className="player-bar__queue-title" aria-hidden="true">
                        {title}
                      </span>
                      {podcast ? (
                        <span className="player-bar__queue-podcast" aria-hidden="true">
                          {podcast}
                        </span>
                      ) : null}
                      <span className="visually-hidden">{playName}</span>
                    </button>
                    <button
                      type="button"
                      className="player-bar__queue-action"
                      ref={setButton(entry.key, 'up')}
                      disabled={index === 0}
                      onClick={() => handleMove(index, -1)}
                      title="Move up"
                    >
                      <span aria-hidden="true">↑</span>
                      <span className="visually-hidden">Move {named} up</span>
                    </button>
                    <button
                      type="button"
                      className="player-bar__queue-action"
                      ref={setButton(entry.key, 'down')}
                      disabled={index === count - 1}
                      onClick={() => handleMove(index, 1)}
                      title="Move down"
                    >
                      <span aria-hidden="true">↓</span>
                      <span className="visually-hidden">Move {named} down</span>
                    </button>
                    <button
                      type="button"
                      className="player-bar__queue-action"
                      ref={setButton(entry.key, 'remove')}
                      onClick={() => handleRemove(index)}
                      title="Remove from queue"
                    >
                      <span aria-hidden="true">✕</span>
                      <span className="visually-hidden">Remove {named} from the queue</span>
                    </button>
                  </li>
                );
              })}
            </ol>
            <button type="button" className="player-bar__queue-clear" onClick={handleClear}>
              Clear all<span className="visually-hidden"> from up next</span>
            </button>
          </>
        ) : (
          <p className="player-bar__keys-note">
            Nothing queued. Open an episode’s queue menu to play it next or add it to the queue.
          </p>
        )}
      </section>
    </details>
  );
};
