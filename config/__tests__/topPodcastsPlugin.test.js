/**
 * TopPodcastsPlugin inlines fetched chart data into index.html as a <script>
 * tag. Third-party feed text must survive intact without breaking out of the
 * script element or triggering String.prototype.replace pattern expansion.
 */

'use strict';

const EventEmitter = require('events');
const https = require('https');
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
});

describe('TopPodcastsPlugin HTTP error handling', () => {
  afterEach(() => {
    jest.restoreAllMocks();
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
});
