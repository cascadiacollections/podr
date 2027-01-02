/**
 * The queue panel in the player bar: names that say which episode each
 * control acts on, and focus that stays with the listener's work as episodes
 * move and leave.
 */
import { fireEvent, render, screen, within } from '@testing-library/preact';
import { useState } from 'preact/hooks';

import { episodeKey } from '../resumePositions';
import { IQueuedEpisode, moveInQueue, removeFromQueue } from '../upNext';
import { queueDistinguishers, UpNextMenu } from '../UpNextMenu';

const entry = (
  guid: string,
  title = `Episode ${guid}`,
  podcastName = 'The Show'
): IQueuedEpisode => ({
  key: episodeKey(`https://feeds.example/${podcastName}`, guid),
  feedUrl: `https://feeds.example/${podcastName}`,
  guid,
  title,
  podcastName,
  artworkUrl: '',
  audioUrl: `https://cdn.example/${guid}.mp3`,
});

const Harness = ({
  initial,
  onPlayNow = jest.fn(),
}: {
  readonly initial: ReadonlyArray<IQueuedEpisode>;
  readonly onPlayNow?: (key: string) => void;
}) => {
  const [queue, setQueue] = useState(initial);

  return (
    <UpNextMenu
      queue={queue}
      onPlayNow={onPlayNow}
      onRemove={(key: string) =>
        setQueue((q: ReadonlyArray<IQueuedEpisode>) => removeFromQueue(q, key))
      }
      onMove={(key: string, offset: -1 | 1) =>
        setQueue((q: ReadonlyArray<IQueuedEpisode>) => moveInQueue(q, key, offset))
      }
      onClear={() => setQueue([])}
    />
  );
};

const open = (): void => {
  const details = document.querySelector('details') as HTMLDetailsElement;
  details.open = true;
  fireEvent(details, new Event('toggle'));
};

const titles = (): string[] =>
  Array.from(document.querySelectorAll('.player-bar__queue-title')).map(
    (node: Element) => node.textContent ?? ''
  );

