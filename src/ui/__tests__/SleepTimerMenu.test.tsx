import { act, fireEvent, render, screen } from '@testing-library/preact';
import { createRef } from 'preact';

import { IPlayerBarProps, PlayerBar } from '../PlayerBar';
import { SleepTimerChoice } from '../sleepTimer';

const NOW_PLAYING = {
  guid: 'episode-1',
  feedUrl: 'https://feeds.example/history',
  title: 'The Great Fire of London',
  podcastName: 'The Rest Is History',
  artworkUrl: '',
};

const renderBar = (props: Partial<IPlayerBarProps> = {}) => {
  const onChooseSleep = jest.fn<void, [SleepTimerChoice]>();
  const view = render(
    <PlayerBar
      audioRef={createRef<HTMLAudioElement>()}
      nowPlaying={NOW_PLAYING}
      speed={1}
      onCycleSpeed={() => undefined}
      onChooseSleep={onChooseSleep}
      {...props}
    />
  );
  const details = view.container.querySelector<HTMLDetailsElement>('.player-bar__sleep');
  const toggle = view.container.querySelector<HTMLElement>('.player-bar__sleep-toggle');

  if (!details || !toggle) {
    throw new Error('No sleep timer control');
  }

  return { ...view, details, toggle, onChooseSleep };
};

/** The name a screen reader gives the toggle: its text, hidden parts included, without the icon */
const nameOf = (element: Element): string => (element.textContent ?? '').replace(/\s+/g, ' ');

describe('sleep timer control', () => {
  it('names the toggle for the timer and its state', () => {
    const { toggle, rerender } = renderBar();
    expect(nameOf(toggle)).toBe('Sleep timer, off');
    expect(toggle).not.toHaveClass('player-bar__sleep-toggle--on');

    const props = {
      audioRef: createRef<HTMLAudioElement>(),
      nowPlaying: NOW_PLAYING,
      speed: 1,
      onCycleSpeed: () => undefined,
    };

    rerender(<PlayerBar {...props} sleepChoice={30} sleepMinutesLeft={30} />);
    expect(nameOf(toggle)).toBe('Sleep timer, 30 min left');
    expect(toggle).toHaveClass('player-bar__sleep-toggle--on');

    rerender(<PlayerBar {...props} sleepChoice={30} sleepMinutesLeft={1} />);
    expect(nameOf(toggle)).toBe('Sleep timer, 1 min left');

    rerender(<PlayerBar {...props} sleepChoice="episode" />);
    expect(nameOf(toggle)).toBe('Sleep timer, End of episode');
    // A phone shows only "End"; the rest is hidden from sight, not from the name
    expect(toggle.querySelector('.player-bar__sleep-wide')).toHaveTextContent('of episode');
  });

  it('lists every choice as a toggle button, with the one in effect pressed', () => {
    renderBar({ sleepChoice: 45, sleepMinutesLeft: 40 });

    const group = screen.getByRole('group', { name: 'Sleep timer', hidden: true });
    const buttons = [...group.querySelectorAll('button')];

    expect(buttons.map(nameOf)).toEqual([
      'Sleep timer Off',
      '15 minutes',
      '30 minutes',
      '45 minutes',
      '60 minutes',
      'End of episode',
    ]);
    expect(buttons.map(button => button.getAttribute('aria-pressed'))).toEqual([
      'false',
      'false',
      'false',
      'true',
      'false',
      'false',
    ]);
  });

  it('chooses, closes the panel and puts focus back on the toggle', async () => {
    const { details, toggle, onChooseSleep } = renderBar();
    details.open = true;

    const option = screen.getByRole('button', { name: '30 minutes' });
    option.focus();
    await act(() => option.click());

    expect(onChooseSleep).toHaveBeenCalledWith(30);
    expect(details.open).toBe(false);
    expect(document.activeElement).toBe(toggle);

    details.open = true;
    await act(() => screen.getByRole('button', { name: 'Sleep timer Off' }).click());
    expect(onChooseSleep).toHaveBeenLastCalledWith('off');

    details.open = true;
    await act(() => screen.getByRole('button', { name: 'End of episode' }).click());
    expect(onChooseSleep).toHaveBeenLastCalledWith('episode');
  });

  it('closes with Escape, back to the toggle, choosing nothing', async () => {
    const { details, toggle, onChooseSleep } = renderBar();
    // Straight away, before any toggle event has been handled
    details.open = true;
    const option = screen.getByRole('button', { name: '15 minutes' });
    option.focus();

    await act(() => {
      fireEvent.keyDown(option, { key: 'Escape' });
    });

    expect(details.open).toBe(false);
    expect(document.activeElement).toBe(toggle);
    expect(onChooseSleep).not.toHaveBeenCalled();
  });

  it('closes when pressed outside', async () => {
    const { details } = renderBar();

    await act(() => {
      details.open = true;
      details.dispatchEvent(new Event('toggle'));
    });
    await act(() => {
      fireEvent.pointerDown(screen.getByRole('button', { name: '60 minutes' }));
    });
    expect(details.open).toBe(true);

    await act(() => {
      fireEvent.pointerDown(document.body);
    });
    expect(details.open).toBe(false);
  });

  it('shares an exclusive name with the shortcuts disclosure', () => {
    const { container, details } = renderBar();

    expect(details).toHaveAttribute('name', 'player-bar-panel');
    expect(container.querySelector('.player-bar__keys')).toHaveAttribute(
      'name',
      'player-bar-panel'
    );
  });

  it('says what the timer did in its own status region', () => {
    const { container } = renderBar({ sleepAnnouncement: 'Sleep timer ended' });

    const regions = [...container.querySelectorAll('[role="status"]')];
    expect(regions.map(region => region.textContent)).toEqual(['', 'Sleep timer ended']);
  });
});
