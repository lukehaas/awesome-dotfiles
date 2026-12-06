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
  /** Commit that was scanned; unchanged HEAD (and rules) means no rescan is needed. */
  commit: z.string(),
  os: z.array(z.string()),
  tools: z.array(z.string()),
});

export const detectedFileSchema = z.strictObject({
  /** Hash of the detection rules (data/tools.yml and the detector code) that produced these results; new rules mean rescanning everything. */
  rules: z.string(),
  entries: z.record(slugSchema, detectedEntrySchema),
});

export type DetectedEntry = z.infer<typeof detectedEntrySchema>;
export type DetectedFile = z.infer<typeof detectedFileSchema>;

export const EMPTY_DETECTED: DetectedFile = { rules: '', entries: {} };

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
  return `${JSON.stringify({ rules: file.rules, entries }, null, 2)}\n`;
}

/** Fingerprint of everything that decides detection results: the catalog and the detector's source. */
export function rulesHash(...sources: string[]): string {
  const hash = createHash('sha256');
  for (const source of sources) hash.update(`${source.length}:${source}`);
  return hash.digest('hex').slice(0, 16);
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