describe('UpNextMenu', () => {
  it('says how many episodes are queued in the toggle', () => {
    const { rerender } = render(<Harness initial={[entry('a'), entry('b')]} />);
    expect(screen.getByText((_, node) => node?.tagName === 'SUMMARY')).toHaveTextContent(
      'Up next, 2 episodes'
    );

    rerender(<Harness initial={[]} key="empty" />);
    expect(document.querySelector('summary')).toHaveTextContent('Up next, 0 episodes');
    open();
    expect(screen.getByText(/Nothing queued/)).toBeInTheDocument();
  });

  it('names every control for its episode', () => {
    render(<Harness initial={[entry('a'), entry('b')]} />);
    open();

    expect(
      screen.getByRole('button', { name: 'Play Episode a from The Show' })
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Move Episode a up' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Move Episode a down' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Move Episode b down' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Remove Episode b from the queue' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Clear all from up next' })).toBeInTheDocument();
  });

  it('tells apart episodes that share a title, by podcast and then by place', () => {
    const queue = [
      entry('1', 'Trailer', 'Show A'),
      entry('2', 'Trailer', 'Show B'),
      entry('3', 'Bonus', 'Show A'),
      entry('4', 'bonus ', 'Show A'),
      entry('5', 'Unique', 'Show A'),
    ];
    expect(queueDistinguishers(queue)).toEqual([
      'Show A',
      'Show B',
      'Show A, 1 of 2',
      'Show A, 2 of 2',
      '',
    ]);

    render(<Harness initial={queue} />);
    open();
    const names = screen
      .getAllByRole('button')
      .map((button: HTMLElement) => button.querySelector('.visually-hidden')?.textContent ?? '');
    expect(new Set(names).size).toBe(names.length);
    expect(screen.getByRole('button', { name: 'Move Trailer (Show B) up' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Play Trailer from Show B' })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Play bonus from Show A (Show A, 2 of 2)' })
    ).toBeInTheDocument();
  });

  it('uses queue positions when podcast names differ only in case or spacing', () => {
    const queue = [
      { ...entry('a', 'Trailer', 'first'), podcastName: 'The Show' },
      { ...entry('b', 'Trailer', 'second'), podcastName: 'the  show' },
    ];
    render(<Harness initial={queue} />);
    open();

    expect(
      screen.getByRole('button', { name: 'Play Trailer from The Show (The Show, 1 of 2)' })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Remove Trailer (the show, 2 of 2) from the queue' })
    ).toBeInTheDocument();
  });

  it('adds queue positions for canonically equivalent episode and podcast names', () => {
    const title = 'Caf\u00e9';
    const podcast = 'R\u00e9sum\u00e9';
    const otherTitle = title.normalize('NFD');
    const otherPodcast = podcast.normalize('NFD');
    render(
      <Harness initial={[entry('a', title, podcast), entry('b', otherTitle, otherPodcast)]} />
    );
    open();

    expect(titles()).toEqual([title, otherTitle]);
    expect(
      screen.getByRole('button', { name: `Remove ${title} (${podcast}, 1 of 2) from the queue` })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', {
        name: `Remove ${otherTitle} (${otherPodcast}, 2 of 2) from the queue`,
      })
    ).toBeInTheDocument();
  });

  it('plays an episode now and closes back to the toggle', () => {
    const onPlayNow = jest.fn();
    render(<Harness initial={[entry('a'), entry('b')]} onPlayNow={onPlayNow} />);
    open();

    fireEvent.click(screen.getByRole('button', { name: 'Play Episode b from The Show' }));

    expect(onPlayNow).toHaveBeenCalledWith(entry('b').key);
    expect((document.querySelector('details') as HTMLDetailsElement).open).toBe(false);
    expect(document.activeElement).toBe(document.querySelector('summary'));
  });

  describe('focus', () => {
    it('stays on the moved episode’s button', () => {
      render(<Harness initial={[entry('a'), entry('b'), entry('c')]} />);
      open();

      const down = screen.getByRole('button', { name: 'Move Episode a down' });
      down.focus();
      fireEvent.click(down);

      expect(titles()).toEqual(['Episode b', 'Episode a', 'Episode c']);
      expect(document.activeElement).toBe(
        screen.getByRole('button', { name: 'Move Episode a down' })
      );
    });

    it('moves to the other arrow once the episode reaches an end', () => {
      render(<Harness initial={[entry('a'), entry('b'), entry('c')]} />);
      open();

      fireEvent.click(screen.getByRole('button', { name: 'Move Episode b up' }));
      expect(titles()).toEqual(['Episode b', 'Episode a', 'Episode c']);
      expect(document.activeElement).toBe(
        screen.getByRole('button', { name: 'Move Episode b down' })
      );

      fireEvent.click(screen.getByRole('button', { name: 'Move Episode a down' }));
      expect(titles()).toEqual(['Episode b', 'Episode c', 'Episode a']);
      expect(document.activeElement).toBe(
        screen.getByRole('button', { name: 'Move Episode a up' })
      );
    });

    it('goes to the next episode’s ✕ after a removal, or the one before at the end', () => {
      render(<Harness initial={[entry('a'), entry('b'), entry('c')]} />);
      open();

      fireEvent.click(screen.getByRole('button', { name: 'Remove Episode b from the queue' }));
      expect(titles()).toEqual(['Episode a', 'Episode c']);
      expect(document.activeElement).toBe(
        screen.getByRole('button', { name: 'Remove Episode c from the queue' })
      );

      fireEvent.click(screen.getByRole('button', { name: 'Remove Episode c from the queue' }));
      expect(document.activeElement).toBe(
        screen.getByRole('button', { name: 'Remove Episode a from the queue' })
      );
    });

    it('goes to the heading once the queue is empty', () => {
      render(<Harness initial={[entry('a'), entry('b')]} />);
      open();
      const panel = document.querySelector('.player-bar__queue-panel') as HTMLElement;

      fireEvent.click(within(panel).getByRole('button', { name: 'Clear all from up next' }));

      expect(titles()).toEqual([]);
      expect(document.activeElement).toHaveTextContent('Up next');
      expect(document.activeElement).toHaveAttribute('id', 'player-bar-queue-heading');
    });

    it('goes to the heading after removing the last episode', () => {
      render(<Harness initial={[entry('a')]} />);
      open();

      fireEvent.click(screen.getByRole('button', { name: 'Remove Episode a from the queue' }));

      expect(document.activeElement).toHaveAttribute('id', 'player-bar-queue-heading');
    });

    it('closes on Escape, back to the toggle', () => {
      render(<Harness initial={[entry('a')]} />);
      open();
      const remove = screen.getByRole('button', { name: 'Remove Episode a from the queue' });
      remove.focus();

      fireEvent.keyDown(remove, { key: 'Escape' });

      expect((document.querySelector('details') as HTMLDetailsElement).open).toBe(false);
      expect(document.activeElement).toBe(document.querySelector('summary'));
    });
  });
});
