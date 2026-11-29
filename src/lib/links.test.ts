import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkUrl, mapLimit } from './links.ts';

type Reply = { status: number; url?: string } | Error;

/** A fake fetch that replies in order and records the methods used. */
function fakeFetch(...replies: Reply[]) {
  const methods: string[] = [];
  const impl = (async (input: string | URL | Request, init?: RequestInit) => {
    methods.push(init?.method ?? 'GET');
    const reply = replies.shift();
    if (!reply) throw new Error('unexpected request');
    if (reply instanceof Error) throw reply;
    const response = new Response(null, { status: reply.status });
    Object.defineProperty(response, 'url', { value: reply.url ?? String(input) });
    return response;
  }) as typeof fetch;
  return { impl, methods };
}

const url = 'https://github.com/jane/dotfiles';
const fast = { retryDelayMs: 0 };

test('2xx is ok', async () => {
  const { impl } = fakeFetch({ status: 200 });
  assert.deepEqual(await checkUrl(url, { ...fast, fetch: impl }), { url, state: 'ok' });
});

test('404 is dead and not retried', async () => {
  const { impl, methods } = fakeFetch({ status: 404 });
  const result = await checkUrl(url, { ...fast, fetch: impl });
  assert.equal(result.state, 'dead');
  assert.deepEqual(methods, ['HEAD']);
});

test('falls back to GET when HEAD is refused', async () => {
  const { impl, methods } = fakeFetch({ status: 405 }, { status: 200 });
  assert.equal((await checkUrl(url, { ...fast, fetch: impl })).state, 'ok');
  assert.deepEqual(methods, ['HEAD', 'GET']);
});

test('redirect to a sign-in page is dead', async () => {
  const { impl } = fakeFetch({ status: 200, url: 'https://gitlab.com/users/sign_in' });
  const result = await checkUrl('https://gitlab.com/jane/dotfiles', { ...fast, fetch: impl });
  assert.equal(result.state, 'dead');
});

test('rate limits and server errors are unknown after retrying', async () => {
  const { impl, methods } = fakeFetch({ status: 429 }, { status: 503 });
  const result = await checkUrl(url, { ...fast, retries: 1, fetch: impl });
  assert.equal(result.state, 'unknown');
  assert.equal(methods.length, 2);
});

test('a retry can recover', async () => {
  const { impl } = fakeFetch({ status: 503 }, { status: 200 });
  assert.equal((await checkUrl(url, { ...fast, retries: 1, fetch: impl })).state, 'ok');
});

test('unknown host is dead, other network errors are unknown', async () => {
  const dns = Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } });
  assert.equal((await checkUrl(url, { ...fast, retries: 0, fetch: fakeFetch(dns).impl })).state, 'dead');
  const reset = Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNRESET' } });
  assert.equal((await checkUrl(url, { ...fast, retries: 0, fetch: fakeFetch(reset).impl })).state, 'unknown');
});

test('mapLimit preserves order and respects the limit', async () => {
  let inFlight = 0;
  let peak = 0;
  const out = await mapLimit([5, 1, 3, 2, 4], 2, async (n) => {
    peak = Math.max(peak, ++inFlight);
    await new Promise((resolve) => setTimeout(resolve, n));
    inFlight--;
    return n * 10;
  });
  assert.deepEqual(out, [50, 10, 30, 20, 40]);
  assert.equal(peak, 2);
});
