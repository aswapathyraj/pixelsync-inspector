import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const srcRoot = path.join(root, 'src');

/**
 * Feature-based layered architecture rules.
 * A module may only import from its own zone and the zones listed for it.
 */
const ALLOWED_ZONES = {
  'core/domain': ['core/domain'],
  'core/contracts': ['core/contracts', 'core/domain'],
  'core/application': ['core/application', 'core/contracts', 'core/domain'],
  infrastructure: ['infrastructure', 'core/application', 'core/contracts', 'core/domain'],
  shared: ['shared', 'core/application', 'core/contracts', 'core/domain'],
  background: ['background', 'infrastructure', 'core/application', 'core/contracts', 'core/domain'],
  content: ['content', 'core/application', 'core/contracts', 'core/domain'],
  features: ['features', 'shared', 'core/application', 'core/contracts', 'core/domain'],
  sidepanel: ['sidepanel', 'shared', 'core/application', 'core/contracts', 'core/domain'],
  app: [
    'app',
    'sidepanel',
    'features',
    'shared',
    'infrastructure',
    'core/application',
    'core/contracts',
    'core/domain',
  ],
};

const FORBIDDEN_EXTERNAL = {
  'core/domain': ['react', 'react-dom', 'lucide-react', 'zod'],
  'core/contracts': ['react', 'react-dom', 'lucide-react'],
  'core/application': ['react', 'react-dom', 'lucide-react'],
  infrastructure: ['react', 'react-dom', 'lucide-react'],
  background: ['react', 'react-dom', 'lucide-react'],
  content: ['react', 'react-dom', 'lucide-react'],
  shared: [],
  features: [],
  sidepanel: [],
  app: [],
};

const NO_CHROME_GLOBAL_ZONES = new Set([
  'core/domain',
  'core/contracts',
  'core/application',
  'shared',
  'features',
  'sidepanel',
]);

function walk(dir) {
  const entries = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      entries.push(...walk(full));
    } else if (entry.isFile()) {
      entries.push(full);
    }
  }
  return entries;
}

function toPosix(relativePath) {
  return relativePath.split(path.sep).join('/');
}

function zoneOf(file) {
  const relative = toPosix(path.relative(srcRoot, file));
  if (relative.startsWith('core/domain/')) return 'core/domain';
  if (relative.startsWith('core/contracts/')) return 'core/contracts';
  if (relative.startsWith('core/application/')) return 'core/application';
  const top = relative.split('/')[0];
  if (top in ALLOWED_ZONES) return top;
  return null;
}

function isForbiddenPackage(specifier, packages) {
  return packages.some((pkg) => specifier === pkg || specifier.startsWith(`${pkg}/`));
}

function parseSource(file) {
  const text = fs.readFileSync(file, 'utf8');
  const kind = file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  return ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kind);
}

function collectSpecifiers(sourceFile) {
  const specifiers = [];
  function visit(node) {
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier !== undefined &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      specifiers.push(node.moduleSpecifier.text);
    } else if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      node.arguments.length > 0
    ) {
      const first = node.arguments[0];
      if (first !== undefined && ts.isStringLiteralLike(first)) {
        specifiers.push(first.text);
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(sourceFile);
  return specifiers;
}

function referencesGlobalChrome(sourceFile) {
  let found = false;
  function visit(node) {
    if (found) return;
    if (ts.isIdentifier(node) && node.text === 'chrome') {
      found = true;
      return;
    }
    ts.forEachChild(node, visit);
  }
  visit(sourceFile);
  return found;
}

function resolveLocal(fromFile, specifier) {
  let base;
  if (specifier.startsWith('@/')) {
    base = path.join(srcRoot, specifier.slice(2));
  } else if (specifier.startsWith('.')) {
    base = path.resolve(path.dirname(fromFile), specifier);
  } else {
    return { type: 'external', specifier };
  }

  if (base.endsWith('.css')) {
    return { type: 'asset' };
  }

  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    path.join(base, 'index.ts'),
    path.join(base, 'index.tsx'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      if (candidate.endsWith('.d.ts')) {
        return { type: 'asset' };
      }
      return { type: 'file', file: candidate };
    }
  }
  return { type: 'unresolved', base };
}

