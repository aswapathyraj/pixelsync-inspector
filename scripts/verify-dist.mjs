import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, process.argv[2] ?? 'dist');

const errors = [];
const checks = [];

function check(condition, message) {
  if (condition) {
    checks.push(message);
  } else {
    errors.push(message);
  }
}

function fail(message) {
  errors.push(message);
}

function walk(dir) {
  const entries = [];
  if (!fs.existsSync(dir)) return entries;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) entries.push(...walk(full));
    else if (entry.isFile()) entries.push(full);
  }
  return entries;
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    fail(`${path.relative(root, file)} is not valid JSON: ${error.message}`);
    return null;
  }
}

function pngDimensions(file) {
  const buffer = fs.readFileSync(file);
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (buffer.length < 24 || !buffer.subarray(0, 8).equals(signature)) {
    return null;
  }
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

function resolveDistReference(reference) {
  const clean = reference.split(/[?#]/, 1)[0] ?? '';
  if (/^[a-z][a-z0-9+.-]*:/i.test(clean) || clean.startsWith('//')) {
    return null;
  }
  const normalized = clean.replace(/^\/+/, '');
  const resolved = path.resolve(outDir, normalized);
  const relativeToOut = path.relative(outDir, resolved);
  if (relativeToOut.startsWith('..') || path.isAbsolute(relativeToOut)) {
    return null;
  }
  return resolved;
}

function sameMembers(actual, expected) {
  if (!Array.isArray(actual)) return false;
  const a = [...actual].sort();
  const b = [...expected].sort();
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

const ALLOWED_MANIFEST_KEYS = new Set([
  'manifest_version',
  'name',
  'short_name',
  'version',
  'description',
  'minimum_chrome_version',
  'icons',
  'action',
  'background',
  'side_panel',
  'permissions',
]);

const EXPECTED_PERMISSIONS = ['activeTab', 'scripting', 'storage', 'sidePanel'];
const EXPECTED_ICON_SIZES = ['16', '24', '32', '48', '128'];
const FORBIDDEN_PRODUCTION_MARKERS = ['e2eTabId', 'pixelsync/panel#', 'PIXELSYNC_E2E'];

if (!fs.existsSync(outDir)) {
  console.error(`✖ Build output not found at ${path.relative(root, outDir)}. Run the build first.`);
  process.exit(1);
}

/* -------------------------------------------------------------------------- */
/* Manifest                                                                   */
/* -------------------------------------------------------------------------- */

const manifestPath = path.join(outDir, 'manifest.json');
check(fs.existsSync(manifestPath), 'manifest.json exists');
const manifest = fs.existsSync(manifestPath) ? readJson(manifestPath) : null;

if (manifest !== null) {
  const keys = Object.keys(manifest);
  const unexpectedKeys = keys.filter((key) => !ALLOWED_MANIFEST_KEYS.has(key));
  check(
    unexpectedKeys.length === 0,
    `manifest has no unexpected keys (found: ${unexpectedKeys.join(', ') || 'none'})`,
  );
  check(manifest.manifest_version === 3, 'manifest_version is 3');
  check(manifest.name === 'PixelSync Inspector', 'manifest name is PixelSync Inspector');
  check(manifest.minimum_chrome_version === '116', 'minimum_chrome_version is 116');
  check(
    sameMembers(manifest.permissions, EXPECTED_PERMISSIONS),
    'permissions are exactly activeTab, scripting, storage, sidePanel',
  );
  check(!('host_permissions' in manifest), 'manifest has no host_permissions');
  check(!('optional_host_permissions' in manifest), 'manifest has no optional_host_permissions');
  check(!('optional_permissions' in manifest), 'manifest has no optional_permissions');
  check(!('content_scripts' in manifest), 'manifest has no static content_scripts');
  check(!('web_accessible_resources' in manifest), 'manifest has no web_accessible_resources');
  check(!('externally_connectable' in manifest), 'manifest has no externally_connectable');
  check(
    !('content_security_policy' in manifest),
    'manifest does not loosen the default extension CSP',
  );

  const icons = manifest.icons ?? {};
  check(
    sameMembers(Object.keys(icons), EXPECTED_ICON_SIZES),
    'manifest declares icons 16/24/32/48/128',
  );
  for (const size of EXPECTED_ICON_SIZES) {
    const iconPath = typeof icons[size] === 'string' ? resolveDistReference(icons[size]) : null;
    if (iconPath === null || !fs.existsSync(iconPath)) {
      fail(`icon ${size} exists at ${icons[size] ?? '(missing)'}`);
      continue;
    }
    const dimensions = pngDimensions(iconPath);
    check(
      dimensions !== null &&
        dimensions.width === Number(size) &&
        dimensions.height === Number(size),
      `icon ${size} is a ${size}×${size} PNG`,
    );
  }

  const action = manifest.action ?? {};
  check(!('default_popup' in action), 'action has no popup (side panel only)');
  check(
    typeof action.default_title === 'string' && action.default_title.length > 0,
    'action has a default title',
  );
  const actionIcons = action.default_icon ?? {};
  check(
    sameMembers(Object.keys(actionIcons), EXPECTED_ICON_SIZES),
    'action declares icons 16/24/32/48/128',
  );
  for (const size of EXPECTED_ICON_SIZES) {
    const iconPath =
      typeof actionIcons[size] === 'string' ? resolveDistReference(actionIcons[size]) : null;
    check(iconPath !== null && fs.existsSync(iconPath), `action icon ${size} exists`);
  }

  const background = manifest.background ?? {};
  check(background.type === 'module', 'background service worker is an ES module');
  const workerPath =
    typeof background.service_worker === 'string'
      ? resolveDistReference(background.service_worker)
      : null;
  check(workerPath !== null && fs.existsSync(workerPath), 'background service worker exists');
  if (workerPath !== null && fs.existsSync(workerPath)) {
    const workerCode = fs.readFileSync(workerPath, 'utf8');
    const imports = [
      ...workerCode.matchAll(/(?:import|export)\s+(?:[^'"]*?\sfrom\s+)?['"]([^'"]+)['"]/g),
    ].map((match) => match[1]);
    for (const specifier of imports) {
      if (!specifier.startsWith('.')) {
        fail(`background service worker has an unexpected non-relative import: ${specifier}`);
        continue;
      }
      const resolved = path.resolve(path.dirname(workerPath), specifier);
      check(fs.existsSync(resolved), `background import ${specifier} exists`);
    }
  }

  const sidePanelPath =
    typeof manifest.side_panel?.default_path === 'string'
      ? resolveDistReference(manifest.side_panel.default_path)
      : null;
  check(sidePanelPath !== null && fs.existsSync(sidePanelPath), 'side panel document exists');
  check(
    manifest.side_panel?.default_path === 'sidepanel.html',
    'side panel default_path is sidepanel.html',
  );
}

/* -------------------------------------------------------------------------- */
/* Side panel HTML                                                            */
/* -------------------------------------------------------------------------- */

const htmlPath = path.join(outDir, 'sidepanel.html');
check(fs.existsSync(htmlPath), 'sidepanel.html exists');
if (fs.existsSync(htmlPath)) {
  const html = fs.readFileSync(htmlPath, 'utf8');
  check(html.includes('id="root"'), 'sidepanel.html contains #root');
  check(/<html[^>]*\blang="en"/i.test(html), 'sidepanel.html declares lang="en"');
  check(/<html[^>]*\bdata-theme="dark"/i.test(html), 'sidepanel.html defaults to the dark theme');
  check(
    !/(?:src|href)\s*=\s*["']\s*(?:https?:)?\/\//i.test(html),
    'sidepanel.html has no remote script/style references',
  );
  check(
    !/<script(?![^>]*\bsrc=)[^>]*>[\s\S]*?\S[\s\S]*?<\/script>/i.test(html),
    'sidepanel.html has no inline scripts',
  );

  const tags = [...html.matchAll(/<(script|link)\b([^>]*)>/gi)];
  let scriptCount = 0;
  for (const [, tag, attributes] of tags) {
    const attrMatch = /\b(?:src|href)\s*=\s*["']([^"']+)["']/i.exec(attributes);
    if (attrMatch === null) {
      if (tag.toLowerCase() === 'script') fail('sidepanel.html has a script without src');
      continue;
    }
    const reference = attrMatch[1];
    if (tag.toLowerCase() === 'script') {
      scriptCount += 1;
      check(
        /\btype\s*=\s*["']module["']/i.test(attributes),
        `script ${reference} is type="module"`,
      );
    }
    const resolved = resolveDistReference(reference);
    check(
      resolved !== null && fs.existsSync(resolved),
      `sidepanel asset ${reference} exists locally`,
    );
  }
  check(scriptCount >= 1, 'sidepanel.html loads at least one module script');
}

/* -------------------------------------------------------------------------- */
/* Content script                                                             */
/* -------------------------------------------------------------------------- */

const contentPath = path.join(outDir, 'content.js');
check(fs.existsSync(contentPath), 'content.js exists');
if (fs.existsSync(contentPath)) {
  const contentCode = fs.readFileSync(contentPath, 'utf8');
  check(contentCode.trim().length > 0, 'content.js is not empty');
  try {
    new vm.Script(contentCode, { filename: 'content.js' });
    checks.push('content.js parses as a classic IIFE script (no ESM syntax)');
  } catch (error) {
    fail(`content.js is not a valid classic script: ${error.message}`);
  }
}

/* -------------------------------------------------------------------------- */
/* Brand assets, fonts, remote references, test markers                       */
/* -------------------------------------------------------------------------- */

check(
  fs.existsSync(path.join(outDir, 'brand', 'logo-mark.png')),
  'official dark monogram is bundled',
);
check(
  fs.existsSync(path.join(outDir, 'brand', 'logo-mark-light.png')),
  'official light monogram is bundled',
);

const allFiles = walk(outDir);
const fontFiles = allFiles.filter((file) => file.endsWith('.woff2'));
check(
  fontFiles.length >= 3,
  `self-hosted font files are bundled (${fontFiles.length} woff2 files)`,
);

const textExtensions = new Set(['.js', '.mjs', '.cjs', '.html', '.css', '.json', '.txt']);
for (const file of allFiles) {
  if (!textExtensions.has(path.extname(file))) continue;
  const relativeFile = path.relative(outDir, file).split(path.sep).join('/');
  const text = fs.readFileSync(file, 'utf8');

  for (const marker of FORBIDDEN_PRODUCTION_MARKERS) {
    if (text.includes(marker)) {
      fail(`${relativeFile} contains test-only marker "${marker}"`);
    }
  }

  if (file.endsWith('.css')) {
    // Allow URLs in license comments (e.g. Tailwind's header), but never inside url() or @import.
    if (/url\(\s*["']?\s*(?:https?:)?\/\//i.test(text)) {
      fail(`${relativeFile} references a remote stylesheet or asset`);
    }
    if (/@import\s+(?:url\(\s*)?["']?\s*(?:https?:)?\/\//i.test(text)) {
      fail(`${relativeFile} imports a remote stylesheet`);
    }
    if (/@import\b/i.test(text)) {
      fail(`${relativeFile} still contains an unresolved @import`);
    }
  }

  if (file.endsWith('.js') || file.endsWith('.html')) {
    if (/<script[^>]+src\s*=\s*["']\s*(?:https?:)?\/\//i.test(text)) {
      fail(`${relativeFile} loads a remote script`);
    }
    if (
      /https?:\/\/[^"'\s]+\/(?:[^"'\s]*\.)?(?:js|mjs|css|woff2?)(?:[?#][^"'\s]*)?["']/i.test(text)
    ) {
      fail(`${relativeFile} references a remote script, stylesheet, or font URL`);
    }
  }
}

/* -------------------------------------------------------------------------- */
/* Result                                                                     */
/* -------------------------------------------------------------------------- */

if (errors.length > 0) {
  for (const error of errors) {
    console.error(`✖ ${error}`);
  }
  console.error(`\nDistribution verification failed with ${errors.length} error(s).`);
  process.exit(1);
}

const totalBytes = allFiles.reduce((sum, file) => sum + fs.statSync(file).size, 0);
console.log(
  `Distribution verified: ${path.relative(root, outDir)}/ · ${allFiles.length} files · ${(totalBytes / 1024).toFixed(1)} KiB · ${checks.length} checks passed.`,
);
