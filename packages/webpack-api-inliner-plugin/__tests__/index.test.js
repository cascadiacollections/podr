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
