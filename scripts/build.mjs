import assert from 'node:assert/strict';
import { cp, lstat, mkdir, readFile, readdir, realpath, rm } from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { countries } from '../src/data/countries.js';

const root = await realpath(fileURLToPath(new URL('../', import.meta.url)));
const output = path.resolve(root, 'dist');
const regions = new Set(['Africa', 'Asia', 'Europe', 'North America', 'South America', 'Oceania']);

// Delete only this project's literal dist directory; reject a redirected target.
assert.equal(path.dirname(output), root, 'Build output must stay inside the project.');
assert.equal(path.basename(output), 'dist', 'Unexpected build output directory.');
const existingOutput = await lstat(output).catch(error => {
  if (error.code === 'ENOENT') return null;
  throw error;
});
assert(!existingOutput?.isSymbolicLink(), 'Refusing to replace a linked dist directory.');
assert(!existingOutput || existingOutput.isDirectory(), 'dist must be a directory.');

assert.equal(countries.length, 197, 'The full quiz must contain 197 countries.');
assert.equal(new Set(countries.map(country => country.code)).size, 197, 'Country codes must be unique.');
assert.equal(new Set(countries.map(country => country.name)).size, 197, 'Country names must be unique.');

for (const country of countries) {
  assert.match(country.code, /^[a-z]{2}$/, 'Country codes must be two lowercase letters.');
  assert.equal(typeof country.name, 'string');
  assert(country.name.trim(), `Missing name for ${country.code}.`);
  assert(Array.isArray(country.aliases) && country.aliases.every(alias => typeof alias === 'string' && alias.trim()), `Invalid aliases for ${country.name}.`);
  assert(regions.has(country.region), `Invalid region for ${country.name}.`);
  const artwork = await readFile(path.join(root, 'public', 'flags', `${country.code}.svg`), 'utf8');
  assert(artwork.includes('<svg'), `Invalid or missing SVG flag for ${country.name}.`);
}

async function sourceFiles(directory) {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const filename = path.join(directory, entry.name);
    assert(!entry.isSymbolicLink(), `Build sources must not contain links: ${filename}`);
    if (entry.isDirectory()) files.push(...await sourceFiles(filename));
    else if (entry.isFile()) files.push(filename);
  }
  return files;
}

const files = [...await sourceFiles(path.join(root, 'src')), ...await sourceFiles(path.join(root, 'public'))];
await readFile(path.join(root, 'index.html'), 'utf8');
assert(files.includes(path.join(root, 'src', 'main.js')), 'Missing game entry point src/main.js.');
for (const filename of files.filter(file => /\.[cm]?js$/.test(file))) {
  const checked = spawnSync(process.execPath, ['--check', filename], { encoding: 'utf8' });
  if (checked.status !== 0) throw new Error(checked.stderr || checked.error?.message || `Syntax check failed: ${filename}`);
}

await rm(output, { recursive: true, force: true });
await mkdir(output);
await cp(path.join(root, 'index.html'), path.join(output, 'index.html'));
await cp(path.join(root, 'src'), path.join(output, 'src'), { recursive: true });
for (const entry of await readdir(path.join(root, 'public'))) {
  await cp(path.join(root, 'public', entry), path.join(output, entry), { recursive: true });
}
console.log(`Built ${countries.length} flags and the game into ${output}`);
