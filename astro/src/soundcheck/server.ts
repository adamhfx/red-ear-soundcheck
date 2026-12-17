/** Server-only Google Sheets relay. No secrets or upstream URL belong in a .astro prop. */
export interface SheetsOptions {
  origin: string;
  webAppUrl: string;
  secret: string;
  experiments: Record<string, 'click' | 'submit' | 'custom'>;
}

const WINDOW = 30 * 86400000;
const MAX_BYTES = 1024;
const encoder = new TextEncoder();
const reply = (status: number) => new Response(null, { status, headers: { 'Cache-Control': 'no-store' } });
async function readBody(request: Request): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) return;
  let length = 0;
  const decoder = new TextDecoder();
  let body = '';
  while (true) {
    const {value, done} = await reader.read();
    if (done) return JSON.parse(body + decoder.decode());
    length += value.length;
    if (length > MAX_BYTES) { await reader.cancel(); return; }
    body += decoder.decode(value, {stream:true});
  }
}

async function sign(key: CryptoKey, text: string) {
  const bytes = await crypto.subtle.sign('HMAC', key, encoder.encode(text));
  return Array.from(new Uint8Array(bytes), n => n.toString(16).padStart(2,'0')).join('');
}

// Apps Script ContentService replies via a single, short-lived Google download URL.
// Follow it as GET only, without forwarding the POST or any credentials.
async function deliver(url: string, body: string, signal: AbortSignal) {
  const init = { redirect:'manual', credentials:'omit', signal } as const;
  let result = await fetch(url, { ...init, method:'POST', headers:{'Content-Type':'application/json'}, body });
  if ([302,303].includes(result.status)) {
    const location = new URL(result.headers.get('location') || '');
    if (location.origin !== 'https://script.googleusercontent.com' || location.username || location.password) return false;
    result = await fetch(location,init);
  }
  if (!result.ok || !result.headers.get('content-type')?.toLowerCase().includes('application/json')) return false;
  const parsed = await result.json() as {ok?:boolean};
  return parsed?.ok === true;
}

export function createSheetsHandler({ origin, webAppUrl, secret, experiments }: SheetsOptions) {
  const site = new URL(origin);
  if (site.origin !== origin || !(site.protocol === 'https:' ||
      (site.protocol === 'http:' && ['localhost','127.0.0.1'].includes(site.hostname)))) {
    throw new Error('Provide the exact site origin, without a trailing slash.');
  }
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(webAppUrl) ||
      typeof secret !== 'string' || !/^[a-f0-9]{64}$/.test(secret)) {
    throw new Error('Check the private Soundcheck Apps Script deployment and signing key.');
  }
  const allowed = new Map(Object.entries(experiments));
  if (!allowed.size || [...allowed].some(([id,goal]) =>
      !/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(id) || !['click','submit','custom'].includes(goal))) {
    throw new Error('Provide valid experiment IDs and goals in the Sheets allowlist.');
  }
  const key = crypto.subtle.importKey('raw',encoder.encode(secret),{ name:'HMAC',hash:'SHA-256' },false,['sign']);
  return async (request: Request): Promise<Response> => {
    if (request.method !== 'POST') return reply(405);
    if (request.headers.get('origin') !== origin) return reply(403);
    if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') return reply(415);
    if (Number(request.headers.get('content-length')) > MAX_BYTES) return reply(413);
    let body;
    try { body = await readBody(request); } catch { return reply(400); }
    if (!body || typeof body !== 'object' || Object.keys(body).length !== 6) return reply(400);
    const { id, variant, goal, receipt, exposedAt, convertedAt } = body as Record<string, unknown>;
    const issued = Date.now();
    if (typeof id !== 'string' || !allowed.has(id) || allowed.get(id) !== goal ||
        (variant !== 'A' && variant !== 'B') || typeof receipt !== 'string' || !/^[a-f0-9]{32}$/.test(receipt) ||
        typeof exposedAt !== 'number' || !Number.isSafeInteger(exposedAt) ||
        exposedAt < issued - WINDOW - 300000 || exposedAt > issued + 300000 ||
        (convertedAt !== null && (typeof convertedAt !== 'number' || !Number.isSafeInteger(convertedAt) ||
          convertedAt < exposedAt || convertedAt > issued + 300000 || convertedAt - exposedAt > WINDOW))) {
      return reply(400);
    }
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), 14000);
    try {
      // Scope the opaque receipt to one site and experiment. Never relay the browser value.
      const rowKey = await sign(await key, JSON.stringify(['row',origin,id,receipt]));
      const payload = JSON.stringify({ issued, site:origin, id, goal, variant, rowKey, exposedAt, convertedAt });
      const signature = await sign(await key,payload);
      const ok = await deliver(webAppUrl,JSON.stringify({payload,signature}),stop.signal);
      return reply(ok ? 204 : 502);
    } catch { return reply(503); }
    finally { clearTimeout(timer); }
  };
}
