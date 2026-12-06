import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('web portal includes landmarks, live regions, visible focus, and reduced motion', () => {
  const layout = fs.readFileSync('apps/web/src/app/layout.tsx', 'utf8');
  const page = fs.readFileSync('apps/web/src/app/page.tsx', 'utf8');
  const checker = fs.readFileSync('apps/web/src/app/programs/[slug]/eligibility-check.tsx', 'utf8');
  const css = fs.readFileSync('apps/web/src/app/globals.css', 'utf8');

  assert.match(layout, /<html lang="en">/);
  assert.match(page, /<main\b/);
  assert.match(layout, /href="#main"/);
  assert.match(checker, /aria-live="polite"/);
  assert.match(css, /:focus-visible/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
});
