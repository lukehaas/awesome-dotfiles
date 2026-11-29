/**
 * Normalises a repo URL so the same repository always compares equal,
 * however it was written:
 *
 *   https://www.GitHub.com/Luke/Dotfiles.git/  ->  github.com/luke/dotfiles
 *
 * Paths are lowercased because the major hosts (GitHub, GitLab, Codeberg)
 * treat owner and repo names case-insensitively. This key is only used to
 * detect duplicates, never to link to the repo.
 */
export function normalizeRepoUrl(url: string): string {
  const parsed = new URL(url);
  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  const path = parsed.pathname
    .toLowerCase()
    .replace(/\/+$/, '')
    .replace(/\.git$/, '')
    .replace(/\/+$/, '');
  return `${host}${path}`;
}
