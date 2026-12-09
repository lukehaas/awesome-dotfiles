/**
 * Frozen copies of real repos, so detection can be tested offline and
 * deterministically. Each fixture holds a repo's full file list plus, for the
 * files the detector reads (README, flake.nix), only the lines a content rule
 * matches: enough to reproduce detection, without copying anyone's README.
 *
 * src/test/repos/<slug>.json.gz   one per entry, written by `npm run detect:snapshot`
 * src/test/repos/expected.json    reviewed detection results for every fixture,
 *                                 and a hash of the data/tools.yml they were made with
 */
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { z } from 'zod';
import { CONTENT_PATTERNS, detect, type compileCatalog, type Detection, type DetectInput } from './detect.ts';
import { rulesHash } from './detected.ts';
import type { RepoFiles } from './git.ts';

export const REPO_FIXTURES_DIR = join(import.meta.dirname, '..', 'test', 'repos');
const EXPECTED_FILE = 'expected.json';
const FIXTURE_EXTENSION = '.json.gz';

type CompiledTools = ReturnType<typeof compileCatalog>;

const fixtureSchema = z.strictObject({
  repo: z.string(),
  commit: z.string(),
  files: z.array(z.string()),
  /** Path -> the matching lines of that file. A file the detector read but that matched nothing maps to "". */
  contents: z.record(z.string(), z.string()),
});
export type RepoFixture = z.infer<typeof fixtureSchema>;

const expectedSchema = z.strictObject({
  /** Hash of the data/tools.yml the results were produced with. */
  catalog: z.string(),
  entries: z.record(z.string(), z.strictObject({ os: z.array(z.string()), tools: z.array(z.string()) })),
});
export type Expected = z.infer<typeof expectedSchema>;

export const catalogFingerprint = (catalogSource: string) => rulesHash(catalogSource);

const fixturePath = (dir: string, slug: string) => join(dir, `${slug}${FIXTURE_EXTENSION}`);

/** The detector's view of a fixture. A file it never recorded reads as missing. */
export function fixtureInput(fixture: RepoFixture): DetectInput {
  return { files: fixture.files, readFile: async (path) => fixture.contents[path] ?? null };
}

/** Keeps what detection needs from a live repo: the file list, and the matching lines of every file it reads. */
export async function recordFixture(repo: RepoFiles, url: string, tools: CompiledTools): Promise<RepoFixture> {
  const contents: Record<string, string> = {};
  await detect(
    {
      files: repo.files,
      readFile: async (path) => {
        const text = await repo.readFile(path);
        if (text !== null) contents[path] = keepMatchingLines(text);
        return text;
      },
    },
    tools,
  );
  return { repo: url, commit: repo.commit, files: repo.files, contents };
}

function keepMatchingLines(text: string): string {
  return text
    .split('\n')
    .filter((line) => CONTENT_PATTERNS.some((pattern) => pattern.test(line)))
    .join('\n');
}

export async function readFixture(slug: string, dir = REPO_FIXTURES_DIR): Promise<RepoFixture> {
  return fixtureSchema.parse(JSON.parse(gunzipSync(await readFile(fixturePath(dir, slug))).toString('utf8')));
}

export async function writeFixture(slug: string, fixture: RepoFixture, dir = REPO_FIXTURES_DIR): Promise<void> {
  await mkdir(dir, { recursive: true });
  await writeFile(fixturePath(dir, slug), gzipSync(JSON.stringify(fixture), { level: 9 }));
}

export async function removeFixture(slug: string, dir = REPO_FIXTURES_DIR): Promise<void> {
  await rm(fixturePath(dir, slug), { force: true });
}

export async function listFixtureSlugs(dir = REPO_FIXTURES_DIR): Promise<string[]> {
  const names = await readdir(dir).catch(() => [] as string[]);
  return names
    .filter((name) => name.endsWith(FIXTURE_EXTENSION))
    .map((name) => name.slice(0, -FIXTURE_EXTENSION.length))
    .sort();
}

export async function readExpected(dir = REPO_FIXTURES_DIR): Promise<Expected> {
  const text = await readFile(join(dir, EXPECTED_FILE), 'utf8').catch(() => null);
  return text === null ? { catalog: '', entries: {} } : expectedSchema.parse(JSON.parse(text));
}

/** One line per entry, sorted, so a review diff shows exactly which entries changed. */
export function serializeExpected({ catalog, entries }: Expected): string {
  const lines = Object.keys(entries)
    .sort()
    .map((slug) => `    ${JSON.stringify(slug)}: ${JSON.stringify({ os: entries[slug]!.os, tools: entries[slug]!.tools })}`);
  return `{\n  "catalog": ${JSON.stringify(catalog)},\n  "entries": {\n${lines.join(',\n')}\n  }\n}\n`;
}

export async function writeExpected(expected: Expected, dir = REPO_FIXTURES_DIR): Promise<void> {
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, EXPECTED_FILE), serializeExpected(expected));
}

/** Runs the given rules over every fixture. */
export async function detectFixtures(tools: CompiledTools, dir = REPO_FIXTURES_DIR): Promise<Record<string, Detection>> {
  const results: Record<string, Detection> = {};
  for (const slug of await listFixtureSlugs(dir)) results[slug] = await detect(fixtureInput(await readFixture(slug, dir)), tools);
  return results;
}
