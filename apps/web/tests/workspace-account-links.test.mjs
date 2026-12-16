import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { programDetailHref } from '../src/lib/cloud-programs.ts';

const componentPath = fileURLToPath(new URL('../src/app/workspace/workspace-account.tsx', import.meta.url));

test('programDetailHref builds the static-export detail route with an encoded id', () => {
  assert.equal(programDetailHref('uk-guide'), '/programs/detail/?id=uk-guide');
  assert.equal(programDetailHref('a b/c'), '/programs/detail/?id=a%20b%2Fc');
});

test('bundled workspace links use programDetailHref, not a /programs/<slug>/ path', () => {
  const source = readFileSync(componentPath, 'utf8');
  assert.doesNotMatch(
    source,
    /href:\s*`\/programs\/\$\{program\.slug\}\/`/,
    'bundled links must use programDetailHref(program.slug)',
  );
  assert.match(source, /href:\s*programDetailHref\(program\.slug\)/, 'bundled links must use programDetailHref(program.slug)');
});
