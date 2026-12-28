import assert from 'node:assert/strict';
import { test } from 'node:test';
import { REAL_CATALOG } from '../test/fixtures.ts';
import { compileCatalog, detect } from './detect.ts';

/** Tests run against the real catalog, since the detection rules live in data/tools.yml. File layouts come from real repos. */
const tools = compileCatalog(REAL_CATALOG);
const run = (files: string[], contents: Record<string, string> = {}) =>
  detect({ files, readFile: async (path) => contents[path] ?? null }, tools);

test('stow packages (pkg/.config/tool)', async () => {
  const d = await run(['nvim/.config/nvim/init.lua', 'zsh/.zshrc', 'ghostty/.config/ghostty/config', 'tmux/.tmux.conf', 'README.md']);
  assert.deepEqual(d.tools, ['ghostty', 'neovim', 'stow', 'tmux', 'zsh']);
});

test('tools are not limited to fixed slots: Hammerspoon is found like any other tool', async () => {
  const d = await run(['.hammerspoon/init.lua', '.config/aerospace/aerospace.toml']);
  assert.deepEqual(d.tools, ['aerospace', 'hammerspoon']);
  assert.deepEqual(d.os, ['macos']);
});

test('repo housekeeping files do not look like stow packages', async () => {
  const d = await run(['nvim/.luarc.json', 'nvim/init.lua', 'hammerspoon/.gitignore', 'hex/.DS_Store', 'hosts/.git-keep', 'test/.keep', 'zsh/.zshrc']);
  assert.ok(!d.tools.includes('stow'));
});

test('chezmoi names (dot_config, private_, .tmpl)', async () => {
  const d = await run(['.chezmoi.toml.tmpl', 'dot_config/nvim/init.lua', 'dot_config/fish/config.fish', 'private_dot_ssh/config', 'dot_gitconfig.tmpl']);
  assert.deepEqual(d.tools, ['chezmoi', 'fish', 'neovim']);
});

test('home/.config and config/ roots', async () => {
  const d = await run(['home/.config/wezterm/wezterm.lua', 'config/bash/bashrc', 'config/vim/vimrc']);
  assert.deepEqual(d.tools, ['bash', 'vim', 'wezterm']);
});

test('src/ and shell/ roots, and topic folders', async () => {
  assert.deepEqual((await run(['src/shell/bashrc', 'src/shell/bash_prompt'])).tools, ['bash']);
  assert.deepEqual((await run(['tmux/tmux.conf.symlink', 'zsh/zshrc.symlink'])).tools, ['tmux', 'zsh']);
});

test('Git itself is not a tool: everyone uses it', async () => {
  assert.deepEqual((await run(['.gitconfig', '.config/git/config', '.config/lazygit/config.yml'])).tools, ['lazygit']);
});

test('tool names deep inside another config do not count', async () => {
  const d = await run(['.config/nvim/lua/plugins/git.lua', '.config/nvim/lua/plugins/tmux.lua', '.config/nvim/init.lua']);
  assert.deepEqual(d.tools, ['neovim']);
});

test('archive, old and legacy folders, images and captions are skipped', async () => {
  const d = await run([
    '.archive/i3/config',
    'sway/.config/sway/config-old/x',
    'app_support_legacy/Code/User/settings.json',
    'emacs/captions/260731/captions.srt',
    'alacritty/themes/images/iterm.png',
  ]);
  assert.deepEqual(d.tools, []);
});

test('distinctive deep paths', async () => {
  const d = await run([
    'Library/Application Support/Code/User/settings.json',
    'iterm2/com.googlecode.iterm2.plist',
    'mnt/c/Users/Nick/AppData/Local/Packages/Microsoft.WindowsTerminal_8wekyb3d8bbwe/LocalState/settings.json',
    'Wes Bos .bttpreset',
  ]);
  assert.deepEqual(d.tools, ['bettertouchtool', 'iterm2', 'vscode', 'windows-terminal']);
  assert.deepEqual(d.os, ['macos', 'windows']);
});

test('OS is inferred from tools and hint files', async () => {
  assert.deepEqual((await run(['.config/hypr/hyprland.conf'])).os, ['linux']);
  assert.deepEqual((await run(['apt-packages.txt'])).os, ['linux']);
  assert.deepEqual((await run(['scripts/linux/motd.sh'])).os, ['linux']);
  assert.deepEqual((await run(['bin/gzthermal/linux-64'])).os, []);
  assert.deepEqual((await run(['install/mac/setup.sh'])).os, ['macos']);
  assert.deepEqual((await run(['windows/install/winget.ps1'])).os, ['windows']);
  assert.deepEqual((await run(['scoop.ps1'])).os, ['windows']);
  // a vendored plugin that mentions AutoHotkey says nothing about the owner's OS
  assert.deepEqual((await run(['.config/nvim/pack/opt/lspconfig/lsp/autohotkey_lsp.lua', '.config/kitty/themes/windows-95.conf'])).os, []);
});

test('nix flakes: nix-darwin and Home Manager from contents; configuration.nix alone is not NixOS', async () => {
  const d = await run(['flake.nix', 'configuration.nix'], {
    'flake.nix': 'darwinConfigurations.mac = nix-darwin.lib.darwinSystem { modules = [ home-manager.darwinModules.home-manager ]; };',
  });
  assert.deepEqual(d.tools, ['home-manager', 'nix', 'nix-darwin']);
  assert.deepEqual(d.os, ['macos']);
});

test('nix modules named after a program, at any depth; packages and overlays are not config', async () => {
  const d = await run([
    'flake.nix',
    'home/terminal/emulators/foot.nix',
    'modules/common/home/helix.nix',
    'home/programs/neovim/default.nix',
    'home/programs/neovim/plugins/git.lua',
    'pkgs/kitty.nix',
    'overlays/tmux/default.nix',
  ]);
  assert.deepEqual(d.tools, ['foot', 'helix', 'neovim', 'nix']);
});

test('README mentions: stow; a bare repo is a technique, not a tool', async () => {
  const managers = async (files: string[], readme = '') =>
    (await run(files, { 'README.md': readme })).tools.filter((t) => REAL_CATALOG.tools[t]?.categories.includes('dotfiles-manager'));
  assert.deepEqual(await managers(['README.md', 'home/.zshrc'], 'Everything is stowed into ~'), ['stow']);
  assert.deepEqual(await managers(['README.md'], 'git clone --bare https://x ~/dotfiles'), []);
  assert.deepEqual(await managers(['install.sh', 'zshrc']), []);
  assert.deepEqual(await managers(['install.sh', '.stowrc']), ['stow']);
  // chezmoi always leaves files (dot_ names, .chezmoi*), so a README that only mentions it as an alternative doesn't count
  assert.deepEqual(await managers(['README.md', 'symlink-setup.sh', '.vimrc'], 'See also https://www.chezmoi.io/'), []);
});

test('every code-detected tool exists in the real catalog', async () => {
  for (const slug of ['stow', 'chezmoi', 'home-manager', 'nix-darwin', 'dotbot', 'yadm']) {
    assert.ok(slug in REAL_CATALOG.tools, slug);
  }
});
