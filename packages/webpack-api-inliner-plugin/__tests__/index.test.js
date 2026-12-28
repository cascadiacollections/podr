/**
 * The plugin inlines fetched data into index.html as a <script>. The data is
 * third-party text (podcast names and summaries from the iTunes chart), so it
 * must come back out of the page exactly as it went in.
 */

const vm = require('vm');

let beforeEmit;

jest.mock('html-webpack-plugin', () => ({
  getHooks: () => ({
    beforeEmit: {
      tapAsync: (_name, fn) => {
        beforeEmit = fn;
      },
    },
  }),
}));

const { ApiInlinerPlugin } = require('../index');

function createCompiler() {
  const handlers = {};
  const hook = name => ({
    tap: (_plugin, fn) => {
      handlers[name] = fn;
    },
    tapAsync: (_plugin, fn) => {
      handlers[name] = fn;
    },
  });

  return {
    handlers,
    options: { output: { path: '' } },
    hooks: {
      watchRun: hook('watchRun'),
      beforeRun: hook('beforeRun'),
      compilation: hook('compilation'),
      afterEmit: hook('afterEmit'),
    },
  };
}

async function inline(data) {
  const plugin = new ApiInlinerPlugin({
    production: false,
    alwaysFetchFromApi: false,
    saveAsFile: false,
    endpoints: [{ url: 'https://api.test/top', fallbackData: data, variableName: 'TOP' }],
  });
  const compiler = createCompiler();
  jest.spyOn(console, 'log').mockImplementation(() => undefined);

  plugin.apply(compiler);
  await new Promise(resolve => compiler.handlers.beforeRun(undefined, resolve));
  compiler.handlers.compilation({});

  return new Promise(resolve => {
    beforeEmit({ html: '<html><head></head><body></body></html>' }, (_error, result) =>
      resolve(result.html)
    );
  });
}

/** The inline scripts as the HTML parser would split them */
function scripts(html) {
  return [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(match => match[1]);
}

describe('ApiInlinerPlugin inline data', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('keeps </script> and <!-- inside the data from ending the script element', async () => {
    const data = {
      feed: {
        entry: [
          { title: 'Late </script><script>alert(1)</script> Show' },
          { summary: '<!-- <script>' },
        ],
      },
    };
    const html = await inline(data);
    const found = scripts(html);

    expect(found).toHaveLength(1);
    expect(html).not.toContain('<!--');

    const window = {};
    vm.runInNewContext(found[0], { window });
    expect(window.TOP).toEqual(data);
  });

  it('inserts data containing $ replacement patterns verbatim', async () => {
    const data = { title: "Mo$$ey $& $' $` Talk" };
    const html = await inline(data);
    const found = scripts(html);

    expect(found).toHaveLength(1);

    const window = {};
    vm.runInNewContext(found[0], { window });
    expect(window.TOP).toEqual(data);
    expect(html.endsWith('</head><body></body></html>')).toBe(true);
  });
});

