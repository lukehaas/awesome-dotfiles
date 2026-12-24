// @ts-check
import sitemap from '@astrojs/sitemap';
import { defineConfig, fontProviders } from 'astro/config';
import { SITE_URL } from './src/lib/site.ts';
import { loadSiteData } from './src/lib/site-data.ts';

// Tool and OS pages below the index threshold are noindex (see Base.astro),
// so they're left out of the sitemap too.
const data = await loadSiteData(undefined, { verifyAvatars: false });
const unindexed = new Set([
  ...[...data.tools.values()].filter((t) => !t.indexed).map((t) => `/tools/${t.slug}`),
  ...[...data.os.values()].filter((o) => !o.indexed).map((o) => `/os/${o.slug}`),
]);

export default defineConfig({
  site: SITE_URL,
  // Writes sitemap-index.xml (submitted to search engines) on every build.
  integrations: [sitemap({ filter: (page) => !unindexed.has(new URL(page).pathname) })],
  // Pages are served without a trailing slash (/about): about.html, which
  // Cloudflare serves at /about. Links, canonical URLs and the sitemap match.
  trailingSlash: 'never',
  // Stylesheets inlined: the site's CSS is small, and it saves render-blocking
  // requests (Lighthouse, 2026-12-18). The CSP allows inline styles.
  build: { format: 'file', inlineStylesheets: 'always' },
  // Never inline scripts (or anything else) into the HTML: the CSP allows
  // scripts only from our own files (public/_headers).
  vite: { build: { assetsInlineLimit: 0 } },
  // Avatars come from GitHub's avatar host and are downloaded, resized and
  // served from our domain at build (never hotlinked). The cache lives outside
  // node_modules so the deploy workflow can keep it between runs.
  image: { domains: ['avatars.githubusercontent.com'] },
  cacheDir: './.cache/astro',
  // Fonts are downloaded at build and served from our domain; Astro generates
  // size-matched fallbacks, so text doesn't shift when they load.
  fonts: [
    {
      provider: fontProviders.fontsource(),
      name: 'Monaspace Argon',
      cssVariable: '--font-argon',
      weights: [400, 700],
      styles: ['normal'],
      subsets: ['latin'],
      fallbacks: ['ui-monospace', 'monospace'],
    },
    {
      provider: fontProviders.fontsource(),
      name: 'Departure Mono',
      cssVariable: '--font-departure',
      weights: [400],
      styles: ['normal'],
      subsets: ['latin'],
      fallbacks: ['ui-monospace', 'monospace'],
    },
  ],
});
