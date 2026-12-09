import type { Detection } from './detect.ts';

/** How one entry's detection differs between two runs. */
export interface DetectionChange {
  slug: string;
  kind: 'added' | 'changed' | 'removed';
  before?: Detection;
  after?: Detection;
  addedTools: string[];
  removedTools: string[];
  addedOs: string[];
  removedOs: string[];
  /** Big enough that a person should look: usually a restructured or emptied repo, or a rules regression. */
  drastic: boolean;
}

const minus = (a: readonly string[], b: readonly string[]) => a.filter((x) => !b.includes(x));

/**
 * An entry losing most of its tools: at least 3 and at least half, or all of them.
 * Gaining tools is never drastic; a missed tool is cheap, a vanished setup is worth a look.
 */
export function isDrastic(before: Detection, after: Detection): boolean {
  const lost = minus(before.tools, after.tools).length;
  if (before.tools.length > 0 && after.tools.length === 0) return true;
  return lost >= 3 && lost * 2 >= before.tools.length;
}

/** Changes from `before` to `after`, sorted by slug. Entries that are identical are left out. */
export function compareDetections(
  before: Readonly<Record<string, Detection>>,
  after: Readonly<Record<string, Detection>>,
): DetectionChange[] {
  const slugs = [...new Set([...Object.keys(before), ...Object.keys(after)])].sort();
  const changes: DetectionChange[] = [];
  for (const slug of slugs) {
    const b = before[slug];
    const a = after[slug];
    const change: DetectionChange = {
      slug,
      kind: !b ? 'added' : !a ? 'removed' : 'changed',
      before: b,
      after: a,
      addedTools: minus(a?.tools ?? [], b?.tools ?? []),
      removedTools: minus(b?.tools ?? [], a?.tools ?? []),
      addedOs: minus(a?.os ?? [], b?.os ?? []),
      removedOs: minus(b?.os ?? [], a?.os ?? []),
      drastic: Boolean(a && b && isDrastic(b, a)),
    };
    const differs = change.addedTools.length + change.removedTools.length + change.addedOs.length + change.removedOs.length > 0;
    if (change.kind !== 'changed' || differs) changes.push(change);
  }
  return changes;
}

/**
 * One line per change, e.g. `+ jane: Git, Zsh`, `~ jane: +Neovim -Vim, os +Linux`,
 * `- jane: removed`. `name` turns a tool or OS slug into its display name.
 */
export function formatChange(change: DetectionChange, name: (slug: string) => string = (s) => s): string {
  const { slug, kind } = change;
  if (kind === 'added') return `+ ${slug}: ${change.after!.tools.map(name).join(', ') || '(no tools)'}`;
  if (kind === 'removed') return `- ${slug}: removed`;
  const parts: string[] = [];
  const tools = [...change.addedTools.map((t) => `+${name(t)}`), ...change.removedTools.map((t) => `-${name(t)}`)];
  if (tools.length) parts.push(tools.join(' '));
  const os = [...change.addedOs.map((o) => `+${name(o)}`), ...change.removedOs.map((o) => `-${name(o)}`)];
  if (os.length) parts.push(`os ${os.join(' ')}`);
  const flag = change.drastic ? ` (lost ${change.removedTools.length} of ${change.before!.tools.length} tools)` : '';
  return `~ ${slug}: ${parts.join(', ')}${flag}`;
}
