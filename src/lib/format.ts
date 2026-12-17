/** "1 setup", "36 setups". */
export function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

const listFormat = new Intl.ListFormat('en', { type: 'conjunction' });

/** "macOS, Linux and Windows" (no serial comma, the site's style). */
export function joinList(items: string[]): string {
  return listFormat.format(items).replace(/, and /, ' and ');
}
