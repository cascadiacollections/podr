'use strict';

const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const createWebpackConfig = require('../../webpack.config');
const { ApiInlinerPlugin } = require('../../packages/webpack-api-inliner-plugin');

function resolveModuleFile(basePath) {
  for (const ext of ['.ts', '.tsx', '.d.ts']) {
    const candidate = `${basePath}${ext}`;
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

function getExportedNames(filePath) {
  const source = fs.readFileSync(filePath, 'utf8');
  const scriptKind = filePath.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const sourceFile = ts.createSourceFile(
    filePath,
    source,
    ts.ScriptTarget.Latest,
    true,
    scriptKind
  );
  const exported = new Set();

  for (const statement of sourceFile.statements) {
    const isExported = statement.modifiers?.some(
      modifier => modifier.kind === ts.SyntaxKind.ExportKeyword
    );

    if (
      isExported &&
      (ts.isInterfaceDeclaration(statement) ||
        ts.isTypeAliasDeclaration(statement) ||
        ts.isClassDeclaration(statement) ||
        ts.isFunctionDeclaration(statement) ||
        ts.isEnumDeclaration(statement)) &&
      statement.name
    ) {
      exported.add(statement.name.text);
    } else if (isExported && ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        if (ts.isIdentifier(declaration.name)) {
          exported.add(declaration.name.text);
        }
      }
    } else if (
      ts.isExportDeclaration(statement) &&
      statement.exportClause &&
      ts.isNamedExports(statement.exportClause)
    ) {
      for (const element of statement.exportClause.elements) {
        exported.add(element.name.text);
      }
    }
  }

  return exported;
}

describe('ApiInlinerPlugin webpack config', () => {
  it('references exported types in emitted api-inliner declarations', () => {
    const config = createWebpackConfig({ production: false });
    const plugin = config.plugins.find(candidate => candidate instanceof ApiInlinerPlugin);

    expect(plugin).toBeDefined();

    const outputDir = config.output.path;
    const declarationDir = path.dirname(
      path.resolve(outputDir, plugin.options.declarationFilePath)
    );
    const references = [];

    for (const endpoint of plugin.options.endpoints) {
      if (!endpoint.typeReference) {
        continue;
      }

      for (const match of endpoint.typeReference.matchAll(
        /import\("([^"]+)"\)\.([A-Za-z_$][\w$]*)/g
      )) {
        references.push({ modulePath: match[1], symbol: match[2] });
      }
    }

    expect(references.length).toBeGreaterThan(0);

    for (const { modulePath, symbol } of references) {
      const resolvedFile = resolveModuleFile(path.resolve(declarationDir, modulePath));
      expect(resolvedFile).not.toBeNull();
      expect(getExportedNames(resolvedFile)).toContain(symbol);
    }
  });
});
