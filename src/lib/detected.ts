import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { slugSchema, type Entry } from '../schema.ts';
import type { Detection } from './detect.ts';

/** data/detected.json: written by the detect workflow, never by hand. */
export const DETECTED_FILE = 'detected.json';

const detectedEntrySchema = z.strictObject({
  /** Repo URL that was scanned; a changed URL means the entry needs rescanning. */
  repo: z.string(),
  /** Commit that was scanned; unchanged HEAD (and catalog) means no rescan is needed. */
  commit: z.string(),
  os: z.array(z.string()),
  tools: z.array(z.string()),
});

export const detectedFileSchema = z.strictObject({
  /** Hash of data/tools.yml when these results were produced; a new catalog means rescanning everything. */
  catalog: z.string(),
  entries: z.record(slugSchema, detectedEntrySchema),
});

export type DetectedEntry = z.infer<typeof detectedEntrySchema>;
export type DetectedFile = z.infer<typeof detectedFileSchema>;

export const EMPTY_DETECTED: DetectedFile = { catalog: '', entries: {} };

export async function loadDetected(dataDir: string): Promise<DetectedFile> {
  let text: string;
  try {
    text = await readFile(join(dataDir, DETECTED_FILE), 'utf8');
  } catch {
    return EMPTY_DETECTED;
  }
  return detectedFileSchema.parse(JSON.parse(text));
}

/** Stable output (sorted keys) so the bot's commits only show real changes. */
export function serializeDetected(file: DetectedFile): string {
  const entries = Object.fromEntries(Object.keys(file.entries).sort().map((slug) => [slug, file.entries[slug]]));
  return `${JSON.stringify({ catalog: file.catalog, entries }, null, 2)}\n`;
}

export function catalogHash(catalogSource: string): string {
  return createHash('sha256').update(catalogSource).digest('hex').slice(0, 16);
}

/**
 * An entry's final setup: detected tools plus the entry's `tools`, minus its
 * `ignore`. The entry's `os` replaces the detected OS list when set.
 */
export function resolveSetup(entry: Pick<Entry, 'os' | 'tools' | 'ignore'>, detected?: Detection): Detection {
  const tools = new Set([...(detected?.tools ?? []), ...(entry.tools ?? [])]);
  for (const tool of entry.ignore ?? []) tools.delete(tool);
  return { os: [...(entry.os ?? detected?.os ?? [])].sort(), tools: [...tools].sort() };
}
