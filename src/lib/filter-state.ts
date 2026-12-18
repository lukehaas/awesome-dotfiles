/**
 * Filter logic for setup lists, shared by the browser island and its tests.
 * No DOM here: the island reads cards into `FilterItem`s and applies results.
 *
 * Semantics (website-ux.md section 7):
 * - search: every word must appear in the setup's text (case and accents ignored)
 * - tools: a setup must have all selected tools
 * - os: a setup must run on any of the selected OSes
 *
 * The sort order travels with the state (it's in the URL too) but isn't a filter.
 */
import { DEFAULT_SORT, isSortKey, type SortKey } from './sort.ts';

export interface FilterState {
  q: string;
  tools: string[];
  os: string[];
  sort: SortKey;
}

export interface FilterItem {
  tools: ReadonlySet<string>;
  os: ReadonlySet<string>;
  /** Normalised search text, see normalize(). */
  text: string;
}

export const EMPTY_STATE: FilterState = { q: '', tools: [], os: [], sort: DEFAULT_SORT };

/** Lowercase, accents removed, whitespace collapsed: "Zoë  Doe" -> "zoe doe". */
export function normalize(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function words(q: string): string[] {
  const n = normalize(q);
  return n ? n.split(' ') : [];
}

function matchesText(item: FilterItem, terms: string[]): boolean {
  return terms.every((term) => item.text.includes(term));
}

function matchesTools(item: FilterItem, tools: string[]): boolean {
  return tools.every((tool) => item.tools.has(tool));
}

function matchesOs(item: FilterItem, os: string[]): boolean {
  return os.length === 0 || os.some((o) => item.os.has(o));
}

export function matches(item: FilterItem, state: FilterState): boolean {
  return matchesText(item, words(state.q)) && matchesTools(item, state.tools) && matchesOs(item, state.os);
}

export interface FilterResult {
  /** Per item, in the order given. */
  visible: boolean[];
  shown: number;
  /** For each tool: how many shown setups would remain if it were selected (selected tools: the shown count). */
  toolCounts: Map<string, number>;
  /** For each OS: how many setups match everything else and run on it. */
  osCounts: Map<string, number>;
}

/**
 * Applies a state to a list. Counts say what each control would lead to, so
 * the island can show them and disable the ones that would empty the list.
 */
export function applyFilters(items: FilterItem[], state: FilterState): FilterResult {
  const terms = words(state.q);
  const visible: boolean[] = [];
  const toolCounts = new Map<string, number>();
  const osCounts = new Map<string, number>();
  let shown = 0;

  for (const item of items) {
    const base = matchesText(item, terms) && matchesTools(item, state.tools);
    const show = base && matchesOs(item, state.os);
    visible.push(show);
    if (show) {
      shown++;
      for (const tool of item.tools) toolCounts.set(tool, (toolCounts.get(tool) ?? 0) + 1);
    }
    // OS is "any of", so an OS's count ignores the OS selection itself.
    if (base) for (const os of item.os) osCounts.set(os, (osCounts.get(os) ?? 0) + 1);
  }
  return { visible, shown, toolCounts, osCounts };
}

/**
 * Reads a state from a query string. Values not offered on the page are
 * dropped, so an old or hand-edited link never filters on something invisible.
 */
export function parseState(search: string, allowed: { tools: ReadonlySet<string>; os: ReadonlySet<string> }): FilterState {
  const params = new URLSearchParams(search);
  const unique = (values: string[], ok: ReadonlySet<string>) => [...new Set(values)].filter((v) => ok.has(v));
  const sort = params.get('sort');
  return {
    q: (params.get('q') ?? '').trim(),
    tools: unique(params.getAll('tool'), allowed.tools),
    os: unique(params.getAll('os'), allowed.os),
    sort: isSortKey(sort) ? sort : DEFAULT_SORT,
  };
}

/** Writes a state as a query string ("" when empty; the default sort is left out), keeping any other parameters. */
export function serializeState(state: FilterState, existing = ''): string {
  const params = new URLSearchParams(existing);
  for (const key of ['q', 'tool', 'os', 'sort']) params.delete(key);
  if (state.q.trim()) params.set('q', state.q.trim());
  for (const tool of state.tools) params.append('tool', tool);
  for (const os of state.os) params.append('os', os);
  if (state.sort !== DEFAULT_SORT) params.set('sort', state.sort);
  const query = params.toString();
  return query ? `?${query}` : '';
}

/** No filters (the sort order doesn't count). */
export function isEmpty(state: FilterState): boolean {
  return !state.q.trim() && state.tools.length === 0 && state.os.length === 0;
}

export interface ToolOption {
  slug: string;
  name: string;
}

/** Typed text needs at least this many characters before tools are suggested. */
export const SUGGEST_MIN_LENGTH = 2;

/**
 * Tools whose name matches the search text, offered as filters under the
 * search box. Ranked: exact name, name starts with the text, a word in the
 * name starts with it ("code" -> VS Code), then anywhere ("vim" -> Neovim);
 * within a rank, tools with more setups first. Tools that would leave no
 * setups, or are already selected, aren't suggested.
 */
export function suggestTools(
  query: string,
  options: ToolOption[],
  counts: ReadonlyMap<string, number>,
  selected: readonly string[],
  limit = 5,
): ToolOption[] {
  const q = normalize(query);
  if (q.length < SUGGEST_MIN_LENGTH) return [];
  const rank = (name: string) => {
    const n = normalize(name);
    if (n === q) return 0;
    if (n.startsWith(q)) return 1;
    if (n.split(/[\s\-_.]+/).some((word) => word.startsWith(q))) return 2;
    if (n.includes(q)) return 3;
    return -1;
  };
  return options
    .filter((o) => !selected.includes(o.slug) && (counts.get(o.slug) ?? 0) > 0)
    .map((o) => ({ o, r: rank(o.name) }))
    .filter(({ r }) => r >= 0)
    .sort(
      (a, b) => a.r - b.r || (counts.get(b.o.slug) ?? 0) - (counts.get(a.o.slug) ?? 0) || a.o.name.localeCompare(b.o.name),
    )
    .slice(0, limit)
    .map(({ o }) => o);
}
