/** "1 setup", "36 setups". */
export function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

const listFormat = new Intl.ListFormat('en', { type: 'conjunction' });

/** "macOS, Linux and Windows" (no serial comma, the site's style). */
export function joinList(items: string[]): string {
  return listFormat.format(items).replace(/, and /, ' and ');
}

const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });

/** "980", "1.5K", "32K". */
export function compactNumber(value: number): string {
  return compact.format(value);
}

const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
const DAY = 24 * 60 * 60 * 1000;

/**
 * "today", "3 days ago", "last week", "5 months ago", "2 years ago": how long
 * before `now` the date was. `now` is the stats date, so a built page says the
 * same thing all month.
 */
export function timeAgo(date: string, now: string): string {
  const days = Math.max(0, Math.floor((Date.parse(now) - Date.parse(date)) / DAY));
  if (days < 7) return relative.format(-days, 'day');
  if (days < 30) return relative.format(-Math.round(days / 7), 'week');
  if (days < 365) return relative.format(-Math.max(1, Math.round(days / 30.44)), 'month');
  return relative.format(-Math.max(1, Math.floor(days / 365.25)), 'year');
}
