import { render, waitFor } from '@testing-library/preact';
import { h } from 'preact';

import { useApiInliner } from '../hooks';

interface IProbeProps {
  readonly variableName: string;
  readonly jsonPath: string;
}

const Probe = ({ variableName, jsonPath }: IProbeProps) => {
  const { data, isLoading, error } = useApiInliner<{ value: string }>(variableName, jsonPath);
  return h('div', null, [
    h('span', { 'data-testid': 'data' }, data ? data.value : 'none'),
    h('span', { 'data-testid': 'loading' }, String(isLoading)),
    h('span', { 'data-testid': 'error' }, error ? error.message : 'none'),
  ]);
};

describe('useApiInliner behavior', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    delete (window as unknown as Record<string, unknown>).VAR_A;
    delete (window as unknown as Record<string, unknown>).VAR_B;
    global.fetch = jest.fn();
  });

  afterEach(() => {
    delete (window as unknown as Record<string, unknown>).VAR_A;
    delete (window as unknown as Record<string, unknown>).VAR_B;
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('updates data when variableName switches to another inlined window variable', async () => {
    (window as unknown as Record<string, unknown>).VAR_A = { value: 'alpha' };
    (window as unknown as Record<string, unknown>).VAR_B = { value: 'beta' };

    const { getByTestId, rerender } = render(
      h(Probe, { variableName: 'VAR_A', jsonPath: 'a.json' })
    );
    expect(getByTestId('data').textContent).toBe('alpha');
    expect(getByTestId('loading').textContent).toBe('false');

    rerender(h(Probe, { variableName: 'VAR_B', jsonPath: 'b.json' }));

    await waitFor(() => {
      expect(getByTestId('data').textContent).toBe('beta');
    });
    expect(getByTestId('loading').textContent).toBe('false');
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('normalizes a leading slash in jsonPath so fetch never issues a protocol-relative URL', async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({ value: 'loaded' }),
    });

    const { getByTestId } = render(
      h(Probe, { variableName: 'VAR_A', jsonPath: '/top-podcasts.json' })
    );

    await waitFor(() => {
      expect(getByTestId('data').textContent).toBe('loaded');
    });
    expect(global.fetch).toHaveBeenCalledWith(
      '/top-podcasts.json',
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    );
  });

  it('clears prior error and enters loading state when jsonPath changes to a new request', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);

    (global.fetch as jest.Mock)
      .mockRejectedValueOnce(new Error('first failed'))
      .mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ value: 'recovered' }),
      });

    const { getByTestId, rerender } = render(
      h(Probe, { variableName: 'VAR_A', jsonPath: 'bad.json' })
    );

    await waitFor(() => {
      expect(getByTestId('error').textContent).toBe('first failed');
    });

    rerender(h(Probe, { variableName: 'VAR_B', jsonPath: 'good.json' }));

    await waitFor(() => {
      expect(getByTestId('data').textContent).toBe('recovered');
      expect(getByTestId('error').textContent).toBe('none');
      expect(getByTestId('loading').textContent).toBe('false');
    });
  });

  it('handles non-Error rejection values without throwing TypeError', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    (global.fetch as jest.Mock).mockRejectedValueOnce(null);

    const { getByTestId } = render(h(Probe, { variableName: 'VAR_A', jsonPath: 'null-err.json' }));

    await waitFor(() => {
      expect(getByTestId('loading').textContent).toBe('false');
      expect(getByTestId('error').textContent).toBe('null');
    });
  });

  it('clears stale data when switching from an inlined variable to a failing fallback fetch', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    (window as unknown as Record<string, unknown>).VAR_A = { value: 'alpha' };

    let rejectFetch!: (reason: Error) => void;
    (global.fetch as jest.Mock).mockReturnValueOnce(
      new Promise((_resolve, reject) => {
        rejectFetch = reject;
      })
    );

    const { getByTestId, rerender } = render(
      h(Probe, { variableName: 'VAR_A', jsonPath: 'a.json' })
    );
    expect(getByTestId('data').textContent).toBe('alpha');

    rerender(h(Probe, { variableName: 'VAR_B', jsonPath: 'b.json' }));

    await waitFor(() => {
      expect(getByTestId('loading').textContent).toBe('true');
      expect(getByTestId('data').textContent).toBe('none');
    });

    rejectFetch(new Error('b failed'));

    await waitFor(() => {
      expect(getByTestId('loading').textContent).toBe('false');
      expect(getByTestId('error').textContent).toBe('b failed');
      expect(getByTestId('data').textContent).toBe('none');
    });
  });

  it('clears stale fetched data when jsonPath changes to another failing request', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    (global.fetch as jest.Mock)
      .mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ value: 'from-a' }),
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 404,
      });

    const { getByTestId, rerender } = render(
      h(Probe, { variableName: 'VAR_A', jsonPath: 'a.json' })
    );

    await waitFor(() => {
      expect(getByTestId('data').textContent).toBe('from-a');
    });

    rerender(h(Probe, { variableName: 'VAR_B', jsonPath: 'missing.json' }));

    await waitFor(() => {
      expect(getByTestId('loading').textContent).toBe('false');
      expect(getByTestId('error').textContent).toBe('HTTP error! Status: 404');
      expect(getByTestId('data').textContent).toBe('none');
    });
  });
});
