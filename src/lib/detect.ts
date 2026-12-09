/**
 * Detects which tools a dotfiles repo configures, from its file list.
 *
 * Works on paths only (plus the README and Nix flakes, read on demand), so it
 * never needs to check out or run anything from the repo.
 *
 * - Allowlist: only names in the catalog (data/tools.yml) count. Unknown
 *   names are ignored.
 * - Layouts vary, so paths are normalised first: chezmoi names (dot_config ->
 *   config), leading dots, and "root" folders (.config, home, config) that
 *   come before a tool's own folder. A name only counts at the start of a path
 *   or straight after such roots or a stow package folder, so
 *   "nvim/lua/plugins/git.lua" isn't a git config.
 * - Archive / old / backup / legacy folders and media files are skipped.
 */
import type { Catalog } from '../schema.ts';

export interface Detection {
  os: string[];
  tools: string[];
}

export interface DetectInput {
  files: string[];
  /** Reads a small file (README, flake.nix). Optional: without it, content-based detection is skipped. */
  readFile?: (path: string) => Promise<string | null>;
}

interface CompiledTool {
  slug: string;
  names: Set<string>;
  paths: RegExp[];
  anywhere: boolean;
  os: string[];
}

/** Folders that hold configs rather than being a tool themselves. */
const ROOTS = new Set(['config', 'configs', 'home', 'dotfiles', 'dots', 'files', 'xdg', 'stow', 'src', 'shell']);
/** Folders whose contents are not part of the current setup. */
const SKIP_SEGMENT = /^(archive|archived|old|backup|backups|deprecated|unused|legacy|node_modules)$|[-_.](old|bak|backup|legacy)$/;
/** Nix folders that hold packages, overlays or helpers rather than modules configuring the owner's tools. */
const NIX_NON_MODULE = /^(pkgs|packages|overlays?|lib|secrets|tests?|docs|templates)$/;
/** Media and caption files say nothing about configuration. */
const SKIP_FILE = /\.(png|jpe?g|gif|svg|webp|ico|mp4|mov|mp3|wav|pdf|srt|vtt)$/i;
const CHEZMOI_PREFIX = /^(?:(?:dot|private|readonly|executable|empty|exact|create|modify|remove|symlink|encrypted|literal)_)+/;
/** Dotfiles that belong to the repo or an editor, not to $HOME. */
const HOUSEKEEPING = /^\.(git(ignore|-?keep|attributes|modules)?|keep|ds_store|luarc\.json|stylua\.toml|neoconf\.json|editorconfig|prettierrc.*|markdownlint.*|luacheckrc|github)$/i;

/** Files that imply an OS on their own. */
const OS_FILES: Record<string, RegExp> = {
  macos: /(^|\/)(macos|osx|mac|darwin)(\.sh)?(\/|$)/,
  linux: /(^|\/)linux(\/|$)|(^|\/)(xinitrc|xresources|xprofile)$|(^|\/)apt[-_]?packages|(^|\/)(pacman|paru|yay)(\/|\.txt$|$)/,
  windows: /^([^/]+\/)?windows\/|(^|\/)(winget|scoop)(\.[a-z0-9]+)?$|(^|\/)autohotkey(\/|$)|\.ahk$/i,
};

export function compileCatalog(catalog: Catalog): CompiledTool[] {
  return Object.entries(catalog.tools).map(([slug, tool]) => ({
    slug,
    names: new Set(tool.detect ?? []),
    paths: (tool.paths ?? []).map((source) => new RegExp(source)),
    anywhere: tool.anywhere ?? false,
    os: tool.os ?? [],
  }));
}

interface Segment {
  name: string;
  stem: string;
}

export function normalisePath(path: string, chezmoi: boolean): { segments: Segment[]; joined: string } {
  const segments = path.split('/').map((raw) => {
    let name = raw.toLowerCase();
    if (chezmoi) name = name.replace(CHEZMOI_PREFIX, '').replace(/\.tmpl$/, '');
    name = name.replace(/^\.+/, '');
    const stem = name.includes('.') ? name.slice(0, name.indexOf('.')) : name;
    return { name, stem };
  });
  return { segments, joined: segments.map((s) => s.name).join('/') };
}

/** A segment counts if everything before it is a root folder, optionally after one package folder (stow). */
function isCandidate(segments: Segment[], index: number): boolean {
  const before = segments.slice(0, index).map((s) => s.name);
  return before.every((s) => ROOTS.has(s)) || before.slice(1).every((s) => ROOTS.has(s));
}

/**
 * Nix configs are modules named after the program they configure
 * (home/programs/kitty.nix, modules/editors/helix/default.nix), at any depth.
 */
