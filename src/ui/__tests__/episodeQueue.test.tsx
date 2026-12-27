/**
 * Queueing from an episode row, and the player bar with episodes queued but
 * nothing loaded.
 */
import { fireEvent, render, screen } from '@testing-library/preact';
import { createRef } from 'preact';

import { PlayerBar } from '../PlayerBar';
import { IFeedItem, Result } from '../Result';
import { episodeKey } from '../resumePositions';
import { IQueuedEpisode } from '../upNext';

const item = (guid: string, title = `Episode ${guid}`, link = `https://cdn.example/${guid}.mp3`) =>
  ({
    guid,
    title,
    description: '',
    pubDate: '2026-12-01T12:00:00Z',
    enclosure: { link, duration: 1800 },
  }) satisfies IFeedItem;

const renderRow = (props: Partial<Parameters<typeof Result>[0]> = {}) => {
  const onQueue = jest.fn();
  const utils = render(
    <ol>
      <Result result={item('a')} onClick={jest.fn()} onQueue={onQueue} {...props} />
    </ol>
  );
  return { ...utils, onQueue };
};

describe('episode row queue menu', () => {
  it('opens a row of actions named for the episode', () => {
    renderRow({ distinguisher: 'Dec 1' });
    const toggle = screen.getByRole('button', { name: 'Queue options for Episode a (Dec 1)' });

    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('button', { name: /^Play next/ })).toBeNull();

    fireEvent.click(toggle);

    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const actions = document.getElementById(toggle.getAttribute('aria-controls') ?? '');
    expect(actions).toContainElement(
      screen.getByRole('button', { name: 'Play next: Episode a (Dec 1)' })
    );
    expect(screen.getByRole('button', { name: 'Add to queue: Episode a (Dec 1)' })).toBeVisible();
  });

  it('queues, closes and puts focus back on the toggle', () => {
    const { onQueue } = renderRow();
    const toggle = screen.getByRole('button', { name: 'Queue options for Episode a' });

    fireEvent.click(toggle);
    fireEvent.click(screen.getByRole('button', { name: 'Play next: Episode a' }));
    expect(onQueue).toHaveBeenLastCalledWith(item('a'), 'next');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(document.activeElement).toBe(toggle);

    fireEvent.click(toggle);
    fireEvent.click(screen.getByRole('button', { name: 'Add to queue: Episode a' }));
    expect(onQueue).toHaveBeenLastCalledWith(item('a'), 'last');
  });

  it('offers removal for a queued episode, and says it is queued', () => {
    const { onQueue } = renderRow({ isQueued: true });
    expect(screen.getByRole('button', { name: /^Play Episode a/ })).toHaveAccessibleDescription(
      /In queue/
    );

    fireEvent.click(screen.getByRole('button', { name: 'Queue options for Episode a' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove from queue: Episode a' }));

    expect(onQueue).toHaveBeenCalledWith(item('a'), 'remove');
  });

  it('closes on Escape, back to the toggle', () => {
    const { onQueue } = renderRow();
    const toggle = screen.getByRole('button', { name: 'Queue options for Episode a' });
    fireEvent.click(toggle);
    const playNext = screen.getByRole('button', { name: 'Play next: Episode a' });
    playNext.focus();

    fireEvent.keyDown(playNext, { key: 'Escape' });

    expect(screen.queryByRole('button', { name: 'Play next: Episode a' })).toBeNull();
    expect(document.activeElement).toBe(toggle);
    expect(onQueue).not.toHaveBeenCalled();
  });

  it('closes on Escape from the queue button too', () => {
    renderRow();
    const toggle = screen.getByRole('button', { name: 'Queue options for Episode a' });
    fireEvent.click(toggle);

    fireEvent.keyDown(toggle, { key: 'Escape' });

    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('button', { name: 'Play next: Episode a' })).toBeNull();
  });

  it('has no queue menu on the episode playing or one without audio', () => {
    renderRow({ isCurrent: true });
    expect(screen.queryByRole('button', { name: /Queue options/ })).toBeNull();

    render(
      <ol>
        <Result result={item('b', 'No audio', '')} onClick={jest.fn()} onQueue={jest.fn()} />
      </ol>
    );
    expect(screen.queryByRole('button', { name: /Queue options for No audio/ })).toBeNull();
  });

  it('resets an open queue menu when the episode becomes current and returns later', () => {
    const onClick = jest.fn();
    const onQueue = jest.fn();
    const { rerender } = render(
      <ol>
        <Result result={item('a')} onClick={onClick} onQueue={onQueue} />
      </ol>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Queue options for Episode a' }));
    expect(screen.getByRole('button', { name: 'Play next: Episode a' })).toBeVisible();

    rerender(
      <ol>
        <Result result={item('a')} onClick={onClick} onQueue={onQueue} isCurrent />
      </ol>
    );
    expect(screen.queryByRole('button', { name: /Queue options/ })).toBeNull();

    rerender(
      <ol>
        <Result result={item('a')} onClick={onClick} onQueue={onQueue} isCurrent={false} />
      </ol>
    );

    const toggle = screen.getByRole('button', { name: 'Queue options for Episode a' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('button', { name: 'Play next: Episode a' })).toBeNull();
  });
});

describe('PlayerBar with episodes queued', () => {
  const queued: IQueuedEpisode = {
    key: episodeKey('https://feeds.example/show', 'a'),
    feedUrl: 'https://feeds.example/show',
    guid: 'a',
    title: 'Episode a',
    podcastName: 'The Show',
    artworkUrl: '',
    audioUrl: 'https://cdn.example/a.mp3',
  };

  const upNext = (queue: ReadonlyArray<IQueuedEpisode>) => ({
    queue,
    onPlayNow: jest.fn(),
    onRemove: jest.fn(),
    onMove: jest.fn(),
    onClear: jest.fn(),
    onPlayFirst: jest.fn(),
  });

  it('shows the first queued episode and a play button when nothing is loaded', () => {
    const props = upNext([queued]);
    const { container } = render(
      <PlayerBar audioRef={createRef()} speed={1} onCycleSpeed={jest.fn()} upNext={props} />
    );
    const bar = container.querySelector('.player-bar') as HTMLElement;

    expect(bar).not.toHaveAttribute('hidden');
    expect(bar).toHaveClass('player-bar--idle');
    expect(bar).toHaveTextContent('Up next: Episode a');

    fireEvent.click(screen.getByRole('button', { name: 'Play up next: Episode a' }));
    expect(props.onPlayFirst).toHaveBeenCalled();
  });

  it('stays hidden with nothing loaded or queued', () => {
    const { container } = render(
      <PlayerBar audioRef={createRef()} speed={1} onCycleSpeed={jest.fn()} upNext={upNext([])} />
    );
    expect(container.querySelector('.player-bar')).toHaveAttribute('hidden');
  });

  it('keeps the transport and the queue toggle while an episode plays', () => {
    const { container } = render(
      <PlayerBar
        audioRef={createRef()}
        speed={1}
        onCycleSpeed={jest.fn()}
        nowPlaying={queued}
        upNext={upNext([{ ...queued, key: 'other', guid: 'b', title: 'Episode b' }])}
      />
    );
    const bar = container.querySelector('.player-bar') as HTMLElement;

    expect(bar).not.toHaveClass('player-bar--idle');
    expect(container.querySelector('.player-bar__start')).toBeNull();
    expect(container.querySelector('summary.player-bar__sleep-toggle')).toBeInTheDocument();
    expect(screen.getByText('Up next,', { exact: false })).toBeInTheDocument();
  });
});
