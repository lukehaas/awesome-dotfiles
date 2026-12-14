// @ts-check
import sitemap from '@astrojs/sitemap';
import { defineConfig, fontProviders } from 'astro/config';

export default defineConfig({
  site: 'https://dotfiles.computer',
  // Writes sitemap-index.xml (submitted to search engines) on every build.
  integrations: [sitemap()],
  // Pages are served without a trailing slash (/about): about.html, which
  // Cloudflare serves at /about. Links, canonical URLs and the sitemap match.
  trailingSlash: 'never',
  build: { format: 'file' },
  // Fonts are downloaded at build time and served from our own domain.
  fonts: [
    {
      provider: fontProviders.fontsource(),
      name: 'Martian Mono',
      cssVariable: '--font-mono',
      weights: ['300 700'],
      styles: ['normal'],
      subsets: ['latin'],
      fallbacks: ['ui-monospace', 'monospace'],
    },
    {
      provider: fontProviders.fontsource(),
      name: 'Hanken Grotesk',
      cssVariable: '--font-text',
      weights: ['400 600'],
      styles: ['normal'],
      subsets: ['latin'],
      fallbacks: ['system-ui', 'sans-serif'],
    },
  ],
});
