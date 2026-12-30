/**
 * TopPodcastsPlugin inlines fetched chart data into index.html as a <script>
 * tag. Third-party feed text must survive intact without breaking out of the
 * script element or triggering String.prototype.replace pattern expansion.
 */

'use strict';

const EventEmitter = require('events');
const fs = require('fs');
const http = require('http');
const https = require('https');
const { PassThrough } = require('stream');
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

const TopPodcastsPlugin = require('../../webpack-plugins/top-podcasts-plugin');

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
    options: { output: { path: '/tmp/podr-top-podcasts-test' } },
    hooks: {
      beforeRun: hook('beforeRun'),
      compilation: hook('compilation'),
    },
  };
}

function inlineWithPlugin(data) {
  const plugin = new TopPodcastsPlugin({
    production: false,
    inlineAsVariable: true,
    variableName: 'PODR_TOP_PODCASTS',
    fallbackData: data,
  });
  const compiler = createCompiler();
  plugin.data = data;
  plugin.apply(compiler);
  compiler.handlers.compilation({});

  return new Promise(resolve => {
    beforeEmit({ html: '<html><head></head><body></body></html>' }, (_error, result) =>
      resolve(result.html)
    );
  });
}

function extractInlineScripts(html) {
  return [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(match => match[1]);
}

describe('TopPodcastsPlugin inline script escaping', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('escapes </script> and <!-- so inline chart data cannot break out of the script tag', async () => {
    const data = {
      feed: {
        entry: [
          { title: 'Late </script><script>alert(1)</script> Show' },
          { summary: '<!-- <script>' },
        ],
      },
    };
    const html = await inlineWithPlugin(data);
    const scripts = extractInlineScripts(html);

    expect(scripts).toHaveLength(1);
    expect(html).not.toContain('<!--');

    const fakeWindow = {};
    vm.runInNewContext(scripts[0], { window: fakeWindow });
    expect(fakeWindow.PODR_TOP_PODCASTS).toEqual(data);
  });

  it('inserts data containing $ replacement patterns verbatim', async () => {
    const data = { title: "Mo$$ey $& $' $` Talk" };
    const html = await inlineWithPlugin(data);
    const scripts = extractInlineScripts(html);

    expect(scripts).toHaveLength(1);

    const fakeWindow = {};
    vm.runInNewContext(scripts[0], { window: fakeWindow });
    expect(fakeWindow.PODR_TOP_PODCASTS).toEqual(data);
    expect(html.endsWith('</head><body></body></html>')).toBe(true);
  });

  it.each([0, false, '', null])(
    'preserves falsy fetched data (%p) instead of falling back to fallbackData',
    async data => {
      const plugin = new TopPodcastsPlugin({
        production: false,
        inlineAsVariable: true,
        variableName: 'PODR_TOP_PODCASTS',
        fallbackData: { fallback: true },
      });
      const compiler = createCompiler();
      plugin.data = data;
      plugin.apply(compiler);
      compiler.handlers.compilation({});

      const html = await new Promise(resolve => {
        beforeEmit({ html: '<html><head></head><body></body></html>' }, (_error, result) =>
          resolve(result.html)
        );
      });
      const scripts = extractInlineScripts(html);

      expect(scripts).toHaveLength(1);

      const fakeWindow = {};
      vm.runInNewContext(scripts[0], { window: fakeWindow });
      expect(fakeWindow.PODR_TOP_PODCASTS).toBe(data);
    }
  );
});

describe('TopPodcastsPlugin build output', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('passes a chart file write error to webpack without trying fallback data', async () => {
    const writeError = new Error('No space left on device');
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.spyOn(fs, 'mkdirSync').mockImplementation(() => {});
    const write = jest
      .spyOn(fs, 'writeFileSync')
      .mockImplementation(() => {})
      .mockImplementationOnce(() => {
        throw writeError;
      });
    const plugin = new TopPodcastsPlugin();
    jest.spyOn(plugin, 'fetchTopPodcasts').mockResolvedValue({ title: 'Fetched chart' });
    const compiler = createCompiler();
    plugin.apply(compiler);

    const error = await new Promise(resolve => compiler.handlers.beforeRun(compiler, resolve));

    expect(error).toBe(writeError);
    expect(write).toHaveBeenCalledTimes(1);
  });
});

describe('TopPodcastsPlugin HTTP responses', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('preserves UTF-8 characters split across response chunks', async () => {
    const res = Object.assign(new PassThrough(), { statusCode: 200 });
    jest.spyOn(https, 'get').mockImplementation((_url, callback) => {
      callback(res);
      return new EventEmitter();
    });

    const result = new TopPodcastsPlugin().fetchTopPodcasts();
    const body = Buffer.from('{"title":"Café"}');
    const split = body.indexOf('é') + 1;
    res.write(body.subarray(0, split));
    res.end(body.subarray(split));

    await expect(result).resolves.toEqual({ title: 'Café' });
  });

  it('drains the response stream before rejecting on non-2xx status codes', async () => {
    const res = Object.assign(new EventEmitter(), {
      statusCode: 503,
      resume: jest.fn(),
    });
    const req = new EventEmitter();

    jest.spyOn(https, 'get').mockImplementation((_url, callback) => {
      process.nextTick(() => callback(res));
      return req;
    });

    const plugin = new TopPodcastsPlugin({
      apiEndpoint: 'https://example.test/top',
    });

    await expect(plugin.fetchTopPodcasts()).rejects.toThrow(
      'HTTP request failed with status code 503'
    );
    expect(res.resume).toHaveBeenCalledTimes(1);
  });

  it('uses http.get for http:// endpoints such as http://localhost', async () => {
    const res = Object.assign(new PassThrough(), { statusCode: 200 });
    const httpsSpy = jest.spyOn(https, 'get');
    const httpSpy = jest.spyOn(http, 'get').mockImplementation((_url, callback) => {
      process.nextTick(() => {
        callback(res);
        res.end('{"feed":{"entry":[{"title":"Local"}]}}');
      });
      return new EventEmitter();
    });

    const plugin = new TopPodcastsPlugin({
      apiEndpoint: 'http://localhost:8787/?q=toppodcasts&limit=10',
    });

    await expect(plugin.fetchTopPodcasts()).resolves.toEqual({
      feed: { entry: [{ title: 'Local' }] },
    });
    expect(httpSpy).toHaveBeenCalledTimes(1);
    expect(httpsSpy).not.toHaveBeenCalled();
  });

  it('rejects cleanly when the response stream emits an error', async () => {
    const res = new PassThrough();
    res.statusCode = 200;
    jest.spyOn(https, 'get').mockImplementation((_url, callback) => {
      process.nextTick(() => {
        callback(res);
        res.emit('error', new Error('connection reset'));
      });
      return new EventEmitter();
    });

    const plugin = new TopPodcastsPlugin({
      apiEndpoint: 'https://example.test/top',
    });

    await expect(plugin.fetchTopPodcasts()).rejects.toThrow(
      'HTTP response error: connection reset'
    );
  });
});
