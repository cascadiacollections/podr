import { fireEvent, render } from '@testing-library/preact';

import { formatClock, formatDuration, formatPubDate, Result, IFeedItem } from '../Result';

describe('Result component', () => {
  const mockFeedItem: IFeedItem = {
    guid: 'test-guid-123',
    title: 'Test Episode Title',
    description: 'This is a test episode description',
    pubDate: '2023-05-15T12:00:00Z',
    enclosure: {
      duration: 3600, // 1 hour
      link: 'https://example.com/episode.mp3',
    },
  };

  test('renders correctly', () => {
    const onClick = jest.fn();
    // Rendered inside a list, since it is a list item
    const { container } = render(
      <ol>
        <Result result={mockFeedItem} onClick={onClick} />
      </ol>
    );
    expect(container).toMatchSnapshot();
  });

  test('renders with empty duration and date', () => {
    const onClick = jest.fn();
    const emptyFeedItem = {
      ...mockFeedItem,
      pubDate: '',
      enclosure: {
        ...mockFeedItem.enclosure,
        duration: 0,
      },
    };

    const { container } = render(
      <ol>
        <Result result={emptyFeedItem} onClick={onClick} />
      </ol>
    );
    expect(container).toMatchSnapshot();
  });

  test('renders a malicious title as text', () => {
    const { container } = render(
      <ol>
        <Result
          result={{ ...mockFeedItem, title: '<img src=x onerror=alert(1)>' }}
          onClick={jest.fn()}
        />
      </ol>
    );

    expect(container.querySelector('img')).toBeNull();
    expect(container.textContent).toContain('<img src=x onerror=alert(1)>');
  });

  test('names the button for playing the episode, by its visible title, and describes it with the date and length', () => {
    const { getByRole } = render(
      <ol>
        <Result result={mockFeedItem} onClick={jest.fn()} />
      </ol>
    );

    // No aria-label: the name is the button's own text, the visible title
    // after a hidden verb for the ▶, so it cannot drift from it (WCAG 2.5.3)
    const button = getByRole('button', { name: 'Play Test Episode Title' });
    expect(button).not.toHaveAttribute('aria-label');
    expect(button).toHaveTextContent(/Test Episode Title$/);

    const describedBy = button.getAttribute('aria-describedby');
    expect(describedBy).toBeTruthy();
    const meta = document.getElementById(describedBy as string);
    expect(meta).not.toBeNull();
    expect(button).not.toContainElement(meta);
    expect(button).toHaveAccessibleDescription(/1 hr/);
  });

  test('keeps the summary as plain text outside the button', () => {
    const { getByRole, getByText } = render(
      <ol>
        <Result result={mockFeedItem} onClick={jest.fn()} />
      </ol>
    );

    const summary = getByText('This is a test episode description');
    expect(summary.tagName).toBe('P');
    expect(getByRole('button')).not.toContainElement(summary);
    expect(getByRole('listitem')).toContainElement(summary);
  });

  test('has one tab stop per row, a native button that Enter and Space activate', () => {
    const { getByRole } = render(
      <ol>
        <Result result={mockFeedItem} onClick={jest.fn()} />
      </ol>
    );

    const row = getByRole('listitem');
    const focusable = row.querySelectorAll('button, a[href], input, select, textarea, [tabindex]');
    expect(focusable).toHaveLength(1);

    const button = getByRole('button');
    expect(button.tagName).toBe('BUTTON');
    expect(button).toHaveAttribute('type', 'button');
    expect(button).toBeEnabled();

    button.focus();
    expect(button).toHaveFocus();
  });

  test('plays the episode when the button is clicked or activated from the keyboard', () => {
    const onClick = jest.fn();
    const { getByRole } = render(
      <ol>
        <Result result={mockFeedItem} onClick={onClick} />
      </ol>
    );

    const button = getByRole('button', { name: 'Play Test Episode Title' });
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onClick).toHaveBeenCalledWith(mockFeedItem);

    // jsdom has no default actions: a browser turns Enter and Space on a
    // button into this same click event (detail 0)
    fireEvent.click(button, { detail: 0 });
    expect(onClick).toHaveBeenCalledTimes(2);
  });

  test('names the loaded episode for pausing or resuming it, as now playing', () => {
    const { getByRole } = render(
      <ol>
        <Result result={mockFeedItem} onClick={jest.fn()} isCurrent />
      </ol>
    );

    const button = getByRole('button', {
      name: 'Pause or resume Test Episode Title (now playing)',
    });
    expect(button).toHaveAttribute('aria-current', 'true');
    expect(getByRole('listitem')).toHaveClass('episode--current');
  });

  test('disables an episode with no audio and says why', () => {
    const { getByRole } = render(
      <ol>
        <Result
          result={{ ...mockFeedItem, enclosure: { link: '', duration: 0 } }}
          onClick={jest.fn()}
        />
      </ol>
    );

    const button = getByRole('button', {
      name: 'Play Test Episode Title (no audio available)',
    });
    expect(button).toBeDisabled();
    expect(getByRole('listitem')).toHaveClass('episode--unavailable');
  });

  test('adds what tells it apart from another episode with the same title', () => {
    const { getByRole } = render(
      <ol>
        <Result result={mockFeedItem} onClick={jest.fn()} distinguisher="May 15, 2023" isCurrent />
      </ol>
    );

    getByRole('button', { name: 'Pause or resume Test Episode Title (May 15, 2023, now playing)' });
  });

  test('re-renders when the distinguisher changes', () => {
    const onClick = jest.fn();
    const { getByRole, rerender } = render(
      <ol>
        <Result result={mockFeedItem} onClick={onClick} />
      </ol>
    );
    rerender(
      <ol>
        <Result result={mockFeedItem} onClick={onClick} distinguisher="2 of 2" />
      </ol>
    );

    getByRole('button', { name: 'Play Test Episode Title (2 of 2)' });
  });

  test('leaves out the description when there is no date or length', () => {
    const { getByRole } = render(
      <ol>
        <Result
          result={{
            ...mockFeedItem,
            pubDate: '',
            enclosure: { ...mockFeedItem.enclosure, duration: 0 },
          }}
          onClick={jest.fn()}
        />
      </ol>
    );

    expect(getByRole('button')).not.toHaveAttribute('aria-describedby');
  });

  test('says where a started episode resumes, as part of its description', () => {
    const { getByRole, rerender } = render(
      <ol>
        <Result result={mockFeedItem} onClick={jest.fn()} resumeAt={754} />
      </ol>
    );

    const button = getByRole('button');
    const meta = document.getElementById(button.getAttribute('aria-describedby') as string);
    expect(meta?.textContent).toMatch(/1 hr · Resume at 12:34$/);
    // The name stays the action and the title
    expect(button).toHaveAccessibleName('Play Test Episode Title');

    // Not on the episode in the player, nor where it would not resume
    rerender(
      <ol>
        <Result result={mockFeedItem} onClick={jest.fn()} resumeAt={754} isCurrent />
      </ol>
    );
    expect(document.querySelector('.episode__resume')).toBeNull();

    rerender(
      <ol>
        <Result result={mockFeedItem} onClick={jest.fn()} resumeAt={3590} />
      </ol>
    );
    expect(document.querySelector('.episode__resume')).toBeNull();

    rerender(
      <ol>
        <Result
          result={{ ...mockFeedItem, enclosure: { ...mockFeedItem.enclosure, link: '' } }}
          onClick={jest.fn()}
          resumeAt={754}
        />
      </ol>
    );
    expect(document.querySelector('.episode__resume')).toBeNull();
  });

  test('describes an episode by its resume point alone when that is all there is', () => {
    const { getByRole } = render(
      <ol>
        <Result
          result={{
            ...mockFeedItem,
            pubDate: '',
            enclosure: { ...mockFeedItem.enclosure, duration: 0 },
          }}
          onClick={jest.fn()}
          resumeAt={4000}
        />
      </ol>
    );

    const button = getByRole('button');
    expect(
      document.getElementById(button.getAttribute('aria-describedby') as string)
    ).toHaveTextContent(/^Resume at 1:06:40$/);
  });
});

