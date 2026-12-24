import assert from 'node:assert/strict';
import { test } from 'node:test';
import sharp from 'sharp';
import { allCards, fitNames, headingSize, renderCard, SHARE_IMAGE, toolCard } from './share-image.ts';
import { loadSiteData, topTools } from './site-data.ts';

const data = await loadSiteData(undefined, { verifyAvatars: false });

test('fitNames drops the names that do not fit, and always keeps the first', () => {
  assert.equal(fitNames(['Zsh', 'Bash', 'fish'], 20), 'Zsh, Bash, fish');
  assert.equal(fitNames(['Zsh', 'Bash', 'fish'], 9), 'Zsh, Bash');
  assert.equal(fitNames(['Karabiner-Elements', 'Zsh'], 5), 'Karabiner-Elements');
  assert.equal(fitNames([]), '');
});

test('headings shrink to fit on one line', () => {
  assert.equal(headingSize('Git dotfiles'), 88);
  assert.ok(headingSize('A list of awesome dotfiles repos') < 88);
});

test('every tool and OS page has its own card, with a unique path', () => {
  const cards = allCards(data);
  assert.equal(cards.length, 1 + data.tools.size + data.os.size);
  assert.equal(new Set(cards.map((c) => c.path)).size, cards.length);
  for (const card of cards) {
    assert.match(card.path, /^\/og\/[a-z0-9/-]+\.png$/);
    assert.ok(card.rows.length <= 5, `${card.path}: too many rows`);
    for (const row of card.rows) {
      assert.ok(row.value.length <= 40, `${card.path}: "${row.value}" is too long`);
      assert.notEqual(row.value, row.label, `${card.path}: row says nothing`);
    }
  }
});

test("a tool's card doesn't list the tool itself as used with it", () => {
  const neovim = data.tools.get('neovim');
  assert.ok(neovim);
  assert.ok(!topTools(data, { tool: 'neovim' }, 1000).some(({ slug }) => slug === 'neovim'));
  const names = toolCard(data, neovim).rows.flatMap((row) => row.value.split(', '));
  assert.ok(!names.includes('Neovim'));
});

test('cards render to a PNG of the right size', async () => {
  const [card] = allCards(data);
  assert.ok(card);
  const { format, width, height } = await sharp(await renderCard(card)).metadata();
  assert.deepEqual({ format, width, height }, { format: 'png', ...SHARE_IMAGE });
});
