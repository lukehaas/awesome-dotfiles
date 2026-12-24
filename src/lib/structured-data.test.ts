import assert from 'node:assert/strict';
import { test } from 'node:test';
import { entriesWith, loadSiteData } from './site-data.ts';
import { listPageData, serializeJsonLd, websiteData } from './structured-data.ts';

const data = await loadSiteData(undefined, { verifyAvatars: false });

test('the home page names the site', () => {
  const site = websiteData('A list.');
  assert.equal(site['@type'], 'WebSite');
  assert.equal(site.name, 'dotfiles.computer');
  assert.equal(site.url, 'https://dotfiles.computer/');
});

test('list pages: breadcrumb and setups, numbered from 1 in page order', () => {
  const entries = entriesWith(data, { tool: 'neovim' });
  const page = listPageData(data, {
    name: 'Neovim dotfiles',
    crumbs: [
      { name: 'All setups', path: '/' },
      { name: 'Neovim', path: '/tools/neovim' },
    ],
    entries,
  });
  const [crumbs, list] = page['@graph'] as { '@type': string; itemListElement: { position: number; item: unknown }[] }[];
  assert.ok(crumbs && list);
  assert.deepEqual(crumbs.itemListElement.map(({ position, item }) => [position, item]), [
    [1, 'https://dotfiles.computer/'],
    [2, 'https://dotfiles.computer/tools/neovim'],
  ]);
  assert.deepEqual(list.itemListElement.map(({ position }) => position), entries.map((_, i) => i + 1));
  const first = list.itemListElement[0]?.item as { codeRepository: string; keywords: string[] };
  assert.equal(first.codeRepository, entries[0]?.repo);
  assert.ok(first.keywords.includes('Neovim'));
});

test('text in an entry cannot close the script tag', () => {
  const json = serializeJsonLd({ name: '</script><script>alert(1)</script>' });
  assert.ok(!json.includes('<'));
  assert.deepEqual(JSON.parse(json), { name: '</script><script>alert(1)</script>' });
});
