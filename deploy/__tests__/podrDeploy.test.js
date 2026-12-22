const { spawnSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const SCRIPT = path.resolve(__dirname, '../bin/podr-deploy.sh');

function writeExecutable(filePath, content) {
  fs.writeFileSync(filePath, content, { mode: 0o755 });
}

function createFakeCurl(binDir, fixtureMap) {
  const mapEntries = Object.entries(fixtureMap)
    .map(
      ([url, file]) =>
        `\t${JSON.stringify(url)}) if [ -n "$out" ]; then cp ${JSON.stringify(file)} "$out"; else cat ${JSON.stringify(file)}; fi ;;`
    )
    .join('\n');

  writeExecutable(
    path.join(binDir, 'curl'),
    `#!/bin/sh
set -eu
out=""
url=""
while [ "$#" -gt 0 ]; do
\tcase "$1" in
\t--output|-o)
\t\tout="$2"
\t\tshift 2
\t\t;;
\t--retry|--retry-delay)
\t\tshift 2
\t\t;;
\t-*)
\t\tshift
\t\t;;
\t*)
\t\turl="$1"
\t\tshift
\t\t;;
\tesac
done
case "$url" in
${mapEntries}
\t*) echo "unexpected curl url: $url" >&2; exit 22 ;;
esac
`
  );
}

/**
 * Simulates depth-first filesystem traversal order (such as ext4 dir_index on
 * Debian) where a nested subdirectory like privacy/index.html is emitted before
 * the shallower root index.html.
 */
function createDeepFirstFind(binDir) {
  const realFind = spawnSync('sh', ['-c', 'command -v find'], { encoding: 'utf8' }).stdout.trim();
  writeExecutable(
    path.join(binDir, 'find'),
    `#!/bin/sh
set -eu
${JSON.stringify(realFind)} "$@" | awk -F/ '{ print NF "\\t" $0 }' | sort -rn -k1,1 | cut -f2-
`
  );
}

/**
 * Mirrors GNU tar on Debian, which rejects .zip archives instead of silently
 * extracting them via libarchive as BSD tar does on macOS.
 */
function createGnuLikeTar(binDir) {
  writeExecutable(
    path.join(binDir, 'tar'),
    `#!/bin/sh
set -eu
echo "tar: unexpected invocation for zip archive" >&2
exit 2
`
  );
}

describe('deploy/bin/podr-deploy.sh', () => {
  let tempDir;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'podr-deploy-test-'));
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('selects the shallowest index.html even when find emits privacy/index.html first', () => {
    const srcDir = path.join(tempDir, 'site-src');
    fs.mkdirSync(path.join(srcDir, 'privacy'), { recursive: true });
    fs.writeFileSync(path.join(srcDir, 'index.html'), 'HOME');
    fs.writeFileSync(path.join(srcDir, 'app.js'), 'BUNDLE');
    fs.writeFileSync(path.join(srcDir, 'privacy', 'index.html'), 'PRIVACY');

    const archive = path.join(tempDir, 'podr.tar.gz');
    const tar = spawnSync('tar', ['-czf', archive, '-C', srcDir, '.'], { encoding: 'utf8' });
    expect(tar.status).toBe(0);

    const binDir = path.join(tempDir, 'bin');
    fs.mkdirSync(binDir);
    const artifactUrl = 'https://example.invalid/podr.tar.gz';
    createFakeCurl(binDir, { [artifactUrl]: archive });
    createDeepFirstFind(binDir);

    const rootDir = path.join(tempDir, 'srv-podr');
    const result = spawnSync('sh', [SCRIPT], {
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${binDir}:${process.env.PATH}`,
        PODR_ROOT: rootDir,
        PODR_ARTIFACT_URL: artifactUrl,
      },
    });

    expect({ status: result.status, stderr: result.stderr }).toMatchObject({ status: 0 });
    expect(fs.readFileSync(path.join(rootDir, 'current', 'index.html'), 'utf8')).toBe('HOME');
    expect(fs.readFileSync(path.join(rootDir, 'current', 'app.js'), 'utf8')).toBe('BUNDLE');
    expect(fs.readFileSync(path.join(rootDir, 'current', 'privacy', 'index.html'), 'utf8')).toBe(
      'PRIVACY'
    );
  });

  it('selects the shallowest index.html inside a nested dist/ directory', () => {
    const srcDir = path.join(tempDir, 'nested-src');
    fs.mkdirSync(path.join(srcDir, 'dist', 'privacy'), { recursive: true });
    fs.writeFileSync(path.join(srcDir, 'dist', 'index.html'), 'NESTED-HOME');
    fs.writeFileSync(path.join(srcDir, 'dist', 'app.js'), 'NESTED-BUNDLE');
    fs.writeFileSync(path.join(srcDir, 'dist', 'privacy', 'index.html'), 'NESTED-PRIVACY');

    const archive = path.join(tempDir, 'podr-nested.tar.gz');
    const tar = spawnSync('tar', ['-czf', archive, '-C', srcDir, 'dist'], { encoding: 'utf8' });
    expect(tar.status).toBe(0);

    const binDir = path.join(tempDir, 'bin');
    fs.mkdirSync(binDir);
    const artifactUrl = 'https://example.invalid/podr-nested.tar.gz';
    createFakeCurl(binDir, { [artifactUrl]: archive });
    createDeepFirstFind(binDir);

    const rootDir = path.join(tempDir, 'srv-podr');
    const result = spawnSync('sh', [SCRIPT], {
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${binDir}:${process.env.PATH}`,
        PODR_ROOT: rootDir,
        PODR_ARTIFACT_URL: artifactUrl,
      },
    });

    expect({ status: result.status, stderr: result.stderr }).toMatchObject({ status: 0 });
    expect(fs.readFileSync(path.join(rootDir, 'current', 'index.html'), 'utf8')).toBe(
      'NESTED-HOME'
    );
    expect(fs.readFileSync(path.join(rootDir, 'current', 'app.js'), 'utf8')).toBe('NESTED-BUNDLE');
    expect(fs.readFileSync(path.join(rootDir, 'current', 'privacy', 'index.html'), 'utf8')).toBe(
      'NESTED-PRIVACY'
    );
  });

  it('extracts .zip artifacts with unzip when PODR_ARTIFACT_URL includes a query string', () => {
    const srcDir = path.join(tempDir, 'zip-src');
    fs.mkdirSync(path.join(srcDir, 'privacy'), { recursive: true });
    fs.writeFileSync(path.join(srcDir, 'index.html'), 'ZIP-HOME');
    fs.writeFileSync(path.join(srcDir, 'privacy', 'index.html'), 'ZIP-PRIVACY');

    const archive = path.join(tempDir, 'podr.zip');
    const zip = spawnSync('zip', ['-qr', archive, '.'], { cwd: srcDir, encoding: 'utf8' });
    expect(zip.status).toBe(0);

    const binDir = path.join(tempDir, 'bin');
    fs.mkdirSync(binDir);
    const artifactUrl = 'https://example.invalid/podr.zip?sig=abc123#download';
    createFakeCurl(binDir, { [artifactUrl]: archive });
    createGnuLikeTar(binDir);

    const rootDir = path.join(tempDir, 'srv-podr');
    const result = spawnSync('sh', [SCRIPT], {
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${binDir}:${process.env.PATH}`,
        PODR_ROOT: rootDir,
        PODR_ARTIFACT_URL: artifactUrl,
      },
    });

    expect({ status: result.status, stderr: result.stderr }).toMatchObject({ status: 0 });
    expect(fs.readFileSync(path.join(rootDir, 'current', 'index.html'), 'utf8')).toBe('ZIP-HOME');
    expect(fs.readFileSync(path.join(rootDir, 'current', 'privacy', 'index.html'), 'utf8')).toBe(
      'ZIP-PRIVACY'
    );
  });

  it('disambiguates same-second releases instead of nesting staging inside the previous release', () => {
    const v1Dir = path.join(tempDir, 'v1');
    const v2Dir = path.join(tempDir, 'v2');
    fs.mkdirSync(v1Dir);
    fs.mkdirSync(v2Dir);
    fs.writeFileSync(path.join(v1Dir, 'index.html'), 'RELEASE-V1');
    fs.writeFileSync(path.join(v2Dir, 'index.html'), 'RELEASE-V2');

    const v1Archive = path.join(tempDir, 'v1.tar.gz');
    const v2Archive = path.join(tempDir, 'v2.tar.gz');
    expect(spawnSync('tar', ['-czf', v1Archive, '-C', v1Dir, '.']).status).toBe(0);
    expect(spawnSync('tar', ['-czf', v2Archive, '-C', v2Dir, '.']).status).toBe(0);

    const binDir = path.join(tempDir, 'bin');
    fs.mkdirSync(binDir);
    writeExecutable(path.join(binDir, 'date'), '#!/bin/sh\necho 20261222140000\n');
    const v1Url = 'https://example.invalid/v1.tar.gz';
    const v2Url = 'https://example.invalid/v2.tar.gz';
    createFakeCurl(binDir, { [v1Url]: v1Archive, [v2Url]: v2Archive });

    const rootDir = path.join(tempDir, 'srv-podr');
    const baseEnv = {
      ...process.env,
      PATH: `${binDir}:${process.env.PATH}`,
      PODR_ROOT: rootDir,
    };

    const first = spawnSync('sh', [SCRIPT], {
      encoding: 'utf8',
      env: { ...baseEnv, PODR_ARTIFACT_URL: v1Url },
    });
    expect({ status: first.status, stderr: first.stderr }).toMatchObject({ status: 0 });
    expect(fs.readFileSync(path.join(rootDir, 'current', 'index.html'), 'utf8')).toBe('RELEASE-V1');

    const second = spawnSync('sh', [SCRIPT], {
      encoding: 'utf8',
      env: { ...baseEnv, PODR_ARTIFACT_URL: v2Url },
    });
    expect({ status: second.status, stderr: second.stderr }).toMatchObject({ status: 0 });
    expect(fs.readFileSync(path.join(rootDir, 'current', 'index.html'), 'utf8')).toBe('RELEASE-V2');
    // Neither release directory should contain a nested .staging directory
    expect(fs.readdirSync(path.join(rootDir, 'releases', '20261222140000'))).toEqual([
      'index.html',
    ]);

    const rollback = spawnSync('sh', [SCRIPT, 'rollback'], {
      encoding: 'utf8',
      env: baseEnv,
    });
    expect({ status: rollback.status, stderr: rollback.stderr }).toMatchObject({ status: 0 });
    expect(fs.readFileSync(path.join(rootDir, 'current', 'index.html'), 'utf8')).toBe('RELEASE-V1');
  });

  it('verifies checksums with uppercase hex and CRLF line endings', () => {
    const srcDir = path.join(tempDir, 'checksum-src');
    fs.mkdirSync(srcDir);
    fs.writeFileSync(path.join(srcDir, 'index.html'), 'VERIFIED');

    const archive = path.join(tempDir, 'podr.tar.gz');
    expect(spawnSync('tar', ['-czf', archive, '-C', srcDir, '.']).status).toBe(0);

    const digest = crypto.createHash('sha256').update(fs.readFileSync(archive)).digest('hex');
    const checksumFile = path.join(tempDir, 'podr.sha256');
    fs.writeFileSync(checksumFile, `${digest.toUpperCase()}\r\n`);

    const binDir = path.join(tempDir, 'bin');
    fs.mkdirSync(binDir);
    const artifactUrl = 'https://example.invalid/podr.tar.gz';
    const checksumUrl = 'https://example.invalid/podr.sha256';
    createFakeCurl(binDir, { [artifactUrl]: archive, [checksumUrl]: checksumFile });

    const rootDir = path.join(tempDir, 'srv-podr');
    const result = spawnSync('sh', [SCRIPT], {
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${binDir}:${process.env.PATH}`,
        PODR_ROOT: rootDir,
        PODR_ARTIFACT_URL: artifactUrl,
        PODR_CHECKSUM_URL: checksumUrl,
      },
    });

    expect({ status: result.status, stderr: result.stderr }).toMatchObject({ status: 0 });
    expect(fs.readFileSync(path.join(rootDir, 'current', 'index.html'), 'utf8')).toBe('VERIFIED');
  });
});
