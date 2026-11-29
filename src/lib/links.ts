/**
 * Link checking for repo and website URLs.
 *
 * Results are three-way on purpose. "dead" means we're confident the link is
 * broken (404, gone, private, unknown host) and fails validation. "unknown"
 * means we couldn't tell (timeouts, rate limits, server errors, bot
 * protection); it is reported but never blocks a PR, so a flaky host can't
 * fail CI.
 */
export type LinkResult =
  | { url: string; state: 'ok' }
  | { url: string; state: 'dead'; reason: string }
  | { url: string; state: 'unknown'; reason: string };

export interface CheckOptions {
  timeoutMs?: number;
  retries?: number;
  retryDelayMs?: number;
  fetch?: typeof fetch;
}

const USER_AGENT = 'awesome-dotfiles-link-check/1.0';
const DEAD_STATUSES = new Set([401, 404, 410, 451]);
/** Statuses some servers return for HEAD when they'd answer GET fine. */
const HEAD_UNSUPPORTED = new Set([400, 403, 405, 501]);
/** Private repos on some hosts redirect to a sign-in page that returns 200. */
const LOGIN_PATH = /\/(users\/)?(sign_in|signin|login)\b/i;
const DEAD_NETWORK_CODES = new Set(['ENOTFOUND', 'EAI_NONAME', 'ERR_INVALID_URL']);

export async function checkUrl(url: string, options: CheckOptions = {}): Promise<LinkResult> {
  const { timeoutMs = 15_000, retries = 1, retryDelayMs = 2_000, fetch: fetchImpl = fetch } = options;

  let result = await checkOnce(url, timeoutMs, fetchImpl);
  for (let attempt = 0; attempt < retries && result.state === 'unknown'; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, retryDelayMs * (attempt + 1)));
    result = await checkOnce(url, timeoutMs, fetchImpl);
  }
  return result;
}

async function checkOnce(url: string, timeoutMs: number, fetchImpl: typeof fetch): Promise<LinkResult> {
  try {
    let response = await request(url, 'HEAD', timeoutMs, fetchImpl);
    if (HEAD_UNSUPPORTED.has(response.status)) {
      response = await request(url, 'GET', timeoutMs, fetchImpl);
    }
    return classify(url, response);
  } catch (error) {
    const code = networkErrorCode(error);
    if (code && DEAD_NETWORK_CODES.has(code)) {
      return { url, state: 'dead', reason: `host not found (${code})` };
    }
    const reason =
      error instanceof Error && error.name === 'TimeoutError'
        ? `timed out after ${timeoutMs / 1000}s`
        : `network error${code ? ` (${code})` : ''}`;
    return { url, state: 'unknown', reason };
  }
}

async function request(url: string, method: 'HEAD' | 'GET', timeoutMs: number, fetchImpl: typeof fetch) {
  const response = await fetchImpl(url, {
    method,
    redirect: 'follow',
    headers: { 'user-agent': USER_AGENT, accept: 'text/html,*/*' },
    signal: AbortSignal.timeout(timeoutMs),
  });
  // We only need the status; don't download bodies.
  await response.body?.cancel().catch(() => {});
  return response;
}

function classify(url: string, response: Response): LinkResult {
  const { status } = response;
  if (status >= 200 && status < 300) {
    const finalUrl = response.url || url;
    if (finalUrl !== url && LOGIN_PATH.test(new URL(finalUrl).pathname)) {
      return { url, state: 'dead', reason: 'redirects to a sign-in page (is the repo private?)' };
    }
    return { url, state: 'ok' };
  }
  if (DEAD_STATUSES.has(status)) return { url, state: 'dead', reason: `HTTP ${status}` };
  return { url, state: 'unknown', reason: `HTTP ${status}` };
}

function networkErrorCode(error: unknown): string | undefined {
  if (!(error instanceof Error)) return undefined;
  const cause = (error as Error & { cause?: { code?: unknown } }).cause;
  if (cause && typeof cause.code === 'string') return cause.code;
  const code = (error as Error & { code?: unknown }).code;
  return typeof code === 'string' ? code : undefined;
}

/** Runs `fn` over `items` with at most `limit` in flight, preserving order. */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index] as T);
    }
  });
  await Promise.all(workers);
  return results;
}
