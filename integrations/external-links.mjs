import { parse, serialize } from 'parse5';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

function walk(node, fn) {
  fn(node);
  for (const child of node.childNodes || []) walk(child, fn);
}
const attr = (node, name) => node.attrs?.find(a => a.name === name)?.value;
function setAttr(node, name, value) {
  const existing = node.attrs.find(a => a.name === name);
  if (existing) existing.value = value;
  else node.attrs.push({ name, value });
}
function offsite(href, site) {
  try {
    const url = new URL(href, site);
    return ['http:', 'https:'].includes(url.protocol) && url.origin !== new URL(site).origin;
  } catch { return false; }
}

export function externalRedirect(html, site) {
  let external = false;
  walk(parse(html), node => {
    if (node.tagName !== 'meta' || attr(node, 'http-equiv')?.toLowerCase() !== 'refresh') return;
    const target = attr(node, 'content')?.match(/;\s*url\s*=\s*["']?([^"']+)/i)?.[1]?.trim();
    if (target && offsite(target, site)) external = true;
  });
  return external;
}

export function rewriteLinks(html, site, redirectPaths = new Set(), pageUrl = site) {
  const document = parse(html);
  walk(document, node => {
    if (node.tagName !== 'a' || attr(node, 'download') !== undefined) return;
    const href = attr(node, 'href');
    if (!href) return;
    let redirected = false;
    try {
      const url = new URL(href, pageUrl);
      redirected = url.origin === new URL(site).origin && redirectPaths.has(url.pathname.replace(/\/$/, ''));
    } catch { return; }
    if (!offsite(href, site) && !redirected) return;
    setAttr(node, 'target', '_blank');
    const rel = new Set((attr(node, 'rel') || '').split(/\s+/).filter(Boolean));
    rel.add('noopener'); rel.add('noreferrer');
    setAttr(node, 'rel', [...rel].join(' '));
  });
  return serialize(document);
}

// Transform generated HTML, so template links and Markdown links behave the
// same way, even without client-side JavaScript. Discover redirects from the
// built files rather than maintaining a second list of short and legal URLs.
export default function externalLinks() {
  let site;
  return {
    name: 'external-links-new-tabs',
    hooks: {
      'astro:config:done': ({ config }) => { site = config.site; },
      'astro:build:done': async ({ dir }) => {
        const root = fileURLToPath(dir);
        const entries = await readdir(root, { recursive: true, withFileTypes: true });
        const documents = await Promise.all(entries.filter(e => e.isFile() && e.name.endsWith('.html')).map(async e => {
          const filename = path.join(e.parentPath, e.name);
          return { filename, html: await readFile(filename, 'utf8') };
        }));
        const redirects = new Set();
        for (const { filename, html } of documents) {
          if (!externalRedirect(html, site)) continue;
          let route = '/' + path.relative(root, filename).split(path.sep).join('/').replace(/(?:\/)?index\.html$/, '').replace(/\.html$/, '');
          redirects.add(route.replace(/\/$/, ''));
        }
        await Promise.all(documents.map(({ filename, html }) => {
          const route = path.relative(root, filename).split(path.sep).join('/').replace(/index\.html$/, '');
          return writeFile(filename, rewriteLinks(html, site, redirects, new URL(route, site)));
        }));
      },
    },
  };
}
