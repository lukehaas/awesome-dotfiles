import { SETUP_FIELDS, type Vocab } from '../schema.ts';
import type { LoadedEntry } from './data.ts';

export const ENTRIES_PLACEHOLDER = '{{entries}}';
export const COUNT_PLACEHOLDER = '{{count}}';

/** Alphabetical by display name, then by slug so the order is always stable. */
export function sortEntries(entries: LoadedEntry[]): LoadedEntry[] {
  const collator = new Intl.Collator('en', { sensitivity: 'base', numeric: true });
  return [...entries].sort(
    (a, b) => collator.compare(a.entry.name, b.entry.name) || a.slug.localeCompare(b.slug, 'en'),
  );
}

/** "GB" -> "🇬🇧" */
export function countryFlag(code: string): string {
  return String.fromCodePoint(...[...code.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
}

/**
 * Escapes text so contributor-supplied names and descriptions render as plain
 * text, never as links, HTML, emphasis or table syntax.
 */
export function escapeMarkdown(text: string): string {
  return text.replace(/[\\`*_{}[\]()<>#+!|~&]/g, (char) => `\\${char}`);
}

/** Link targets are validated https URLs; only characters that would end the link need escaping. */
function escapeLinkTarget(url: string): string {
  return url.replace(/[()<>\s]/g, (char) => encodeURIComponent(char));
}

export function renderEntryLine({ entry }: LoadedEntry, vocab: Vocab): string {
  const flag = entry.country ? `${countryFlag(entry.country)} ` : '';
  const setup = SETUP_FIELDS.flatMap((field) => (entry[field] ?? []).map((value) => vocab[field][value] ?? value));
  const summary = setup.length > 0 ? ` · ${setup.map(escapeMarkdown).join(' · ')}` : '';
  return `- ${flag}[${escapeMarkdown(entry.name)}](${escapeLinkTarget(entry.repo)}) - ${escapeMarkdown(entry.description)}${summary}`;
}

export function renderReadme(template: string, entries: LoadedEntry[], vocab: Vocab): string {
  for (const placeholder of [ENTRIES_PLACEHOLDER, COUNT_PLACEHOLDER]) {
    if (!template.includes(placeholder)) throw new Error(`README template is missing ${placeholder}`);
  }
  const list = sortEntries(entries)
    .map((loaded) => renderEntryLine(loaded, vocab))
    .join('\n');
  return template.replaceAll(COUNT_PLACEHOLDER, String(entries.length)).replace(ENTRIES_PLACEHOLDER, () => list);
}
