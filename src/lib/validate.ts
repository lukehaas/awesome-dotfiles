import { lstat, readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ENTRY_EXTENSION, loadDataset, DOTFILES_DIR, VOCAB_FILE, type LoadedEntry, type Problem } from './data.ts';
import { checkUrl, mapLimit, type LinkResult } from './links.ts';

export interface ValidateOptions {
  /** Data directory to validate, e.g. "data" or "candidate/data" in CI. */
  dataDir: string;
  /**
   * Trusted data directory to compare against (main). Entries whose file is
   * new or different are "changed" and get their links checked. Without it,
   * every entry counts as changed.
   */
  baseDataDir?: string;
  /** Repo-relative paths a pull request touches. Enables the allowed-paths rule. */
  changedFiles?: string[];
  /** Maintainers may change any file. */
  allowAnyPath?: boolean;
  /** Check that repo and website URLs are reachable. */
  network?: boolean;
  checkLink?: (url: string) => Promise<LinkResult>;
}

export interface ValidationReport {
  errors: Problem[];
  warnings: Problem[];
  totalEntries: number;
  changedEntries: string[];
  linksChecked: number;
}

const ALLOWED_PATHS = [new RegExp(`^data/${DOTFILES_DIR}/[^/]+$`), new RegExp(`^data/${VOCAB_FILE.replace('.', '\\.')}$`)];
const LINK_CONCURRENCY = 8;

export async function validate(options: ValidateOptions): Promise<ValidationReport> {
  const { dataDir, baseDataDir, changedFiles, allowAnyPath = false, network = true } = options;
  const checkLink = options.checkLink ?? ((url: string) => checkUrl(url));

  const errors: Problem[] = [];
  const warnings: Problem[] = [];

  if (changedFiles && !allowAnyPath) {
    for (const path of changedFiles) {
      if (!ALLOWED_PATHS.some((pattern) => pattern.test(path))) {
        errors.push({
          file: path,
          message: `contributors can only change files in data/${DOTFILES_DIR}/ and data/${VOCAB_FILE}`,
        });
      }
    }
  }

  const dataset = await loadDataset(dataDir);
  errors.push(...dataset.problems);

  const changed = baseDataDir ? await changedEntries(dataset.entries, baseDataDir) : dataset.entries;

  let linksChecked = 0;
  if (network && changed.length > 0) {
    const targets = changed.flatMap(({ file, entry }) => [
      { file, field: 'repo', url: entry.repo },
      ...(entry.website ? [{ file, field: 'website', url: entry.website }] : []),
    ]);
    const results = await mapLimit(targets, LINK_CONCURRENCY, (target) => checkLink(target.url));
    linksChecked = results.length;
    results.forEach((result, index) => {
      const { file, field } = targets[index]!;
      if (result.state === 'dead') {
        errors.push({ file, message: `${field}: ${result.url} is not reachable (${result.reason})` });
      } else if (result.state === 'unknown') {
        warnings.push({ file, message: `${field}: could not confirm ${result.url} is reachable (${result.reason})` });
      }
    });
  }

  return {
    errors,
    warnings,
    totalEntries: dataset.entries.length,
    changedEntries: changed.map((loaded) => loaded.file),
    linksChecked,
  };
}

/** Entries that are new, or whose file differs from the base (trusted) data directory. */
async function changedEntries(entries: LoadedEntry[], baseDataDir: string): Promise<LoadedEntry[]> {
  const baseSources = new Map<string, string>();
  const baseDotfiles = join(baseDataDir, DOTFILES_DIR);
  for (const name of await readdir(baseDotfiles)) {
    const path = join(baseDotfiles, name);
    if (!name.endsWith(ENTRY_EXTENSION) || !(await lstat(path)).isFile()) continue;
    baseSources.set(`data/${DOTFILES_DIR}/${name}`, await readFile(path, 'utf8'));
  }
  return entries.filter((loaded) => baseSources.get(loaded.file) !== loaded.source);
}

/* --------------------------------------------------------------- reporting */

/**
 * Markdown summary for the PR comment and the job summary.
 *
 * Problem messages can echo contributor input, so they're rendered inside
 * code blocks: no markdown, links or @mentions can be injected.
 */
export function formatReport(report: ValidationReport, options: { contributingUrl?: string } = {}): string {
  const passed = report.errors.length === 0;
  const lines = [passed ? '### ✅ Validation passed' : '### ❌ Validation failed', ''];

  const changed = report.changedEntries.length;
  lines.push(
    `Checked ${changed} changed ${changed === 1 ? 'entry' : 'entries'} (${report.totalEntries} in total)` +
      (report.linksChecked > 0 ? `, ${report.linksChecked} ${report.linksChecked === 1 ? 'link' : 'links'}.` : '.'),
  );

  if (report.errors.length > 0) {
    lines.push('', '**Errors** (must be fixed before merging)', '', codeBlock(groupByFile(report.errors)));
  }
  if (report.warnings.length > 0) {
    lines.push('', "**Warnings** (don't block merging)", '', codeBlock(groupByFile(report.warnings)));
  }
  if (!passed) {
    const contributing = options.contributingUrl ? `[CONTRIBUTING.md](${options.contributingUrl})` : 'CONTRIBUTING.md';
    lines.push('', `See ${contributing} for the entry format and rules.`);
  }
  return `${lines.join('\n')}\n`;
}

/** Plain-text report for terminals. */
export function formatReportText(report: ValidationReport): string {
  const sections = [
    `Checked ${report.changedEntries.length} changed of ${report.totalEntries} entries, ${report.linksChecked} links.`,
  ];
  if (report.errors.length > 0) sections.push(`Errors:\n${groupByFile(report.errors)}`);
  if (report.warnings.length > 0) sections.push(`Warnings:\n${groupByFile(report.warnings)}`);
  sections.push(report.errors.length === 0 ? 'Validation passed.' : 'Validation failed.');
  return `${sections.join('\n\n')}\n`;
}

function groupByFile(problems: Problem[]): string {
  const byFile = new Map<string, string[]>();
  for (const { file, message } of problems) byFile.set(file, [...(byFile.get(file) ?? []), message]);
  return [...byFile]
    .map(([file, messages]) => [file, ...messages.map((m) => `  - ${m.replaceAll('\n', '\n    ')}`)].join('\n'))
    .join('\n\n');
}

export function codeBlock(text: string): string {
  const longestRun = Math.max(0, ...[...text.matchAll(/`+/g)].map((match) => match[0].length));
  const fence = '`'.repeat(Math.max(3, longestRun + 1));
  return `${fence}text\n${text}\n${fence}`;
}
