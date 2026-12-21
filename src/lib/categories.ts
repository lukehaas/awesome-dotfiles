/**
 * How categories look on the site: the short key in a card's fetch readout
 * ("Editor", "WM") and the colour group (visual-design.md). Every category in
 * data/tools.yml must be listed (a test checks), like CATEGORY_ORDER.
 */

/** Colour groups, each a Catppuccin Mocha accent (see Base.astro). */
export const GROUPS = ['editor', 'shell', 'terminal', 'desktop', 'git', 'cli', 'ai', 'setup'] as const;
export type Group = (typeof GROUPS)[number];

export const CATEGORY_STYLE: Record<string, { label: string; group: Group }> = {
  editor: { label: 'Editor', group: 'editor' },
  shell: { label: 'Shell', group: 'shell' },
  prompt: { label: 'Prompt', group: 'shell' },
  terminal: { label: 'Terminal', group: 'terminal' },
  multiplexer: { label: 'Mux', group: 'terminal' },
  'window-management': { label: 'WM', group: 'desktop' },
  compositor: { label: 'Compositor', group: 'desktop' },
  'desktop-environment': { label: 'DE', group: 'desktop' },
  'status-bar': { label: 'Bar', group: 'desktop' },
  launcher: { label: 'Launcher', group: 'desktop' },
  notifications: { label: 'Notify', group: 'desktop' },
  git: { label: 'Git', group: 'git' },
  cli: { label: 'CLI', group: 'cli' },
  'file-manager': { label: 'Files', group: 'cli' },
  'system-info': { label: 'Fetch', group: 'cli' },
  'system-monitor': { label: 'Monitor', group: 'cli' },
  media: { label: 'Media', group: 'cli' },
  browser: { label: 'Browser', group: 'cli' },
  news: { label: 'News', group: 'cli' },
  ai: { label: 'AI', group: 'ai' },
  'dotfiles-manager': { label: 'Dotfiles', group: 'setup' },
  'package-manager': { label: 'Packages', group: 'setup' },
  keyboard: { label: 'Keyboard', group: 'setup' },
  automation: { label: 'Automate', group: 'setup' },
};

export function categoryStyle(category: string): { label: string; group: Group } {
  return CATEGORY_STYLE[category] ?? { label: category, group: 'cli' };
}