function relative(file) {
  return toPosix(path.relative(root, file));
}

function main() {
  const files = walk(srcRoot)
    .filter((file) => /\.(ts|tsx)$/.test(file) && !file.endsWith('.d.ts'))
    .sort();
  const fileSet = new Set(files);
  const errors = [];
  const graph = new Map();
  let internalEdges = 0;

  for (const file of files) {
    const zone = zoneOf(file);
    if (zone === null) {
      errors.push(`${relative(file)}: no architecture zone is defined for this path.`);
      continue;
    }

    const sourceFile = parseSource(file);
    const targets = [];

    if (NO_CHROME_GLOBAL_ZONES.has(zone) && referencesGlobalChrome(sourceFile)) {
      errors.push(
        `${relative(file)}: zone "${zone}" must not access the global chrome API directly; use a port/adapter instead.`,
      );
    }

    for (const specifier of collectSpecifiers(sourceFile)) {
      const resolution = resolveLocal(file, specifier);

      if (resolution.type === 'external') {
        if (isForbiddenPackage(specifier, FORBIDDEN_EXTERNAL[zone])) {
          errors.push(
            `${relative(file)}: zone "${zone}" must not import external package "${specifier}".`,
          );
        }
        continue;
      }

      if (resolution.type === 'asset') {
        continue;
      }

      if (resolution.type === 'unresolved') {
        errors.push(`${relative(file)}: could not resolve local import "${specifier}".`);
        continue;
      }

      if (!fileSet.has(resolution.file)) {
        errors.push(
          `${relative(file)}: import "${specifier}" resolved outside the checked source set.`,
        );
        continue;
      }

      const targetZone = zoneOf(resolution.file);
      if (targetZone === null) {
        errors.push(`${relative(file)}: import "${specifier}" targets an unclassified module.`);
        continue;
      }

      // `src/sidepanel/main.tsx` is the runtime entrypoint and may compose the app root.
      const isEntrypointComposition =
        zone === 'sidepanel' && targetZone === 'app' && relative(file) === 'src/sidepanel/main.tsx';
      if (!ALLOWED_ZONES[zone].includes(targetZone) && !isEntrypointComposition) {
        errors.push(
          `${relative(file)} → ${relative(resolution.file)}: zone "${zone}" is not allowed to import zone "${targetZone}".`,
        );
        continue;
      }

      targets.push(resolution.file);
      internalEdges += 1;
    }

    graph.set(file, targets);
  }

  // Detect circular dependencies across the resolved module graph.
  const state = new Map();
  const stack = [];
  const reportedCycles = new Set();

  function dfs(file) {
    state.set(file, 'visiting');
    stack.push(file);
    for (const target of graph.get(file) ?? []) {
      const targetState = state.get(target);
      if (targetState === undefined) {
        dfs(target);
      } else if (targetState === 'visiting') {
        const startIndex = stack.indexOf(target);
        const cycle = [...stack.slice(startIndex), target].map(relative);
        const key = [...cycle].sort().join('|');
        if (!reportedCycles.has(key)) {
          reportedCycles.add(key);
          errors.push(`Circular dependency: ${cycle.join(' → ')}`);
        }
      }
    }
    stack.pop();
    state.set(file, 'done');
  }

  for (const file of files) {
    if (!state.has(file)) {
      dfs(file);
    }
  }

  if (errors.length > 0) {
    for (const error of errors) {
      console.error(`✖ ${error}`);
    }
    console.error(`\nBoundary check failed with ${errors.length} violation(s).`);
    process.exitCode = 1;
    return;
  }

  console.log(
    `Boundary check passed: ${files.length} modules, ${internalEdges} internal edges, 0 cycles.`,
  );
}

main();