function nixModuleName(segments: Segment[]): string | null {
  const file = segments.at(-1)?.name ?? '';
  if (!file.endsWith('.nix')) return null;
  const stem = file.slice(0, -'.nix'.length);
  return stem === 'default' ? (segments.at(-2)?.name ?? null) : stem;
}

function looksLikeChezmoi(files: string[]): boolean {
  if (files.some((f) => /(^|\/)\.chezmoi/.test(f))) return true;
  return files.filter((f) => /^dot_/.test(f)).length >= 3;
}

/** Stow packages: several top-level folders that each mirror $HOME (e.g. nvim/.config/nvim, zsh/.zshrc). */
function looksLikeStow(files: string[]): boolean {
  const packages = new Set<string>();
  for (const file of files) {
    const [pkg, child] = file.split('/');
    if (pkg && child && !pkg.startsWith('.') && child.startsWith('.') && !HOUSEKEEPING.test(child)) packages.add(pkg);
  }
  return packages.size >= 3;
}

export async function detect({ files, readFile }: DetectInput, tools: CompiledTool[]): Promise<Detection> {
  const chezmoi = looksLikeChezmoi(files);
  const found = new Set<string>();
  const os = new Set<string>();

  for (const file of files) {
    if (SKIP_FILE.test(file)) continue;
    const path = normalisePath(file, chezmoi);
    if (path.segments.some((s) => SKIP_SEGMENT.test(s.name))) continue;
    if (path.joined.endsWith('.nix') && path.segments.slice(0, -1).some((s) => NIX_NON_MODULE.test(s.name))) continue;
    const nixModule = nixModuleName(path.segments);

    for (const tool of tools) {
      if (found.has(tool.slug)) continue;
      const byName =
        tool.names.size > 0 &&
        path.segments.some(
          (s, i) => (tool.names.has(s.name) || tool.names.has(s.stem)) && (tool.anywhere || isCandidate(path.segments, i)),
        );
      const byNixModule = nixModule !== null && tool.names.has(nixModule);

      if (byName || byNixModule || tool.paths.some((re) => re.test(path.joined))) found.add(tool.slug);
    }
    for (const [name, re] of Object.entries(OS_FILES)) if (re.test(path.joined)) os.add(name);
  }

  if (chezmoi) found.add('chezmoi');
  else if (looksLikeStow(files)) found.add('stow');
  if (readFile) await detectFromContents(files, readFile, found, os);

  for (const tool of tools) if (found.has(tool.slug)) for (const name of tool.os) os.add(name);
  return { os: [...os].sort(), tools: [...found].sort() };
}

/** A pattern that, when found on a line of a file, adds a tool or an OS. */
interface ContentRule {
  pattern: RegExp;
  tool?: string;
  os?: string;
}

const FLAKE_RULES: ContentRule[] = [
  { pattern: /darwinConfigurations|nix-darwin/, tool: 'nix-darwin' },
  { pattern: /homeConfigurations|home-manager/, tool: 'home-manager' },
  { pattern: /nixosConfigurations/, os: 'linux' },
];

const README_RULES: ContentRule[] = [
  { pattern: /\bstow(ed|ing)?\b/i, tool: 'stow' },
  { pattern: /\byadm\b/i, tool: 'yadm' },
  { pattern: /--bare\b/, tool: 'bare-repo' },
  { pattern: /\bdotbot\b/i, tool: 'dotbot' },
];

/** Every content pattern. Each matches within a single line, so a line that matches none can never change a result. */
export const CONTENT_PATTERNS: readonly RegExp[] = [...FLAKE_RULES, ...README_RULES].map((rule) => rule.pattern);

/** Things that leave no distinctive files: read the README and Nix flakes. */
async function detectFromContents(
  files: string[],
  readFile: NonNullable<DetectInput['readFile']>,
  found: Set<string>,
  os: Set<string>,
): Promise<void> {
  const apply = (rules: ContentRule[], text: string) => {
    for (const rule of rules) {
      if (!rule.pattern.test(text)) continue;
      if (rule.tool) found.add(rule.tool);
      if (rule.os) os.add(rule.os);
    }
  };
  for (const flake of files.filter((f) => /(^|\/)flake\.nix$/.test(f) && f.split('/').length <= 3)) {
    apply(FLAKE_RULES, (await readFile(flake)) ?? '');
  }
  const readme = files.find((f) => /^readme(\.(md|org|txt|rst))?$/i.test(f));
  if (readme) apply(README_RULES, (await readFile(readme)) ?? '');
}
