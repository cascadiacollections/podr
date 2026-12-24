const HtmlWebpackPlugin = require('html-webpack-plugin');

const TopPodcastsPlugin = require('../../webpack-plugins/top-podcasts-plugin');

describe('TopPodcastsPlugin inline script escaping', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  function runBeforeEmit(data) {
    let beforeEmitHandler;
    jest.spyOn(HtmlWebpackPlugin, 'getHooks').mockReturnValue({
      beforeEmit: {
        tapAsync: (_name, fn) => {
          beforeEmitHandler = fn;
        },
      },
    });

    const plugin = new TopPodcastsPlugin({
      production: false,
      inlineAsVariable: true,
      variableName: 'PODR_TOP_PODCASTS',
      fallbackData: data,
    });
    plugin.data = data;

    const compiler = {
      hooks: {
        beforeRun: { tapAsync: jest.fn() },
        compilation: {
          tap: (_name, fn) => fn({}),
        },
      },
    };

    plugin.apply(compiler);

    let result;
    beforeEmitHandler(
      { html: '<html><head><title>Podr</title></head><body></body></html>' },
      (_err, out) => {
        result = out.html;
      }
    );

    return result;
  }

  it('escapes </script> and <!-- in inlined JSON and preserves $ replacement sequences', () => {
    const payload = {
      feed: {
        entry: [
          {
            title: {
              label: "Show </script><script>alert(1)</script> <!-- comment --> $& $$ $' $`",
            },
          },
        ],
      },
    };

    const html = runBeforeEmit(payload);

    expect(html.match(/<\/head>/g)).toHaveLength(1);
    expect(html.match(/<script>/g)).toHaveLength(1);
    expect(html.match(/<\/script>/g)).toHaveLength(1);

    const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/);
    expect(scriptMatch).not.toBeNull();

    const fakeWindow = {};
    // Evaluate the emitted script body to verify the exact payload round-trips intact
    const run = new Function('window', scriptMatch[1]);
    run(fakeWindow);
    expect(fakeWindow.PODR_TOP_PODCASTS).toEqual(payload);
  });
});
