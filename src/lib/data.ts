import { lstat, readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseDocument } from 'yaml';
import type { z } from 'zod';
import { catalogSchema, createEntrySchema, slugSchema, type Catalog, type Entry } from '../schema.ts';
import { normalizeRepoUrl } from './repo.ts';

/** A problem in one data file. `file` is always shown relative to the repo root, e.g. "data/dotfiles/luke.yml". */
export interface Problem {
  file: string;
  message: string;
}

export interface LoadedEntry {
  slug: string;
  file: string;
  /** Raw file contents, used to detect which entries a PR changed. */
  source: string;
  entry: Entry;
}

export interface Dataset {
  catalog: Catalog | null;
  entries: LoadedEntry[];
  problems: Problem[];
}

export const DOTFILES_DIR = 'dotfiles';
export const CATALOG_FILE = 'tools.yml';
export const ENTRY_EXTENSION = '.yml';

/** Entry files are a few hundred bytes; anything far bigger is a mistake or abuse. */
const MAX_FILE_BYTES = 16 * 1024;
const MAX_CATALOG_BYTES = 512 * 1024;

const label = (...parts: string[]) => ['data', ...parts].join('/');

/**
 * Loads and validates everything under a data directory.
 *
 * Never throws for bad contributor data: every problem is collected and
 * returned, so CI can report all of them at once. Only a missing or unsafe
 * data directory itself throws.
 *
 * The directory may come from an untrusted pull request, so files are only
 * ever read and parsed as YAML, never executed, and symlinks are refused
 * (they could point outside the checkout).
 */
export async function loadDataset(dataDir: string): Promise<Dataset> {
  await assertRealDirectory(dataDir);
  const problems: Problem[] = [];

  const catalogFile = label(CATALOG_FILE);
  const catalogRaw = await readDataFile(join(dataDir, CATALOG_FILE), catalogFile, problems, MAX_CATALOG_BYTES);
  if (catalogRaw === null) return { catalog: null, entries: [], problems };

  const catalogParsed = catalogSchema.safeParse(catalogRaw.data);
  if (!catalogParsed.success) {
    problems.push(...issuesToProblems(catalogFile, catalogParsed.error));
    return { catalog: null, entries: [], problems };
  }
  const catalog = catalogParsed.data;
  const entrySchema = createEntrySchema(catalog);

  const dotfilesDir = join(dataDir, DOTFILES_DIR);
  await assertRealDirectory(dotfilesDir);
  const dirents = (await readdir(dotfilesDir, { withFileTypes: true })).sort((a, b) =>
    a.name.localeCompare(b.name, 'en'),
  );

  const entries: LoadedEntry[] = [];
  for (const dirent of dirents) {
    const file = label(DOTFILES_DIR, dirent.name);

    if (!dirent.isFile()) {
      problems.push({ file, message: 'must be a regular file (no folders or symlinks)' });
      continue;
    }
    if (!dirent.name.endsWith(ENTRY_EXTENSION)) {
      problems.push({ file, message: `entry files must use the "${ENTRY_EXTENSION}" extension` });
      continue;
    }

    const slug = dirent.name.slice(0, -ENTRY_EXTENSION.length);
    if (!slugSchema.safeParse(slug).success) {
      problems.push({
        file,
        message: 'filename must be lowercase letters, digits and single hyphens, e.g. "jane-doe.yml"',
      });
      continue;
    }

    const raw = await readDataFile(join(dotfilesDir, dirent.name), file, problems);
    if (raw === null) continue;

    const parsed = entrySchema.safeParse(raw.data);
    if (!parsed.success) {
      problems.push(...issuesToProblems(file, parsed.error));
      continue;
    }
    entries.push({ slug, file, source: raw.source, entry: parsed.data });
  }

  problems.push(...findDuplicateRepos(entries));
  return { catalog, entries, problems };
}

/** Each repository may appear only once in the whole list. */
export function findDuplicateRepos(entries: LoadedEntry[]): Problem[] {
  const byRepo = new Map<string, LoadedEntry[]>();
  for (const loaded of entries) {
    const key = normalizeRepoUrl(loaded.entry.repo);
    byRepo.set(key, [...(byRepo.get(key) ?? []), loaded]);
  }

  const problems: Problem[] = [];
  for (const group of byRepo.values()) {
    if (group.length < 2) continue;
    for (const loaded of group) {
      const others = group.filter((other) => other !== loaded).map((other) => other.file);
      problems.push({
        file: loaded.file,
        message: `repo: this repository is already listed in ${others.join(', ')}`,
      });
    }
  }
  return problems;
}

async function assertRealDirectory(path: string): Promise<void> {
  const stats = await lstat(path);
  if (stats.isSymbolicLink() || !stats.isDirectory()) {
    throw new Error(`${path} must be a real directory (not a symlink)`);
  }
}

/** Reads and parses one YAML file. Returns null (and records a problem) if it can't be used. */
async function readDataFile(
  path: string,
  file: string,
  problems: Problem[],
  maxBytes = MAX_FILE_BYTES,
): Promise<{ source: string; data: unknown } | null> {
  let stats;
  try {
    stats = await lstat(path);
  } catch {
    problems.push({ file, message: 'file is missing' });
    return null;
  }
  if (!stats.isFile()) {
    problems.push({ file, message: 'must be a regular file (no folders or symlinks)' });
    return null;
  }
  if (stats.size > maxBytes) {
    problems.push({ file, message: `file is too large (max ${maxBytes / 1024} KB)` });
    return null;
  }

  const source = await readFile(path, 'utf8');
  const doc = parseDocument(source, { uniqueKeys: true, prettyErrors: true });
  const yamlErrors = [...doc.errors, ...doc.warnings];
  if (yamlErrors.length > 0) {
    for (const error of yamlErrors) problems.push({ file, message: `invalid YAML: ${error.message}` });
    return null;
  }

  try {
    // Aliases are never needed in data files and are an expansion-attack vector.
    return { source, data: doc.toJS({ maxAliasCount: 0 }) };
  } catch {
    problems.push({ file, message: 'invalid YAML: anchors and aliases (&, *) are not allowed' });
    return null;
  }
}

function issuesToProblems(file: string, error: z.ZodError): Problem[] {
  return error.issues.map((issue) => {
    const path = issue.path.join('.');
    let message = issue.message;
    if (issue.code === 'invalid_type' && message.endsWith('received undefined')) {
      message = 'is required';
    } else if (issue.code === 'unrecognized_keys') {
      message = `${message}. See CONTRIBUTING.md for the allowed fields`;
    }
    return { file, message: path ? `${path}: ${message}` : message };
  });
}
