import test from 'node:test';
import assert from 'node:assert/strict';
import { rewriteLinks, externalRedirect } from '../integrations/external-links.mjs';
import { parse } from 'parse5';

function anchor(html) {
  let found;
  function walk(n) { if (n.tagName === 'a') found = Object.fromEntries(n.attrs.map(a => [a.name, a.value])); for (const c of n.childNodes || []) walk(c); }
  walk(parse(html)); return found;
}
const site = 'https://kushs.org';
for (const href of ['https://github.com/kush2shah', '//example.org/test', '/cc', '/projects/app/privacy-policy/']) {
  test(`new tab: ${href}`, () => {
    const a = anchor(rewriteLinks(`<a href="${href}" rel="nofollow">Go</a>`, site, new Set(['/cc', '/projects/app/privacy-policy'])));
    assert.equal(a.target, '_blank');
    assert.equal(a.rel, 'nofollow noopener noreferrer');
  });
}
for (const href of ['/', '/photos/', '#main', 'https://kushs.org/about/', 'mailto:hello@example.org', 'tel:+1234567']) {
  test(`preserve behavior: ${href}`, () => assert.equal(anchor(rewriteLinks(`<a href="${href}">Go</a>`, site)).target, undefined));
}
test('preserve download behavior', () => assert.equal(anchor(rewriteLinks('<a href="https://example.org/file" download>Download</a>', site)).target, undefined));
test('page-relative legal link opens separately', () => {
  const html = rewriteLinks('<a href="privacy-policy/">Privacy</a>', site, new Set(['/projects/app/privacy-policy']), site + '/projects/app/');
  assert.equal(anchor(html).target, '_blank');
});
test('idempotent and preserves existing rel tokens', () => {
  const html = '<a href="https://example.org" target="_blank" rel="noopener sponsored">Go</a>';
  const once = rewriteLinks(html, site);
  assert.equal(rewriteLinks(once, site), once);
  assert.equal(anchor(once).rel, 'noopener sponsored noreferrer');
});
test('detect static off-site redirect, ignore internal refresh', () => {
  assert.equal(externalRedirect('<meta http-equiv="refresh" content="0;url=https://example.org">', site), true);
  assert.equal(externalRedirect('<meta http-equiv="refresh" content="0;url=/photos/">', site), false);
});
