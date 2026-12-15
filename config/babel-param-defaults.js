'use strict';

const path = require('path');

/**
 * babel-plugin-react-compiler 1.0.0 bails, silently, on a destructured
 * parameter default when Babel 8 parses it. Babel 8 removed AssignmentPattern
 * from the LVal alias, and the compiler treats that as a reason to skip the
 * function (facebook/react#37406). The default is the same as an assignment
 * that runs when the binding is undefined, so move it there before the
 * compiler sees the function. The directive prologue stays first, which keeps
 * 'use no memo' in force.
 */
module.exports = function babelParamDefaults({ types: t }) {
  return {
    name: 'podr-param-defaults',
    visitor: {
      // Program enter runs before the React Compiler's own Program enter, which
      // compiles the file immediately. A Function visitor would be too late.
      Program: {
        enter(programPath, state) {
          const filename = state.filename || (state.file && state.file.opts.filename) || '';

          if (!filename.includes(`${path.sep}src${path.sep}`)) {
            return;
          }

          programPath.traverse({
            Function(path) {
              if (path.node.kind === 'constructor' || !path.node.body) {
                return;
              }

              const initializers = [];
              for (const param of path.node.params) {
                collectDefaults(unwrapParameter(param), initializers, t);
              }

              if (initializers.length === 0) {
                return;
              }

              const body = ensureBlock(path, t);
              body.body.splice(directiveEnd(body), 0, ...initializers);
            },
          });
        },
      },
    },
  };
};

function unwrapParameter(param) {
  if (param && param.type === 'TSParameterProperty') {
    return param.parameter;
  }

  return param;
}

function collectDefaults(pattern, initializers, t) {
  if (!pattern) {
    return;
  }

  if (pattern.type === 'AssignmentPattern') {
    collectDefaults(pattern.left, initializers, t);
    return;
  }

  if (pattern.type !== 'ObjectPattern') {
    return;
  }

  for (const property of pattern.properties) {
    if (property.type === 'RestElement') {
      continue;
    }

    if (property.type !== 'ObjectProperty' || property.computed) {
      continue;
    }

    const value = property.value;

    if (value.type === 'AssignmentPattern' && value.left.type === 'Identifier') {
      const binding = value.left;
      property.value = binding;
      property.shorthand = property.key.type === 'Identifier' && property.key.name === binding.name;
      initializers.push(
        t.ifStatement(
          t.binaryExpression('===', t.identifier(binding.name), t.identifier('undefined')),
          t.blockStatement([
            t.expressionStatement(
              t.assignmentExpression('=', t.identifier(binding.name), value.right)
            ),
          ])
        )
      );
      continue;
    }

    if (value.type === 'ObjectPattern' || value.type === 'AssignmentPattern') {
      collectDefaults(value, initializers, t);
    }
  }
}

function ensureBlock(path, t) {
  if (path.node.body.type === 'BlockStatement') {
    return path.node.body;
  }

  const block = t.blockStatement([t.returnStatement(path.node.body)]);
  path.get('body').replaceWith(block);
  return path.node.body;
}

function directiveEnd(body) {
  let index = 0;

  while (index < body.body.length && body.body[index].directive) {
    index += 1;
  }

  return index;
}
