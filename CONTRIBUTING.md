# Contributing

Thanks for adding to the list! An entry is one small YAML file, so this should take a couple of minutes.

## Add an entry

1. Fork this repo.
2. Create `data/dotfiles/<handle>.yml`, named after the repo owner. The filename is the entry's ID: lowercase letters, digits and single hyphens (`jane-doe.yml`). Another repo from the same owner? Name it `<handle>-<repo>.yml`, e.g. `jane-doe-work.yml`.
3. Fill it in (see the fields below). Only `name`, `repo` and `description` are required. You don't list your tools: they're detected from the repo.
4. Open a pull request titled `Add <name>`.

A bot validates your entry and comments on the pull request with any problems, plus the setup it detected from the repo. Once it's merged, the README and [dotfiles.computer](https://dotfiles.computer) update automatically. **Don't edit `README.md`**, because it's generated.

### Example

```yaml
name: Jane Doe
repo: https://github.com/janedoe/dotfiles
description: Arch Linux with Hyprland, fish and Neovim
website: https://janedoe.dev
mastodon: https://hachyderm.io/@janedoe
bluesky: janedoe.bsky.social
tags: [rice, minimal]
```

## Fields

### Required

| Field | Description |
|---|---|
| `name` | The name to show: the person, team or project behind the repo. Up to 80 characters. |
| `repo` | Full `https://` URL of the repository. It must be reachable. |
| `description` | One line about your setup, up to 120 characters. |

### Optional: links

| Field | Description |
|---|---|
| `website` | Full `https://` URL. |
| `mastodon` | Full profile URL on any instance, e.g. `https://hachyderm.io/@janedoe`. |
| `bluesky` | Handle without `@`, e.g. `janedoe.bsky.social` or `janedoe.dev`. |
| `x` | X username without `@`. |

### Your setup is detected

You don't list your OS, shell, editor and so on. A bot reads the repo's file list (nothing is downloaded or run) and finds every tool it has a config for: `nvim/` means Neovim, `.config/hypr/` means Hyprland, `.stowrc` means GNU Stow, and so on. The rules live in [`data/tools.yml`](data/tools.yml). Your PR comment shows what was detected.

Detection can't see everything, for example tools configured through Nix or kept in another repo. Fix it with these optional fields, using tool names from [`data/tools.yml`](data/tools.yml):

| Field | What it does |
|---|---|
| `tools` | Tools to **add**, e.g. `tools: [dwm, st]` |
| `ignore` | Detected tools to **remove**, e.g. `ignore: [home-manager]` |
| `os` | Operating systems; replaces the detected list, e.g. `os: [linux, macos]` |

**A tool that isn't in the catalog?** Add it to `data/tools.yml` in the same pull request, with a name, categories and the file or folder names that identify its config. Keep the list alphabetical.

### Optional: tags

`tags` is a list of up to 5 lowercase tags for things that aren't tools, e.g. `[minimal, rice, cross-platform]`. Tools don't go in tags: they're detected.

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
| `npm run validate` | Validate `data/`, check links and show detected setups (add `-- --offline` to skip the network) |
| `npm run readme` | Regenerate `README.md` from `templates/README.md` and `data/` |
| `npm run detect` | Detect tools for new or changed repos and update `data/detected.json` (`-- --only <slug>` to preview one) |
| `npm run detect:snapshot` | Record repos for the detection snapshot test and update its expected results (see below) |
| `npm run link-check` | Check every link in the list |
| `npm run dev` / `npm run build` | Run or build the website |

Layout:

```
data/dotfiles/*.yml  one file per entry
data/tools.yml       tool catalog: names, categories and detection rules
data/detected.json   detected tools per entry (updated by a bot, don't edit)
src/schema.ts        the entry and catalog schemas (shared by the site and scripts)
src/lib/             loading, validation, detection, link checks, README rendering
src/test/repos/      recorded copies of listed repos and their expected detection results
scripts/             command-line entry points for the npm scripts
templates/README.md  README template
.github/workflows/   CI, PR validation, README regeneration, tool detection, monthly link check
```

### Changing detection

`npm test` includes a snapshot test: detection runs over recorded copies of every listed repo (`src/test/repos/`, file lists plus only the README and flake lines the rules match) and must match `src/test/repos/expected.json`.

- **Changing `data/tools.yml`** needs nothing extra. The PR comment lists how the change affects listed repos, and after merge the detect workflow updates the snapshot.
- **Changing the detector code** (`src/lib/detect.ts`): run `npm run detect:snapshot`, check the changes it prints, and commit `src/test/repos/`. The detect workflow refuses to accept code-caused changes on its own.
- **New entries** are recorded by the detect workflow after merge. Re-record a repo that has changed shape with `npm run detect:snapshot -- --refresh <slug>`.

