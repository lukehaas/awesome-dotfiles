# Contributing

Thanks for adding your dotfiles! An entry is one small YAML file, so this should take a couple of minutes.

## Add an entry

1. Fork this repo.
2. Create `data/dotfiles/<your-handle>.yml`. The filename is your entry's ID: lowercase letters, digits and single hyphens (`jane-doe.yml`). Listing a second repo? Name it `<your-handle>-<repo>.yml`, e.g. `jane-doe-work.yml`.
3. Fill it in (see the fields below). Only `name`, `repo` and `description` are required.
4. Open a pull request titled `Add <your name>`.

A bot validates your entry and comments on the pull request with any problems. Once it's merged, the README and [dotfiles.computer](https://dotfiles.computer) update automatically. **Don't edit `README.md`**, because it's generated.

### Example

```yaml
name: Jane Doe
repo: https://github.com/janedoe/dotfiles
description: Arch Linux with Hyprland, fish and Neovim
country: NL
emoji: 🐧
website: https://janedoe.dev
mastodon: https://hachyderm.io/@janedoe
bluesky: janedoe.bsky.social
os: [linux]
shell: [fish]
editor: [neovim]
terminal: [kitty]
wm: [hyprland]
manager: [chezmoi]
tags: [rice, tiling]
```

## What can be listed

- A **public** repository on any git host (GitHub, GitLab, Codeberg, sourcehut, self-hosted, ...).
- A person's **own configuration**. Templates, frameworks, starter kits and dotfiles tools belong in [webpro/awesome-dotfiles](https://github.com/webpro/awesome-dotfiles) instead.
- Actual config files, not an empty or placeholder repo.
- Each repository can only be listed once.

## Fields

### Required

| Field | Description |
|---|---|
| `name` | The name to show. Up to 80 characters. |
| `repo` | Full `https://` URL of the repository. It must be reachable. |
| `description` | One line about your setup, up to 120 characters. |

### Optional: about you

| Field | Description |
|---|---|
| `country` | Two-letter [ISO 3166-1](https://en.wikipedia.org/wiki/ISO_3166-1_alpha-2#Officially_assigned_code_elements) code in capitals, e.g. `GB`, `US`, `NL`. Shown as a flag. |
| `emoji` | A single emoji. |
| `website` | Full `https://` URL. |
| `mastodon` | Full profile URL on any instance, e.g. `https://hachyderm.io/@janedoe`. |
| `bluesky` | Handle without `@`, e.g. `janedoe.bsky.social` or `janedoe.dev`. |
| `x` | X username without `@`. |

### Optional: your setup

Each is a list, so you can name more than one: `os: [macos, linux]`.

| Field | What it is |
|---|---|
| `os` | Operating systems |
| `shell` | Shells |
| `editor` | Editors |
| `terminal` | Terminal emulators |
| `wm` | Window managers, tiling tools and desktop environments |
| `manager` | How you install and manage your dotfiles (`stow`, `chezmoi`, `home-manager`, `bare-repo`, ...) |

Values must come from [`data/vocab.yml`](data/vocab.yml), which keeps names consistent (`neovim`, not `nvim` or `NeoVim`). **Using something that isn't listed?** Add it to the right section of `data/vocab.yml` in the same pull request, as `slug: Display Name`, keeping the section alphabetical.

### Optional: tags

`tags` is a list of up to 5 free-form lowercase tags for anything else worth searching for, e.g. `[minimal, rice, nix, lua]`.

## Update or remove an entry

- **Update:** edit your file and open a pull request titled `Update <your name>`, or [open an update request](../../issues/new?template=update-entry.yml).
- **Remove:** delete your file in a pull request, or [open a removal request](../../issues/new?template=remove-entry.yml). Removals are always honoured, no questions asked. This includes entries that someone else added for you.

## Check your entry locally (optional)

You don't need to: the bot checks every pull request. But if you'd like to, with Node.js 24 or newer:

```sh
npm ci
npm run validate
```

## Working on the code

The repository is an [Astro](https://astro.build) site plus a few scripts, all in TypeScript and run directly by Node 24.

| Command | What it does |
|---|---|
| `npm test` | Unit tests |
| `npm run typecheck` | Type checking |
| `npm run validate` | Validate `data/` (add `-- --offline` to skip link checks) |
| `npm run readme` | Regenerate `README.md` from `templates/README.md` and `data/` |
| `npm run link-check` | Check every link in the list |
| `npm run dev` / `npm run build` | Run or build the website |

Layout:

```
data/dotfiles/*.yml  one file per entry
data/vocab.yml       allowed values for the setup fields
src/schema.ts        the entry and vocab schemas (shared by the site and scripts)
src/lib/             loading, validation, link checks, README rendering
scripts/             command-line entry points for the npm scripts
templates/README.md  README template
.github/workflows/   CI, PR validation, README regeneration, weekly link check
```
