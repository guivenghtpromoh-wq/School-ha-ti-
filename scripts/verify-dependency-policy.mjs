import fs from 'node:fs';

const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const lock = JSON.parse(fs.readFileSync('package-lock.json', 'utf8'));

const expected = [
  ['firebase-admin', pkg.dependencies?.['firebase-admin'], lock.packages?.['node_modules/firebase-admin']?.version, '^14.7.0', '14.7.0'],
  ['drizzle-kit', pkg.devDependencies?.['drizzle-kit'], lock.packages?.['node_modules/drizzle-kit']?.version, '^0.31.11', '0.31.11'],
  ['@esbuild-kit/core-utils/esbuild', pkg.overrides?.['@esbuild-kit/core-utils']?.esbuild, lock.packages?.['node_modules/@esbuild-kit/core-utils/node_modules/esbuild']?.version, '0.25.12', '0.25.12'],
];

for (const [name, declared, installed, expectedDeclaration, expectedVersion] of expected) {
  if (declared !== expectedDeclaration || installed !== expectedVersion) {
    throw new Error(`${name} mismatch: package=${declared ?? 'missing'}, lock=${installed ?? 'missing'}; expected ${expectedDeclaration} / ${expectedVersion}`);
  }
  console.log(`[dependency policy] ${name}: ${installed}`);
}
