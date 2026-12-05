import { execFile } from 'node:child_process';
import { access, mkdir, rm } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

/** Never prompt for credentials, never run hooks, never touch the user's config. */
const GIT_ENV = { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_CONFIG_NOSYSTEM: '1' };
const GIT_SAFE = ['-c', 'core.hooksPath=/dev/null', '-c', 'protocol.file.allow=never'];

export interface RepoFiles {
  /** The commit that was listed. */
  commit: string;
  files: string[];
  readFile: (path: string) => Promise<string | null>;
}

/** The commit a remote's default branch points to, without cloning. */
export async function remoteHead(url: string, timeoutMs = 30_000): Promise<string> {
  const { stdout } = await run('git', [...GIT_SAFE, 'ls-remote', '--', url, 'HEAD'], { env: GIT_ENV, timeout: timeoutMs });
  const commit = stdout.split(/\s/)[0];
  if (!commit || !/^[0-9a-f]{40,64}$/.test(commit)) throw new Error(`could not read HEAD of ${url}`);
  return commit;
}

/**
 * Lists every file in a repo's default branch without checking it out.
 *
 * Uses a shallow, blobless clone: only the commit and tree are downloaded, and
 * a file's contents are fetched only if readFile is called for it. Works with
 * any git host. Nothing from the repo is ever written to a working tree or run.
 */
export async function listRepoFiles(
  url: string,
  cacheDir: string,
  options: { expectedCommit?: string; timeoutMs?: number } = {},
): Promise<RepoFiles> {
  const { expectedCommit, timeoutMs = 120_000 } = options;
  const dir = join(cacheDir, createHash('sha256').update(url).digest('hex').slice(0, 16));
  const git = (...args: string[]) =>
    run('git', [...GIT_SAFE, '-C', dir, ...args], { env: GIT_ENV, timeout: timeoutMs, maxBuffer: 64 * 1024 * 1024 });

  let exists = await access(join(dir, 'HEAD')).then(() => true, () => false);
  if (exists && expectedCommit) {
    const cached = await git('rev-parse', 'HEAD').then((r) => r.stdout.trim(), () => '');
    if (cached !== expectedCommit) {
      await rm(dir, { recursive: true, force: true });
      exists = false;
    }
  }
  if (!exists) {
    await mkdir(cacheDir, { recursive: true });
    await run('git', [...GIT_SAFE, 'clone', '--quiet', '--bare', '--depth', '1', '--filter=blob:none', '--', url, dir], {
      env: GIT_ENV,
      timeout: timeoutMs,
    });
  }

  const { stdout } = await git('ls-tree', '-r', '--name-only', '-z', 'HEAD');
  const files = stdout.split('\0').filter(Boolean);
  const commit = (await git('rev-parse', 'HEAD')).stdout.trim();

  const readFile = async (path: string) => {
    if (!files.includes(path)) return null;
    try {
      const { stdout: text } = await git('show', `HEAD:${path}`);
      return text.slice(0, 256 * 1024);
    } catch {
      return null;
    }
  };

  return { commit, files, readFile };
}