describe('formatClock', () => {
  test.each([
    [0, '0:00'],
    [-3, '0:00'],
    [Number.NaN, '0:00'],
    [9.9, '0:09'],
    [754, '12:34'],
    [3600, '1:00:00'],
    [3725, '1:02:05'],
  ])('formats %p seconds as %p', (seconds: number, expected: string) => {
    expect(formatClock(seconds)).toBe(expected);
  });
});

describe('formatDuration', () => {
  test.each([
    [0, ''],
    [-5, ''],
    [Number.NaN, ''],
    [20, '< 1 min'],
    [42 * 60 + 15, '42 min'],
    [3600, '1 hr'],
    [3600 + 5 * 60, '1 hr 5 min'],
    [2 * 3600 + 59 * 60 + 40, '3 hr'],
  ])('formats %p seconds as %p', (seconds: number, expected: string) => {
    expect(formatDuration(seconds)).toBe(expected);
  });
});

describe('formatPubDate', () => {
  const now = new Date('2026-10-17T12:00:00Z');

  test("leaves out the year for this year's episodes", () => {
    expect(formatPubDate('2026-03-04T12:00:00Z', now)).not.toMatch(/2026/);
  });

  test('includes the year for older episodes', () => {
    expect(formatPubDate('2023-03-04T12:00:00Z', now)).toMatch(/2023/);
  });

  test('shows nothing for a missing or invalid date', () => {
    expect(formatPubDate('', now)).toBe('');
    expect(formatPubDate('not a date', now)).toBe('');
  });
});
