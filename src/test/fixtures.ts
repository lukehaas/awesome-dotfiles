import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Vocab } from '../schema.ts';

export const VOCAB_YAML = `os:
  linux: Linux
  macos: macOS
shell:
  fish: fish
  zsh: Zsh
editor:
  neovim: Neovim
terminal:
  ghostty: Ghostty
wm:
  hyprland: Hyprland
manager:
  stow: GNU Stow
`;

export const VOCAB: Vocab = {
  os: { linux: 'Linux', macos: 'macOS' },
  shell: { fish: 'fish', zsh: 'Zsh' },
  editor: { neovim: 'Neovim' },
  terminal: { ghostty: 'Ghostty' },
  wm: { hyprland: 'Hyprland' },
  manager: { stow: 'GNU Stow' },
};

export const VALID_ENTRY = `name: Jane Doe
repo: https://github.com/janedoe/dotfiles
description: Linux with Hyprland and fish
os: [linux]
shell: [fish]
`;

/** Creates a temporary data directory: { "dotfiles/jane.yml": "...", "vocab.yml": "..." }. */
export async function makeDataDir(files: Record<string, string>): Promise<{ dir: string; cleanup: () => Promise<void> }> {
  const root = await mkdtemp(join(tmpdir(), 'awesome-dotfiles-test-'));
  const dir = join(root, 'data');
  await mkdir(join(dir, 'dotfiles'), { recursive: true });
  for (const [path, contents] of Object.entries({ 'vocab.yml': VOCAB_YAML, ...files })) {
    await writeFile(join(dir, path), contents);
  }
  return { dir, cleanup: () => rm(root, { recursive: true, force: true }) };
}
