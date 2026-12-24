// Share images (og:image), rendered to PNG at build: /og/site.png,
// /og/tools/<tool>.png and /og/os/<os>.png. See src/lib/share-image.ts.
import type { APIRoute, GetStaticPaths } from 'astro';
import { allCards, renderCard, type ShareCard } from '../../lib/share-image.ts';
import { loadSiteData } from '../../lib/site-data.ts';

export const getStaticPaths = (async () =>
  allCards(await loadSiteData()).map((card) => ({
    params: { image: card.path.replace(/^\/og\/|\.png$/g, '') },
    props: { card },
  }))) satisfies GetStaticPaths;

export const GET: APIRoute<{ card: ShareCard }> = async ({ props }) =>
  new Response(new Uint8Array(await renderCard(props.card)), { headers: { 'Content-Type': 'image/png' } });
