import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { catalogSchema, type Catalog } from '../schema.ts';

/** A small catalog with every code-detected tool, so it validates. */
export const CATALOG_YAML = `os:
  linux: Linux
  macos: macOS
categories:
  editor: Editor
  shell: Shell
  dotfiles-manager: Dotfiles manager
  window-management: Window management
tools:
  bare-repo: { name: Bare git repo, categories: [dotfiles-manager] }
  chezmoi: { name: chezmoi, categories: [dotfiles-manager] }
  custom-script: { name: Custom script, categories: [dotfiles-manager] }
  dwm: { name: dwm, categories: [window-management], os: [linux] }
  fish: { name: fish, categories: [shell], detect: [fish] }
  hammerspoon: { name: Hammerspoon, categories: [window-management], os: [macos], detect: [hammerspoon] }
  home-manager: { name: Home Manager, categories: [dotfiles-manager] }
  neovim: { name: Neovim, categories: [editor], detect: [nvim] }
  nix-darwin: { name: nix-darwin, categories: [dotfiles-manager], os: [macos] }
  stow: { name: GNU Stow, categories: [dotfiles-manager], detect: [stowrc], anywhere: true }
  zsh: { name: Zsh, categories: [shell], detect: [zsh, zshrc] }
`;

export const CATALOG: Catalog = catalogSchema.parse(parse(CATALOG_YAML));

/** The real catalog in data/tools.yml, for testing detection rules as shipped. */
export const REAL_CATALOG: Catalog = catalogSchema.parse(
  parse(readFileSync(new URL('../../data/tools.yml', import.meta.url), 'utf8')),
);

export const VALID_ENTRY = `name: Jane Doe
repo: https://github.com/janedoe/dotfiles
description: Linux with Hyprland and fish
`;

/** Creates a temporary data directory: { "dotfiles/jane.yml": "...", "tools.yml": "..." }. */
export async function makeDataDir(files: Record<string, string>): Promise<{ dir: string; cleanup: () => Promise<void> }> {
  const root = await mkdtemp(join(tmpdir(), 'awesome-dotfiles-test-'));
  const dir = join(root, 'data');
  await mkdir(join(dir, 'dotfiles'), { recursive: true });
  for (const [path, contents] of Object.entries({ 'tools.yml': CATALOG_YAML, ...files })) {
    await writeFile(join(dir, path), contents);
  }
  return { dir, cleanup: () => rm(root, { recursive: true, force: true }) };
}
