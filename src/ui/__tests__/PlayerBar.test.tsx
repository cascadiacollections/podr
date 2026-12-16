import { render, screen } from '@testing-library/preact';
import { createRef } from 'preact';

import { PlayerBar } from '../PlayerBar';

describe('PlayerBar', () => {
  it('stays hidden until an episode is loaded', () => {
    const audioRef = createRef<HTMLAudioElement>();
    const { container } = render(<PlayerBar audioRef={audioRef} />);

    const bar = container.querySelector('.player-bar');

    expect(bar).toHaveAttribute('hidden');
    expect(bar).toHaveAttribute('aria-hidden', 'true');
  });

  it('keeps the audio element mounted so playback survives re-renders', () => {
    const audioRef = createRef<HTMLAudioElement>();
    const { container, rerender } = render(<PlayerBar audioRef={audioRef} />);

    const audio = container.querySelector('audio');
    expect(audio).toBeInTheDocument();
    expect(audio).not.toHaveAttribute('autoplay');
    expect(audio).toHaveAttribute('preload', 'none');

    rerender(
      <PlayerBar
        audioRef={audioRef}
        nowPlaying={{
          guid: 'episode-1',
          feedUrl: 'https://feeds.example/history',
          title: 'The Great Fire of London',
          podcastName: 'The Rest Is History',
          artworkUrl: 'https://example.com/artwork.jpg',
        }}
      />
    );

    // The same node, not a replacement: a remount would stop playback
    expect(container.querySelector('audio')).toBe(audio);
  });

  it('shows what is playing once an episode is loaded', () => {
    const audioRef = createRef<HTMLAudioElement>();
    const { container } = render(
      <PlayerBar
        audioRef={audioRef}
        nowPlaying={{
          guid: 'episode-1',
          feedUrl: 'https://feeds.example/history',
          title: 'The Great Fire of London',
          podcastName: 'The Rest Is History',
          artworkUrl: 'https://example.com/artwork.jpg',
        }}
      />
    );

    expect(container.querySelector('.player-bar')).not.toHaveAttribute('hidden');
    expect(screen.getByText('The Great Fire of London')).toBeInTheDocument();
    expect(screen.getByText('The Rest Is History')).toBeInTheDocument();
    expect(container.querySelector('.player-bar__text')).toHaveAttribute('aria-live', 'polite');
  });

  it('does not assign a non-web artwork URL to the image', () => {
    const audioRef = createRef<HTMLAudioElement>();
    const nowPlaying = {
      guid: 'episode-1',
      feedUrl: 'https://feeds.example/history',
      title: 'The Great Fire of London',
      podcastName: 'The Rest Is History',
      artworkUrl: '',
    };
    const { container, rerender } = render(
      <PlayerBar audioRef={audioRef} nowPlaying={nowPlaying} />
    );

    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('.artwork-fallback')).toBeInTheDocument();

    rerender(
      <PlayerBar
        audioRef={audioRef}
        nowPlaying={{ ...nowPlaying, artworkUrl: 'javascript:alert(1)' }}
      />
    );
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('.artwork-fallback')).toBeInTheDocument();

    rerender(
      <PlayerBar
        audioRef={audioRef}
        nowPlaying={{ ...nowPlaying, artworkUrl: 'http://cdn.example.com/art.jpg' }}
      />
    );
    expect(container.querySelector('.player-bar__artwork')).toHaveAttribute(
      'src',
      'https://cdn.example.com/art.jpg'
    );
  });
  it('lists the keyboard shortcuts in a disclosure', () => {
    const audioRef = createRef<HTMLAudioElement>();
    const { container } = render(
      <PlayerBar
        audioRef={audioRef}
        nowPlaying={{
          guid: 'episode-1',
          feedUrl: 'https://feeds.example/history',
          title: 'The Great Fire of London',
          podcastName: 'The Rest Is History',
          artworkUrl: '',
        }}
      />
    );

    const summary = container.querySelector('.player-bar__keys summary');
    expect(summary).toHaveTextContent('Shortcuts for the keyboard');

    const items = [...container.querySelectorAll('.player-bar__keys li')].map(
      item => item.textContent
    );
    expect(items).toEqual([
      'Space Play or pause',
      '←Left arrow Back 15 seconds',
      '→Right arrow Forward 30 seconds',
    ]);
  });
});
