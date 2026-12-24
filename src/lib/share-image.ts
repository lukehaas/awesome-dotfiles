/**
 * Share images: the picture shown when a page is linked on social sites and in
 * chat apps (og:image). Drawn like the site's cards, as a fetch readout in a
 * pane, and rendered to PNG at build time by src/pages/og/[...image].png.ts.
 *
 * The first half decides what a card says (pure, unit tested); the second half
 * draws it: Satori lays it out as an SVG with text as outlines, so the result
 * doesn't depend on installed fonts, and sharp turns that into a PNG.
 */
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import satori from 'satori';
import sharp from 'sharp';
import { categoryStyle } from './categories.ts';
import { joinList, plural } from './format.ts';
import { GROUP_COLOURS, PALETTE } from './palette.ts';
import { CATEGORY_ORDER, fetchRows, topTools, type SiteData, type SiteOs, type SiteTool } from './site-data.ts';

/** The size every major site accepts for a large preview (1.91:1). */
export const SHARE_IMAGE = { width: 1200, height: 630 } as const;

/** Readout rows that fit under the heading. */
const MAX_ROWS = 5;
/** Characters that fit in a row's value column. */
const ROW_CHARS = 40;
/** The most used tools considered for a card's rows, so rare ones don't show. */
const CARD_TOOLS = 16;

export interface ShareRow {
  label: string;
  colour: string;
  value: string;
}

export interface ShareCard {
  /** Served path, e.g. "/og/tools/neovim.png". */
  path: string;
  /** Set into the pane's top border, e.g. "~/tools/neovim". */
  crumb: string;
  /** On the right of the border, e.g. "36 setups". */
  meta: string;
  heading: string;
  rows: ShareRow[];
  /** Text alternative (og:image:alt). */
  alt: string;
}

/** Joins names with commas, dropping the ones that don't fit. Always keeps the first. */
export function fitNames(names: string[], maxChars = ROW_CHARS): string {
  let line = names[0] ?? '';
  for (const name of names.slice(1)) {
    if (line.length + name.length + 2 > maxChars) break;
    line += `, ${name}`;
  }
  return line;
}

function toolRow(data: SiteData, category: string, tools: string[]): ShareRow {
  const { label, group } = categoryStyle(category);
  return {
    label,
    colour: PALETTE[GROUP_COLOURS[group]],
    value: fitNames(tools.map((slug) => data.tools.get(slug)?.name ?? slug)),
  };
}

/** Tools grouped into rows by category, in the site's category order. Rows that say nothing ("Git  Git") are left out. */
function toolRows(data: SiteData, tools: string[]): ShareRow[] {
  const { shown, more } = fetchRows({ tools }, data.tools);
  const rank = (category: string) => (CATEGORY_ORDER as readonly string[]).indexOf(category);
  return [...shown, ...more]
    .sort((a, b) => rank(a.category) - rank(b.category))
    .map((row) => toolRow(data, row.category, row.tools))
    .filter((row) => row.value !== row.label);
}

/** The home page's card, also used by every page without its own. */
export function siteCard(data: SiteData): ShareCard {
  const setups = plural(data.entries.length, 'setup');
  const rows = data.categories.slice(0, MAX_ROWS).map((category) => toolRow(data, category.slug, category.tools));
  return {
    path: '/og/site.png',
    crumb: '~',
    meta: setups,
    heading: 'A list of awesome dotfiles repos',
    rows,
    alt: `dotfiles.computer: a list of awesome dotfiles repos. ${setups} to browse by tool and operating system.`,
  };
}

export function toolCard(data: SiteData, tool: SiteTool): ShareCard {
  const setups = plural(tool.count, 'setup');
  const osNames = tool.os.map(({ slug }) => data.os.get(slug)?.name ?? slug);
  const rows: ShareRow[] = osNames.length > 0 ? [{ label: 'OS', colour: PALETTE.mauve, value: fitNames(osNames) }] : [];
  rows.push(...toolRows(data, topTools(data, { tool: tool.slug }, CARD_TOOLS).map(({ slug }) => slug)));
  const paired = tool.related.slice(0, 3).map(({ slug }) => data.tools.get(slug)?.name ?? slug);
  return {
    path: `/og/tools/${tool.slug}.png`,
    crumb: `~/tools/${tool.slug}`,
    meta: setups,
    heading: `${tool.name} dotfiles`,
    rows: rows.slice(0, MAX_ROWS),
    alt: `${tool.name} dotfiles on dotfiles.computer: ${setups}${paired.length > 0 ? `, used with ${joinList(paired)}` : ''}.`,
  };
}

export function osCard(data: SiteData, os: SiteOs): ShareCard {
  const setups = plural(os.count, 'setup');
  const tools = topTools(data, { os: os.slug }, CARD_TOOLS).map(({ slug }) => slug);
  const popular = tools.slice(0, 3).map((slug) => data.tools.get(slug)?.name ?? slug);
  return {
    path: `/og/os/${os.slug}.png`,
    crumb: `~/os/${os.slug}`,
    meta: setups,
    heading: `${os.name} dotfiles`,
    rows: toolRows(data, tools).slice(0, MAX_ROWS),
    alt: `${os.name} dotfiles on dotfiles.computer: ${setups}${popular.length > 0 ? `, often with ${joinList(popular)}` : ''}.`,
  };
}

