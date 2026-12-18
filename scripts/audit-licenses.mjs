import fs from 'node:fs';

const packageJson = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const lock = JSON.parse(fs.readFileSync('package-lock.json', 'utf8'));
const packages = Object.entries(lock.packages ?? {}).filter(([path]) => path.startsWith('node_modules/'));

const licenseOverrides = new Map([
  // Package metadata omits the SPDX field; version-specific MIT detection: https://security.snyk.io/package/npm/limiter/1.1.5.
  ['limiter@1.1.5', 'MIT'],
]);

const counts = new Map();
const unresolved = [];
const overridden = [];

for (const [path, metadata] of packages) {
  const name = path.slice('node_modules/'.length);
  const version = metadata.version ?? 'unknown';
  const license = metadata.license ?? licenseOverrides.get(`${name}@${version}`);

  if (!license) {
    unresolved.push(`${name}@${version}`);
    continue;
  }

  counts.set(license, (counts.get(license) ?? 0) + 1);
  if (!metadata.license) overridden.push(`${name}@${version}: ${license}`);
}

console.log(`[license audit] Audited ${packages.length} locked dependency packages.`);
console.log('[license audit] SPDX distribution:', Object.fromEntries([...counts].sort(([a], [b]) => a.localeCompare(b))));
if (overridden.length) console.warn('[license audit] Manually verified metadata overrides:', overridden.join(', '));
if (unresolved.length) {
  console.error('[license audit] Unresolved dependency licenses:', unresolved.join(', '));
  process.exitCode = 1;
}

const declaredProjectLicense = packageJson.license ?? (fs.existsSync('LICENSE') ? 'LICENSE file' : null);
if (!declaredProjectLicense) {
  console.warn('[license audit] No project license is declared. The repository owner must choose one before granting reuse rights.');
}
