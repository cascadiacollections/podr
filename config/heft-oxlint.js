'use strict';

const path = require('node:path');
const { spawn } = require('node:child_process');
const { StringDecoder } = require('node:string_decoder');

/**
 * Heft run-script task. Oxlint runs before ESLint. Type-aware rules use tsrs,
 * the backend that tracks TypeScript 7.1 (oxlint-tsgolint stops at 7.0).
 * Watch mode skips it, matching @rushstack/heft-lint-plugin, so `heft start`
 * is not blocked on a full type-aware pass.
 *
 * The script writes no build output. Type-aware lint reads source and
 * tsconfig.json; it does not touch Heft's TypeScript incremental cache.
 *
 * @param {import('@rushstack/heft').IRunScriptOptions} options
 * @returns {Promise<void>}
 */
async function runAsync(options) {
  const { heftTaskSession, heftConfiguration, runOptions } = options;

  if (heftTaskSession.parameters.watch) {
    heftTaskSession.logger.terminal.writeWarningLine(
      'Oxlint is skipped in watch mode, matching the Heft ESLint plugin.'
    );
    return;
  }

  // oxlint's package exports do not include the bin subpath, so resolve the
  // package entry and step up to bin/oxlint.
  const oxlintEntry = require.resolve('oxlint');
  const oxlintBin = path.join(path.dirname(oxlintEntry), '..', 'bin', 'oxlint');

  const writeLine = line => {
    if (line.length > 0) {
      heftTaskSession.logger.terminal.writeLine(line);
    }
  };

  await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [oxlintBin], {
      cwd: heftConfiguration.buildFolderPath,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: process.env,
      signal: runOptions.abortSignal,
    });

    for (const stream of [child.stdout, child.stderr]) {
      const decoder = new StringDecoder('utf8');
      let buffer = '';
      stream.on('data', chunk => {
        buffer += decoder.write(chunk);
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        for (const line of lines) {
          writeLine(line);
        }
      });
      stream.on('end', () => {
        buffer += decoder.end();
        writeLine(buffer);
      });
    }

    child.on('error', reject);
    child.on('close', (code, signal) => {
      if (signal) {
        reject(new Error(`oxlint aborted (${signal})`));
        return;
      }

      if (code === 0) {
        resolve();
        return;
      }

      reject(new Error(`oxlint failed with exit code ${code}`));
    });
  });
}

module.exports = { runAsync };
