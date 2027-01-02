import { fireEvent, render, within } from '@testing-library/preact';

import { List } from '../List';
import { episodeDistinguishers, formatPubDate, IFeedItem } from '../Result';

const episode = (
  guid: string,
  title: string,
  pubDate = '',
  link = `https://example.com/${guid}.mp3`
): IFeedItem => ({
  guid,
  title,
  description: `Notes for ${guid}`,
  pubDate,
  enclosure: { link, duration: 1800 },
});

/** The buttons' accessible names, in order, as Testing Library computes them for role queries */
const buttonNames = (container: HTMLElement): string[] => {
  const names: string[] = [];
  within(container).getAllByRole('button', {
    name: (name: string) => {
      names.push(name);
      return true;
    },
  });
  return names;
};

describe('episode button names', () => {
  // Feeds reuse titles, leave them blank, and differ only in case or spacing
  const episodes: IFeedItem[] = [
    episode('a', 'Bonus', '2024-12-05T12:00:00Z'),
    episode('b', 'Weekly roundup', '2024-11-01T12:00:00Z'),
    episode('c', 'bonus', '2024-11-20T12:00:00Z'),
    episode('d', 'Weekly  Roundup', '2024-11-01T12:00:00Z'),
    episode('e', '', '2024-10-01T12:00:00Z'),
    episode('f', '   ', ''),
    episode('g', 'The one-off', '2024-09-01T12:00:00Z'),
    episode('h', 'Trailer', '', ''),
    episode('i', 'Trailer', '', ''),
  ];

  test('names every episode button by what it does and to which episode, each one differently', () => {
    const { getByRole } = render(<List results={episodes} onClick={jest.fn()} />);
    const list = getByRole('list', { name: 'Episodes' });
    const names = buttonNames(list);

    expect(names).toHaveLength(episodes.length);
    expect(new Set(names).size).toBe(names.length);
    for (const name of names) {
      expect(name).toMatch(/^Play \S/);
    }

    const date = (iso: string): string => formatPubDate(iso);
    // A title of its own needs nothing more
    expect(within(list).getByRole('button', { name: 'Play The one-off' })).toBeEnabled();
    // The same title (case aside) is told apart by date
    within(list).getByRole('button', { name: `Play Bonus (${date('2024-12-05T12:00:00Z')})` });
    within(list).getByRole('button', { name: `Play bonus (${date('2024-11-20T12:00:00Z')})` });
    // and by place when the date is the same too
    within(list).getByRole('button', {
      name: `Play Weekly roundup (${date('2024-11-01T12:00:00Z')}, 1 of 2)`,
    });
    within(list).getByRole('button', {
      name: `Play Weekly Roundup (${date('2024-11-01T12:00:00Z')}, 2 of 2)`,
    });
    // or when there is no date at all
    within(list).getByRole('button', { name: 'Play Untitled episode (2 of 2)' });
    within(list).getByRole('button', { name: 'Play Trailer (1 of 2, no audio available)' });
    expect(
      within(list).getByRole('button', { name: 'Play Trailer (2 of 2, no audio available)' })
    ).toBeDisabled();
  });

  test('shows a blank title as "Untitled episode", so the button has visible text', () => {
    const { getByRole } = render(
      <List results={[episode('e', '', '2024-10-01T12:00:00Z')]} onClick={jest.fn()} />
    );
    const button = getByRole('button', { name: 'Play Untitled episode' });

    expect(button).toHaveTextContent('Untitled episode');
  });

  test('names the episode in the player for what choosing it again does', () => {
    const onClick = jest.fn();
    const { getByRole } = render(<List results={episodes} onClick={onClick} currentGuid="g" />);
    const button = getByRole('button', { name: 'Pause or resume The one-off (now playing)' });

    expect(button).toHaveAttribute('aria-current', 'true');
    // Only the loaded episode changes its verb
    expect(
      getByRole('button', { name: `Play Bonus (${formatPubDate('2024-12-05T12:00:00Z')})` })
    ).not.toHaveAttribute('aria-current');

    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledWith(episodes[6]);
  });

  test('keeps a name when more rows are shown', () => {
    // The 31st row repeats the first title, but starts out hidden
    const many = Array.from({ length: 30 }, (_, i) => episode(`n${i}`, `Episode ${i}`));
    many.push(episode('late', 'Episode 0', '2020-01-01T12:00:00Z'));
    const { getByRole } = render(<List results={many} onClick={jest.fn()} />);

    const first = getByRole('button', { name: 'Play Episode 0 (1 of 2)' });
    fireEvent.click(getByRole('button', { name: /show 1 more/i }));

    expect(first).toBeInTheDocument();
    expect(getByRole('button', { name: 'Play Episode 0 (1 of 2)' })).toBe(first);
    getByRole('button', { name: `Play Episode 0 (${formatPubDate('2020-01-01T12:00:00Z')})` });
  });

  test('moves focus to the newly shown episodes, including on the last page', () => {
    const many = Array.from({ length: 61 }, (_, i) => episode(`n${i}`, `Episode ${i + 1}`));
    const { getByRole, queryByRole } = render(<List results={many} onClick={jest.fn()} />);

    const showPage = getByRole('button', { name: /show 30 more/i });
    showPage.focus();
    fireEvent.click(showPage);
    expect(getByRole('button', { name: 'Play Episode 31' })).toHaveFocus();

    const showLast = getByRole('button', { name: /show 1 more/i });
    showLast.focus();
    fireEvent.click(showLast);
    expect(queryByRole('button', { name: /show 1 more/i })).not.toBeInTheDocument();
    expect(getByRole('button', { name: 'Play Episode 61' })).toHaveFocus();
  });

  test('focuses the newly shown row when its play button is disabled', () => {
    const many = Array.from({ length: 30 }, (_, i) => episode(`n${i}`, `Episode ${i + 1}`));
    many.push(episode('unavailable', 'Unavailable episode', '', ''));
    const { getByRole, getAllByRole } = render(<List results={many} onClick={jest.fn()} />);

    const showLast = getByRole('button', { name: /show 1 more/i });
    showLast.focus();
    fireEvent.click(showLast);

    expect(getAllByRole('listitem')[30]).toHaveFocus();
  });
});