describe('ApiInlinerPlugin fetch retries', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  async function runFetch(options = {}) {
    let resolved;
    const plugin = new ApiInlinerPlugin({
      production: true,
      alwaysFetchFromApi: true,
      saveAsFile: false,
      inlineAsVariable: false,
      requestTimeout: 1000,
      retryCount: 2,
      onSuccess: data => {
        resolved = data;
      },
      endpoints: [
        {
          url: 'https://api.test/top',
          fallbackData: { fallback: true },
        },
      ],
      ...options,
    });
    const compiler = createCompiler();
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
    jest.spyOn(console, 'error').mockImplementation(() => undefined);

    plugin.apply(compiler);
    await new Promise(resolve => compiler.handlers.beforeRun(undefined, resolve));
    return resolved;
  }

  it('creates a fresh AbortSignal timeout for each retry attempt', async () => {
    const controllers = [];
    jest.spyOn(AbortSignal, 'timeout').mockImplementation(() => {
      const controller = new AbortController();
      controllers.push(controller);
      return controller.signal;
    });

    const seenSignals = [];
    global.fetch = jest.fn(async (_url, init) => {
      seenSignals.push(init.signal);
      if (seenSignals.length === 1) {
        controllers[0].abort(new DOMException('timed out', 'TimeoutError'));
        throw controllers[0].signal.reason;
      }
      if (init.signal.aborted) {
        throw init.signal.reason;
      }
      return { ok: true, status: 200, json: async () => ({ recovered: true }) };
    });

    const data = await runFetch();

    expect(global.fetch).toHaveBeenCalledTimes(2);
    expect(seenSignals[1]).not.toBe(seenSignals[0]);
    expect(seenSignals[1].aborted).toBe(false);
    expect(data).toEqual({ recovered: true });
  });

  it('does not retry 4xx HTTP responses', async () => {
    global.fetch = jest.fn(async () => ({ ok: false, status: 404 }));

    const data = await runFetch();

    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(data).toEqual({ fallback: true });
  });

  it('retries 5xx HTTP responses and returns data when a retry succeeds', async () => {
    let attempts = 0;
    global.fetch = jest.fn(async () => {
      attempts += 1;
      if (attempts === 1) {
        return { ok: false, status: 503 };
      }
      return { ok: true, status: 200, json: async () => ({ ok: true }) };
    });

    const data = await runFetch();

    expect(global.fetch).toHaveBeenCalledTimes(2);
    expect(data).toEqual({ ok: true });
  });

  it('cancels unread error response bodies before retrying or failing', async () => {
    const cancel503 = jest.fn(async () => undefined);
    const cancel404 = jest.fn(async () => undefined);
    let attempts = 0;
    global.fetch = jest.fn(async () => {
      attempts += 1;
      if (attempts === 1) {
        return { ok: false, status: 503, body: { cancel: cancel503 } };
      }
      return { ok: false, status: 404, body: { cancel: cancel404 } };
    });

    const data = await runFetch();

    expect(global.fetch).toHaveBeenCalledTimes(2);
    expect(cancel503).toHaveBeenCalledTimes(1);
    expect(cancel404).toHaveBeenCalledTimes(1);
    expect(data).toEqual({ fallback: true });
  });

  it('preserves Headers instances and tuple arrays and honors lowercase accept overrides', async () => {
    const seenHeaders = [];
    global.fetch = jest.fn(async (_url, init) => {
      seenHeaders.push(init.headers);
      return { ok: true, status: 200, json: async () => ({ ok: true }) };
    });

    await runFetch({
      endpoints: [
        {
          url: 'https://api.test/headers-instance',
          requestOptions: { headers: new Headers({ Authorization: 'Bearer tok-instance' }) },
        },
      ],
    });
    await runFetch({
      endpoints: [
        {
          url: 'https://api.test/headers-tuples',
          requestOptions: { headers: [['Authorization', 'Bearer tok-tuple']] },
        },
      ],
    });
    await runFetch({
      endpoints: [
        {
          url: 'https://api.test/headers-accept',
          requestOptions: { headers: { accept: 'application/vnd.custom+json' } },
        },
      ],
    });

    const instanceHeaders = new Headers(seenHeaders[0]);
    expect(instanceHeaders.get('authorization')).toBe('Bearer tok-instance');
    expect(instanceHeaders.get('accept')).toBe('application/json');

    const tupleHeaders = new Headers(seenHeaders[1]);
    expect(tupleHeaders.get('authorization')).toBe('Bearer tok-tuple');
    expect(tupleHeaders.get('accept')).toBe('application/json');
    expect(tupleHeaders.has('0')).toBe(false);

    const acceptHeaders = new Headers(seenHeaders[2]);
    expect(acceptHeaders.get('accept')).toBe('application/vnd.custom+json');
  });

  it.each([0, false, '', null])(
    'preserves falsy fallbackData (%p) in development mode and on fetch errors',
    async fallbackData => {
      const devData = await runFetch({
        production: false,
        alwaysFetchFromApi: false,
        endpoints: [{ url: 'https://api.test/falsy-dev', fallbackData }],
      });
      expect(devData).toBe(fallbackData);

      global.fetch = jest.fn(async () => ({ ok: false, status: 404 }));
      const errorData = await runFetch({
        endpoints: [{ url: 'https://api.test/falsy-error', fallbackData }],
      });
      expect(errorData).toBe(fallbackData);
    }
  );
});
