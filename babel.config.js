const path = require('path');

/**
 * React Compiler's target "19" always imports { c } from 'react/compiler-runtime'.
 * The runtimeModule target is how that specifier is pointed at Preact instead:
 * preact/compat/compiler-runtime, added in Preact 11.1, exports the same c(size).
 */
const REACT_COMPILER_OPTIONS = {
  target: {
    kind: 'donotuse_meta_internal',
    runtimeModule: 'preact/compat/compiler-runtime',
  },
  sources(filename) {
    return typeof filename === 'string' && filename.includes(`${path.sep}src${path.sep}`);
  },
};

module.exports = function babelConfig(api) {
  // Jest and Webpack each load this file in their own process, so the caller
  // (babel-jest vs babel-loader) is stable for a cached config. api.caller and
  // api.env cannot be read from inside cache.using.
  api.cache.using(() => process.env.BABEL_ENV || process.env.NODE_ENV || 'development');

  const isWebpack = api.caller(caller => Boolean(caller && caller.name === 'babel-loader'));
  const isProduction = (process.env.BABEL_ENV || process.env.NODE_ENV) === 'production';

  return {
    // Plugins run before presets, first to last. The compiler has to see JSX,
    // so it runs before preset-react lowers it. Presets then run last to first:
    // TypeScript strips types, React emits the automatic runtime, env downlevels.
    plugins: [
      require('./config/babel-param-defaults'),
      ['babel-plugin-react-compiler', REACT_COMPILER_OPTIONS],
    ],
    presets: [
      isWebpack
        ? ['@babel/preset-env', { modules: false }]
        : ['@babel/preset-env', { modules: 'commonjs', targets: { node: 'current' } }],
      [
        '@babel/preset-react',
        {
          runtime: 'automatic',
          importSource: 'preact',
          development: !isProduction,
        },
      ],
      // false matches tsc with verbatimModuleSyntax off: drop `import { SomeType }`
      // when the name is only used as a type. Otherwise Webpack warns that
      // Preact has no runtime export for FunctionComponent, JSX, and the rest.
      ['@babel/preset-typescript', { onlyRemoveTypeImports: false }],
    ],
  };
};
