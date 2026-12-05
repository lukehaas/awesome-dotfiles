import { z } from 'zod';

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

/* ---------------------------------------------------------------- catalog */

/** Tools that are found by code (layouts, file contents) rather than patterns, so they must be in the catalog. */
export const CODE_DETECTED_TOOLS = ['bare-repo', 'chezmoi', 'custom-script', 'home-manager', 'nix-darwin', 'stow'] as const;

const regexString = z.string().refine((source) => {
  try {
    new RegExp(source);
    return true;
  } catch {
    return false;
  }
}, 'must be a valid regular expression');

const labelMap = z
  .record(slugSchema, singleLine(40))
  .refine((map) => Object.keys(map).length > 0, 'must list at least one value');

const toolSchema = z.strictObject({
  name: singleLine(40),
  categories: uniqueList(slugSchema),
  os: uniqueList(slugSchema).optional(),
  detect: uniqueList(z.string().min(1).regex(/^[^/A-Z]+$/, 'must be a lowercase name without "/"')).optional(),
  paths: uniqueList(regexString).optional(),
  anywhere: z.boolean().optional(),
});

/** data/tools.yml: OSes, categories and the tool catalog. */
export const catalogSchema = z
  .strictObject({
    os: labelMap,
    categories: labelMap,
    tools: z.record(slugSchema, toolSchema),
  })
  .superRefine((catalog, ctx) => {
    for (const [slug, tool] of Object.entries(catalog.tools)) {
      for (const category of tool.categories) {
        if (!(category in catalog.categories)) {
          ctx.addIssue({ code: 'custom', path: ['tools', slug, 'categories'], message: `unknown category "${category}"` });
        }
      }
      for (const os of tool.os ?? []) {
        if (!(os in catalog.os)) ctx.addIssue({ code: 'custom', path: ['tools', slug, 'os'], message: `unknown os "${os}"` });
      }
      if (tool.anywhere && !tool.detect) {
        ctx.addIssue({ code: 'custom', path: ['tools', slug, 'anywhere'], message: 'only makes sense with "detect"' });
      }
    }
    for (const slug of CODE_DETECTED_TOOLS) {
      if (!(slug in catalog.tools)) {
        ctx.addIssue({ code: 'custom', path: ['tools'], message: `"${slug}" is detected by code and must stay in the catalog` });
      }
    }
    const names = new Map<string, string>();
    for (const [slug, tool] of Object.entries(catalog.tools)) {
      const other = names.get(tool.name.toLowerCase());
      if (other) ctx.addIssue({ code: 'custom', path: ['tools', slug, 'name'], message: `same name as "${other}"` });
      names.set(tool.name.toLowerCase(), slug);
    }
  });

export type Catalog = z.infer<typeof catalogSchema>;

/* ------------------------------------------------------------------ entry */

/**
 * Builds the entry schema for a given catalog, so tool and OS values are
 * checked against data/tools.yml rather than a list hardcoded here.
 */
export function createEntrySchema(catalog: Catalog) {
  const fromCatalog = (kind: 'os' | 'tools', label: string) =>
    z.string().refine((value) => value in catalog[kind], {
      error: (issue) =>
        `unknown ${label} "${String(issue.input)}". If it's real, add it to data/tools.yml under "${kind}"`,
    });

  return z
    .strictObject({
      name: singleLine(MAX_NAME_LENGTH),
      repo: httpsUrl,
      description: singleLine(MAX_DESCRIPTION_LENGTH),

      website: httpsUrl.optional(),
      mastodon: mastodonSchema.optional(),
      bluesky: blueskySchema.optional(),
      x: xSchema.optional(),

      /** Replaces the detected OS list. */
      os: uniqueList(fromCatalog('os', 'os')).optional(),
      /** Added to the detected tools. */
      tools: uniqueList(fromCatalog('tools', 'tool')).optional(),
      /** Removed from the detected tools. */
      ignore: uniqueList(fromCatalog('tools', 'tool')).optional(),

      tags: uniqueList(
        slugSchema.refine((tag) => !(tag in catalog.tools), {
          error: (issue) => `"${String(issue.input)}" is a tool, not a tag: it's detected automatically (or add it to "tools")`,
        }),
      )
        .max(MAX_TAGS, `must have at most ${MAX_TAGS} tags`)
        .optional(),
    })
    .superRefine((entry, ctx) => {
      for (const tool of entry.ignore ?? []) {
        if (entry.tools?.includes(tool)) {
          ctx.addIssue({ code: 'custom', path: ['ignore'], message: `"${tool}" is in both "tools" and "ignore"` });
        }
      }
    });
}

export type Entry = z.infer<ReturnType<typeof createEntrySchema>>;
