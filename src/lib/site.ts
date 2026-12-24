/** The site's address and links used across the website. */
export const SITE_URL = 'https://dotfiles.computer';
export const SITE_NAME = 'dotfiles.computer';
export const REPO_URL = 'https://github.com/lukehaas/awesome-dotfiles';
export const CONTRIBUTING_URL = `${REPO_URL}/blob/main/CONTRIBUTING.md`;

/** A full URL for a path on the site. The home page keeps its trailing slash, like its canonical URL. */
export function siteUrl(path: string): string {
  return new URL(path, SITE_URL).href;
}
