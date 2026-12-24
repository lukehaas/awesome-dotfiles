/**
 * Structured data (schema.org, as JSON-LD) for search engines: the site's name
 * on the home page, and the breadcrumb and list of setups on tool and OS pages.
 */
import { SITE_NAME, siteUrl } from './site.ts';
import type { SiteData, SiteEntry } from './site-data.ts';

type JsonLd = Record<string, unknown>;

const CONTEXT = 'https://schema.org';

/** The home page: tells Google which name to show for the site in results. */
export function websiteData(description: string): JsonLd {
  return { '@context': CONTEXT, '@type': 'WebSite', name: SITE_NAME, url: siteUrl('/'), description };
}

export interface Crumb {
  name: string;
  path: string;
}

function setupItem(data: SiteData, entry: SiteEntry): JsonLd {
  const website = entry.links.find(({ kind }) => kind === 'website')?.url;
  const social = entry.links.filter(({ kind }) => kind !== 'website').map(({ url }) => url);
  return {
    '@type': 'SoftwareSourceCode',
    name: entry.repoPath,
    description: entry.description,
    url: entry.repo,
    codeRepository: entry.repo,
    keywords: [...entry.tools.map((slug) => data.tools.get(slug)?.name ?? slug), ...entry.tags],
    // No @type: a name can be a person, a team or a project, and the data doesn't say which.
    author: {
      name: entry.name,
      ...(website && { url: website }),
      ...(social.length > 0 && { sameAs: social }),
    },
  };
}

/** A tool or OS page: its breadcrumb (last crumb is the page itself) and its setups, in page order. */
export function listPageData(data: SiteData, page: { name: string; crumbs: Crumb[]; entries: SiteEntry[] }): JsonLd {
  return {
    '@context': CONTEXT,
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: page.crumbs.map(({ name, path }, i) => ({
          '@type': 'ListItem',
          position: i + 1,
          name,
          item: siteUrl(path),
        })),
      },
      {
        '@type': 'ItemList',
        name: page.name,
        numberOfItems: page.entries.length,
        itemListElement: page.entries.map((entry, i) => ({
          '@type': 'ListItem',
          position: i + 1,
          item: setupItem(data, entry),
        })),
      },
    ],
  };
}

/** JSON for a <script> tag. "<" is escaped, so text in an entry can't close the tag. */
export function serializeJsonLd(data: JsonLd): string {
  return JSON.stringify(data).replaceAll('<', '\\u003c');
}
