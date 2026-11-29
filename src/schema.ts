import { z } from 'zod';

/**
 * Setup categories. Each one is an optional list on an entry, and each one has
 * a matching section in data/vocab.yml listing the allowed values.
 */
export const SETUP_FIELDS = ['os', 'shell', 'editor', 'terminal', 'wm', 'manager'] as const;
export type SetupField = (typeof SETUP_FIELDS)[number];

export const SETUP_FIELD_LABELS: Record<SetupField, string> = {
  os: 'OS',
  shell: 'Shell',
  editor: 'Editor',
  terminal: 'Terminal',
  wm: 'Window manager',
  manager: 'Dotfiles manager',
};

export const MAX_TAGS = 5;
export const MAX_DESCRIPTION_LENGTH = 120;
export const MAX_NAME_LENGTH = 80;

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const slugSchema = z
  .string()
  .regex(SLUG_PATTERN, 'must be lowercase letters, digits and single hyphens (e.g. "home-manager")');

const httpsUrl = z.url({
  protocol: /^https$/,
  hostname: z.regexes.domain,
  // Returning undefined keeps Zod's own message, e.g. for a missing field.
  error: (issue) => (issue.input === undefined ? undefined : 'must be a full https:// URL'),
  abort: true,
});

/** Text shown in the list: one line, no surrounding whitespace, no control characters. */
const singleLine = (max: number) =>
  z
    .string()
    .min(1, 'must not be empty')
    .max(max, `must be at most ${max} characters`)
    .refine((s) => s === s.trim(), 'must not start or end with whitespace')
    .refine((s) => !/[\p{Cc}]/u.test(s), 'must be a single line without control characters');

const regionNames = new Intl.DisplayNames(['en'], { type: 'region' });

/** ISO 3166-1 alpha-2, e.g. "GB". Intl returns the code itself for codes it does not know. */
export const countrySchema = z
  .string()
  .regex(/^[A-Z]{2}$/, { error: 'must be a two-letter uppercase ISO 3166-1 code, e.g. "GB"', abort: true })
  .refine((code) => regionNames.of(code) !== code, 'is not a known ISO 3166-1 country code');

export const emojiSchema = z.string().regex(/^\p{RGI_Emoji}$/v, 'must be a single emoji');

/** Any instance: https://<instance>/@<user> */
const mastodonSchema = httpsUrl.refine(
  (url) => /^\/@[^/@\s]+\/?$/.test(new URL(url).pathname),
  'must be a Mastodon profile URL, e.g. "https://hachyderm.io/@luke"',
);

/** A Bluesky handle is a domain name, e.g. "luke.bsky.social" or "luke.dev". */
const blueskySchema = z
  .string()
  .regex(z.regexes.domain, 'must be a Bluesky handle without "@", e.g. "luke.bsky.social"');

/** X/Twitter usernames: 1-15 letters, digits or underscores. */
const xSchema = z.string().regex(/^[A-Za-z0-9_]{1,15}$/, 'must be an X username without "@"');

const uniqueList = <T extends z.ZodType<string>>(item: T) =>
  z
    .array(item)
    .min(1, 'must not be empty (remove the field instead)')
    .refine((list) => new Set(list).size === list.length, 'must not contain duplicates');

/* ------------------------------------------------------------------ vocab */

const vocabCategory = z
  .record(slugSchema, singleLine(40))
  .refine((category) => Object.keys(category).length > 0, 'must list at least one value');

export const vocabSchema = z.strictObject(
  Object.fromEntries(SETUP_FIELDS.map((field) => [field, vocabCategory])) as Record<
    SetupField,
    typeof vocabCategory
  >,
);

export type Vocab = z.infer<typeof vocabSchema>;

/* ------------------------------------------------------------------ entry */

/**
 * Builds the entry schema for a given vocabulary, so setup values are checked
 * against data/vocab.yml rather than a list hardcoded here.
 */
export function createEntrySchema(vocab: Vocab) {
  const setupList = (field: SetupField) => {
    const allowed = Object.keys(vocab[field]);
    const value = z.string().refine((v) => allowed.includes(v), {
      error: (issue) =>
        `unknown ${field} "${String(issue.input)}". If it's a real tool, add it to data/vocab.yml under "${field}"`,
    });
    return uniqueList(value).optional();
  };

  return z.strictObject({
    name: singleLine(MAX_NAME_LENGTH),
    repo: httpsUrl,
    description: singleLine(MAX_DESCRIPTION_LENGTH),

    country: countrySchema.optional(),
    emoji: emojiSchema.optional(),
    website: httpsUrl.optional(),
    mastodon: mastodonSchema.optional(),
    bluesky: blueskySchema.optional(),
    x: xSchema.optional(),

    os: setupList('os'),
    shell: setupList('shell'),
    editor: setupList('editor'),
    terminal: setupList('terminal'),
    wm: setupList('wm'),
    manager: setupList('manager'),

    tags: uniqueList(slugSchema).max(MAX_TAGS, `must have at most ${MAX_TAGS} tags`).optional(),
  });
}

export type Entry = z.infer<ReturnType<typeof createEntrySchema>>;
