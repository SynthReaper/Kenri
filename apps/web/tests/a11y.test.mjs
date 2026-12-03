import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('web portal includes WCAG 2.2 AA landmarks, live region, focus-visible, and reduced-motion', () => {
  const layout = fs.readFileSync('apps/web/src/app/layout.tsx', 'utf8');
  const page = fs.readFileSync('apps/web/src/app/page.tsx', 'utf8');
  const css = fs.readFileSync('apps/web/src/app/globals.css', 'utf8');

  assert.match(layout, /<html lang="en">/);
  assert.match(page, /<main\b/);
  assert.match(page, /aria-live="polite"/);
  assert.match(css, /:focus-visible/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
});
