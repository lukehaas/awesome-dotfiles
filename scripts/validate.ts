/**
 * Validates data/ (entries and the tool catalog).
 *
 *   npm run validate                  validate everything, check links
 *   npm run validate -- --offline     skip link checks
 *
 * CI (see .github/workflows/validate.yml) also passes:
 *   --data <dir>            data directory to validate (default: data)
 *   --base <dir>            trusted data directory; only entries that differ get link checks
 *   --changed-files <file>  newline-separated paths changed by the PR (enforces allowed paths)
 *   --allow-any-path        maintainer PR: skip the allowed-paths rule
 *   --report <file>         write a markdown report (for the PR comment)
 *   --contributing-url <u>  link used in the markdown report
 */
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { formatReport, formatReportText, validate } from '../src/lib/validate.ts';

const root = join(import.meta.dirname, '..');

const { values } = parseArgs({
  options: {
    data: { type: 'string', default: join(root, 'data') },
    base: { type: 'string' },
    'changed-files': { type: 'string' },
    'allow-any-path': { type: 'boolean', default: false },
    offline: { type: 'boolean', default: false },
    report: { type: 'string' },
    'contributing-url': { type: 'string' },
  },
});

const changedFiles = values['changed-files']
  ? (await readFile(values['changed-files'], 'utf8')).split('\n').map((line) => line.trim()).filter(Boolean)
  : undefined;

const report = await validate({
  dataDir: values.data,
  baseDataDir: values.base,
  changedFiles,
  allowAnyPath: values['allow-any-path'],
  network: !values.offline,
});

process.stdout.write(formatReportText(report));
if (values.report) {
  await writeFile(values.report, formatReport(report, { contributingUrl: values['contributing-url'] }));
}
process.exitCode = report.errors.length > 0 ? 1 : 0;
