<!--
  This file is generated from templates/README.md and data/ by `npm run readme`.
  Don't edit it directly. To add or change an entry, edit data/dotfiles/ instead.
-->

# awesome-dotfiles

A curated list of people's dotfiles: real configurations from real people, for inspiration.

Browse, search and filter them at **[dotfiles.computer](https://dotfiles.computer)** (coming soon).

**1** dotfiles so far. [Add yours](#add-your-dotfiles).

## What belongs here

Links to people's **own** dotfiles repositories, on any git host. Each entry notes the person's setup (OS, shell, editor, terminal, window manager and how they manage their dotfiles), so you can find configs that match yours.

Templates, frameworks, starter kits and dotfiles tools don't belong here. For those, see [webpro/awesome-dotfiles](https://github.com/webpro/awesome-dotfiles), a great list of dotfiles tools, guides and resources.

## Add your dotfiles

1. Fork this repo.
2. Add a file `data/dotfiles/<your-handle>.yml`:

   ```yaml
   name: Jane Doe
   repo: https://github.com/janedoe/dotfiles
   description: Arch Linux with Hyprland, fish and Neovim
   country: NL
   os: [linux]
   shell: [fish]
   editor: [neovim]
   terminal: [kitty]
   wm: [hyprland]
   manager: [chezmoi]
   ```

3. Open a pull request titled `Add Jane Doe`. A bot checks your entry and comments with any problems.

Only `name`, `repo` and `description` are required. See [CONTRIBUTING.md](CONTRIBUTING.md) for every field and the rules.

## Remove or change your entry

Listed here and want to be removed? [Open a removal request](../../issues/new?template=remove-entry.yml) or send a pull request deleting your file. Removals are always honoured, no questions asked.

To correct your entry, edit your file in `data/dotfiles/` and open a pull request, or [request an update](../../issues/new?template=update-entry.yml).

## Dotfiles

- 🇬🇧 [Luke Haas](https://github.com/lukehaas/dotfiles) - macOS setup with zsh, tmux and WezTerm · macOS · Zsh · Neovim · WezTerm · GNU Stow

## License

The list and data in [`data/`](data/) are dedicated to the public domain under [CC0 1.0](data/LICENSE). The code is [MIT](LICENSE) licensed.