describe('episodeDistinguishers', () => {
  const now = new Date('2026-10-17T12:00:00Z');

  test('says nothing for titles of their own', () => {
    expect(
      episodeDistinguishers([episode('a', 'One'), episode('b', 'Two'), episode('c', 'Three')], now)
    ).toEqual(['', '', '']);
  });

  test('uses the date when it settles it, and the place when it does not', () => {
    const dec = '2026-12-05T12:00:00Z';
    const nov = '2026-11-05T12:00:00Z';
    expect(
      episodeDistinguishers(
        [
          episode('a', 'Bonus', dec),
          episode('b', 'Bonus', dec),
          episode('c', 'Bonus', nov),
          episode('d', 'Other', dec),
        ],
        now
      )
    ).toEqual([
      `${formatPubDate(dec, now)}, 1 of 3`,
      `${formatPubDate(dec, now)}, 2 of 3`,
      formatPubDate(nov, now),
      '',
    ]);
  });

  test('handles an empty list', () => {
    expect(episodeDistinguishers([], now)).toEqual([]);
  });

  test('treats canonically equivalent titles as the same title', () => {
    // "Café" typed precomposed (NFC) and with a combining accent (NFD) sounds the same
    const dec = '2026-12-05T12:00:00Z';
    const nov = '2026-11-05T12:00:00Z';
    expect(
      episodeDistinguishers(
        [episode('a', 'Caf\u00e9 Talk', dec), episode('b', 'Cafe\u0301 Talk', nov)],
        now
      )
    ).toEqual([formatPubDate(dec, now), formatPubDate(nov, now)]);
  });
});
