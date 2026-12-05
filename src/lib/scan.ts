import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { detect, type compileCatalog } from './detect.ts';
import type { DetectedEntry } from './detected.ts';
import { listRepoFiles } from './git.ts';

export const DEFAULT_CLONE_CACHE = join(tmpdir(), 'awesome-dotfiles-clones');

/** Lists a repo's files (blobless clone, nothing checked out or run) and detects its tools. */
export async function scanRepo(
  url: string,
  tools: ReturnType<typeof compileCatalog>,
  options: { cacheDir?: string; expectedCommit?: string } = {},
): Promise<DetectedEntry> {
  const repo = await listRepoFiles(url, options.cacheDir ?? DEFAULT_CLONE_CACHE, { expectedCommit: options.expectedCommit });
  const detection = await detect(repo, tools);
  return { repo: url, commit: repo.commit, ...detection };
}
