/**
 * Pre-publish gate: refuse to publish a package that cannot be installed by others.
 * Runs from `prepublishOnly`, so a failure here aborts `npm publish`.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = process.cwd();
const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const problems = [];
const fail = message => problems.push(message);

const required = (label, value) => {
  if (value === undefined || value === null || value === '') fail(`missing ${label}`);
};

// Identity that must not leak into a public package.
if (!manifest.name) fail('package.json has no name');
if (manifest.name?.startsWith('@local/')) fail('name still uses the @local placeholder scope');
if (manifest.private) fail('"private": true would make npm refuse the publish');
if (!/^\d+\.\d+\.\d+(?:-[\w.]+)?$/.test(manifest.version ?? '')) fail('version is not a semver release');
required('description', manifest.description);
required('license', manifest.license);
if (!existsSync(join(root, 'LICENSE'))) fail('LICENSE file is missing');
if (!manifest.repository?.url || /REPLACE|example\.com|<user>/i.test(manifest.repository.url)) {
  fail('repository.url is missing or still a placeholder');
}
if (!manifest.author) fail('author is missing');
if (!Array.isArray(manifest.keywords) || !manifest.keywords.includes('dsh-plugin')) {
  fail('keywords should include dsh-plugin so the package is findable');
}

// What DSH itself needs to see on a published package.
if (manifest.dsh?.bundle?.patch !== './cordis.patch.yml') fail('dsh.bundle.patch must point at ./cordis.patch.yml');
if (!manifest.dsh?.engines?.dsh) fail('dsh.engines.dsh must declare the supported DSH range');
if (manifest.dsh?.client?.platform !== 'web') fail('dsh.client.platform must be "web"');
for (const [key, target] of Object.entries(manifest.exports ?? {})) {
  if (typeof target !== 'string' || target.includes('*')) continue;
  if (!existsSync(resolve(root, target))) fail(`exports["${key}"] points at missing ${target}`);
}

// Runtime files the install depends on must be inside the published tarball.
const expected = ['index.js', 'client.js', 'cordis.patch.yml', 'locale/en.json', 'locale/zh.json', 'icon.svg', 'LICENSE'];
// npm sets npm_execpath for lifecycle scripts. Reusing its JS entry keeps this run free of a shell;
// a manual `node scripts/prepublish-check.mjs` falls back to the platform launcher.
const npmCli = process.env.npm_execpath;
const packArgs = ['pack', '--dry-run', '--json'];
const pack = JSON.parse(/\.(?:cjs|mjs|js)$/.test(npmCli ?? '')
  ? execFileSync(process.execPath, [npmCli, ...packArgs], { cwd: root, encoding: 'utf8', timeout: 120000 })
  : execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', packArgs, {
    cwd: root, encoding: 'utf8', timeout: 120000, shell: process.platform === 'win32',
  }));
const packed = new Set((pack[0]?.files ?? []).map(file => file.path));
for (const file of expected) if (!packed.has(file)) fail(`${file} would not be published`);
for (const file of packed) if (/^test|\.mjs$/.test(file) && !file.endsWith('client.js')) fail(`unexpected dev file in tarball: ${file}`);

// Icon rules from the plugin display contract: valid, local, bounded.
const icon = readFileSync(join(root, 'icon.svg'));
if (icon.byteLength > 256 * 1024) fail('icon.svg exceeds 256 KiB');
if (/<script|<style|foreignObject|xlink:href="http/i.test(icon.toString('utf8'))) fail('icon.svg must be self-contained artwork');

if (problems.length > 0) {
  console.error('Refusing to publish:');
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exit(1);
}
console.log(`Publish check passed: ${manifest.name}@${manifest.version} (${packed.size} files).`);