/** One card per image the site serves. */
export function allCards(data: SiteData): ShareCard[] {
  return [
    siteCard(data),
    ...[...data.tools.values()].map((tool) => toolCard(data, tool)),
    ...[...data.os.values()].map((os) => osCard(data, os)),
  ];
}

// Drawing

type Style = Record<string, string | number>;
interface Node {
  type: string;
  props: Record<string, unknown>;
}

/** An element for Satori, which takes React-shaped objects; every box is a flex box. */
const box = (style: Style, ...children: (Node | string)[]): Node => ({
  type: 'div',
  props: { style: { display: 'flex', ...style }, children },
});

/** The prompt glyph, drawn: neither font has ❯ in its latin files. */
const chevron = (size: number): Node => ({
  type: 'svg',
  props: {
    width: size * 0.5,
    height: size * 0.72,
    viewBox: '0 0 10 14',
    children: {
      type: 'path',
      props: { d: 'M2 2l5.5 5L2 12', fill: 'none', stroke: PALETTE.mauve, 'stroke-width': 2.6 },
    },
  },
});

const PANE_WIDTH = SHARE_IMAGE.width - 2 * 56;
const PANE_PADDING = 48;

/** Departure Mono is drawn on an 11px grid, so its sizes are multiples of 11px. */
const HEADING_SIZES = [88, 77, 66, 55, 44];
/** Departure Mono's character width, in ems. */
const DISPLAY_CHAR = 7 / 11;

/** The largest heading size that fits on one line, with the prompt and cursor. */
export function headingSize(heading: string): number {
  const room = PANE_WIDTH - 2 * PANE_PADDING;
  return HEADING_SIZES.find((size) => (heading.length + 2.5) * DISPLAY_CHAR * size <= room) ?? HEADING_SIZES.at(-1)!;
}

function draw(card: ShareCard): Node {
  const size = headingSize(card.heading);
  // Text set into the pane's border: its background hides the line behind it,
  // split between the page colour and the pane fill like .pane-title.
  const inBorder = (side: 'left' | 'right', colour: string, text: string) =>
    box(
      {
        position: 'absolute',
        top: -20,
        [side]: PANE_PADDING - 14,
        height: 40,
        alignItems: 'center',
        padding: '0 14px',
        backgroundImage: `linear-gradient(to bottom, ${PALETTE.mantle} 50%, ${PALETTE.base} 50%)`,
        color: colour,
        fontSize: 26,
      },
      text,
    );

  return box(
    {
      flexDirection: 'column',
      width: '100%',
      height: '100%',
      background: PALETTE.mantle,
      color: PALETTE.text,
      fontFamily: 'Monaspace Argon',
    },
    // The status bar.
    box(
      { height: 64, background: PALETTE.crust, borderBottom: `2px solid ${PALETTE.surface0}` },
      box(
        {
          alignItems: 'center',
          padding: '0 28px',
          background: PALETTE.mauve,
          color: PALETTE.crust,
          fontFamily: 'Departure Mono',
          fontSize: 33,
        },
        'dotfiles.computer',
      ),
    ),
    // The pane.
    box(
      {
        position: 'relative',
        flex: 1,
        flexDirection: 'column',
        justifyContent: 'center',
        margin: '52px 56px 48px',
        padding: `0 ${PANE_PADDING}px`,
        border: `2px solid ${PALETTE.surface1}`,
        borderRadius: 8,
        background: PALETTE.base,
      },
      inBorder('left', PALETTE.blue, card.crumb),
      inBorder('right', PALETTE.subtext0, card.meta),
      box(
        { alignItems: 'center', fontFamily: 'Departure Mono', fontSize: size, lineHeight: 1.2, whiteSpace: 'nowrap' },
        chevron(size),
        box({ marginLeft: size * 0.3 }, card.heading),
        box({ width: size * 0.4, height: size * 0.8, marginLeft: size * 0.2, background: PALETTE.overlay2 }),
      ),
      box(
        { flexDirection: 'column', marginTop: 32 },
        ...card.rows.map(({ label, colour, value }) =>
          box(
            { fontSize: 32, lineHeight: 1.5, whiteSpace: 'nowrap' },
            box({ width: 240, color: colour, fontWeight: 700 }, label),
            box({}, value),
          ),
        ),
      ),
    ),
  );
}

type Fonts = Parameters<typeof satori>[1]['fonts'];
let fonts: Promise<Fonts> | undefined;

/** The site's fonts as WOFF files (Satori can't read the WOFF2 files the site serves). */
function loadFonts(): Promise<Fonts> {
  const require = createRequire(resolve('package.json'));
  const load = async (name: string, file: string, weight: 400 | 700) => ({
    name,
    weight,
    style: 'normal' as const,
    data: await readFile(require.resolve(`@fontsource/${file}-latin-${weight}-normal.woff`)),
  });
  fonts ??= Promise.all([
    load('Departure Mono', 'departure-mono/files/departure-mono', 400),
    load('Monaspace Argon', 'monaspace-argon/files/monaspace-argon', 400),
    load('Monaspace Argon', 'monaspace-argon/files/monaspace-argon', 700),
  ]);
  return fonts;
}

/** Renders a card to a PNG (a colour palette keeps it small: the cards are flat colour). */
export async function renderCard(card: ShareCard): Promise<Buffer> {
  const svg = await satori(draw(card) as Parameters<typeof satori>[0], { ...SHARE_IMAGE, fonts: await loadFonts() });
  return sharp(Buffer.from(svg)).png({ palette: true, compressionLevel: 9 }).toBuffer();
}
