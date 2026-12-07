'use strict';

const path = require('node:path');
const { spawn } = require('node:child_process');

/**
 * Heft run-script task. Type-checks with the TypeScript 7.1 `tsc` binary
 * (`@typescript/native`, pinned to typescript@7.1.1-rc).
 *
 * Heft's TypeScript plugin still loads the `typescript` package, which is the
 * TypeScript 6 compiler API. TypeScript 7.1's package entry does not export
 * that API, and the plugin has no setting for a second compiler, so emit stays
 * on the API package. This task is the 7.1 check.
 *
 * `--incremental false` keeps this pass from writing the tsbuildinfo file the
 * TypeScript 6 plugin uses. Watch mode skips it, matching the other one-shot
 * checks in this build.
 *
 * @param {import('@rushstack/heft').IRunScriptOptions} options
 * @returns {Promise<void>}
 */
async function runAsync(options) {
  const { heftTaskSession, heftConfiguration, runOptions } = options;

  if (heftTaskSession.parameters.watch) {
    heftTaskSession.logger.terminal.writeWarningLine(
      'TypeScript 7.1 type-check is skipped in watch mode.'
    );
    return;
  }

  heftTaskSession.logger.terminal.writeLine('Type-checking with TypeScript 7.1.1-rc (tsc).');

  // The package exports map does not include the bin path. package.json is
  // exported, and the bin lives next to it.
  const nativePackageJson = require.resolve('@typescript/native/package.json');
  const tscBin = path.join(path.dirname(nativePackageJson), 'bin', 'tsc');

  await new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [tscBin, '--noEmit', '--pretty', 'false', '--incremental', 'false'],
      {
        cwd: heftConfiguration.buildFolderPath,
        stdio: 'inherit',
        env: process.env,
        signal: runOptions.abortSignal,
      }
    );

    child.on('error', reject);
    child.on('close', (code, signal) => {
      if (signal) {
        reject(new Error(`tsc aborted (${signal})`));
        return;
      }

      if (code === 0) {
        resolve();
        return;
      }

      reject(new Error(`tsc failed with exit code ${code}`));
    });
  });
}

module.exports = { runAsync };
