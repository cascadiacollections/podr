import { describeSearchStatus } from '../appModel';

const base = { active: true, fetching: false, failed: false, term: 'radiolab', count: undefined };

describe('describeSearchStatus', () => {
  test('says nothing without a search', () => {
    expect(describeSearchStatus({ ...base, active: false, count: 3 })).toBe('');
  });

  test('says nothing before the first answer', () => {
    expect(describeSearchStatus(base)).toBe('');
  });

  test('announces a search in flight, ahead of the previous results it keeps on screen', () => {
    expect(describeSearchStatus({ ...base, fetching: true, count: 4 })).toBe('Searching…');
  });

  test('counts the results', () => {
    expect(describeSearchStatus({ ...base, count: 1 })).toBe('1 podcast found for “radiolab”');
    expect(describeSearchStatus({ ...base, count: 12 })).toBe('12 podcasts found for “radiolab”');
  });

  test('says so when nothing matched, which the page itself does not show', () => {
    expect(describeSearchStatus({ ...base, count: 0 })).toBe('No podcasts found for “radiolab”');
  });

  test('reports a failed search', () => {
    expect(describeSearchStatus({ ...base, failed: true })).toMatch(/^Search failed/);
  });
});
