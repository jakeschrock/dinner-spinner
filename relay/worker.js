// Dinner Spinner recipe relay (Cloudflare Worker, free plan).
//
// Browsers won't let the app read other websites directly, so the app asks this
// relay to fetch a recipe page. The relay does NOT pass the page through: it only
// returns the page's structured recipe data (schema.org JSON-LD) plus its title,
// and it only answers requests coming from the Dinner Spinner app.

const ALLOWED_ORIGINS = [
  'https://jakeschrock.github.io',
  'http://localhost:8931',
];

const MAX_BYTES = 6 * 1024 * 1024;

const BROWSER_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 ' +
    '(KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9',
};

function corsHeaders(origin) {
  return {
    'Access-Control-Allow-Origin': ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0],
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    Vary: 'Origin',
  };
}

function json(body, status, origin) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...corsHeaders(origin) },
  });
}

// Refuse anything that isn't an ordinary public web address.
function isPublicHttpUrl(u) {
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
  const h = u.hostname.toLowerCase();
  if (h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal')) return false;
  if (/^[\d.]+$/.test(h) || h.includes(':')) return false; // raw IP addresses
  return true;
}

function decodeEntities(s) {
  return s
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;|&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

function metaContent(html, attr, value) {
  const re = new RegExp(
    `<meta[^>]+${attr}=["']${value}["'][^>]*content=["']([^"']*)["']|` +
    `<meta[^>]+content=["']([^"']*)["'][^>]*${attr}=["']${value}["']`, 'i');
  const m = html.match(re);
  return m ? decodeEntities(m[1] || m[2] || '').trim() : '';
}

export default {
  async fetch(request) {
    const origin = request.headers.get('Origin') || '';

    if (request.method === 'OPTIONS') return new Response(null, { headers: corsHeaders(origin) });
    if (!ALLOWED_ORIGINS.includes(origin)) return json({ error: 'Not allowed' }, 403, origin);
    if (request.method !== 'GET') return json({ error: 'Use GET' }, 405, origin);

    let target;
    try {
      target = new URL(new URL(request.url).searchParams.get('url') || '');
    } catch {
      return json({ error: 'That doesn’t look like a web link.' }, 400, origin);
    }
    if (!isPublicHttpUrl(target)) return json({ error: 'That link isn’t a public web page.' }, 400, origin);

    let res;
    try {
      res = await fetch(target.toString(), {
        headers: BROWSER_HEADERS,
        redirect: 'follow',
        cf: { cacheTtl: 3600, cacheEverything: true },
      });
    } catch {
      return json({ error: 'Couldn’t reach that site.' }, 502, origin);
    }
    if (!res.ok) {
      const blocked = [401, 402, 403, 429].includes(res.status);
      return json({
        error: blocked
          ? 'That site blocks recipe importing.'
          : `The site returned an error (${res.status}).`,
        blocked,
      }, 502, origin);
    }

    const type = res.headers.get('Content-Type') || '';
    if (!type.includes('html')) return json({ error: 'That link isn’t a web page.' }, 400, origin);

    let html = await res.text();
    if (html.length > MAX_BYTES) html = html.slice(0, MAX_BYTES);

    const jsonld = [...html.matchAll(
      /<script[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi,
    )].map((m) => m[1].trim()).filter(Boolean);

    const title =
      metaContent(html, 'property', 'og:title') ||
      decodeEntities((html.match(/<title[^>]*>([^<]*)<\/title>/i) || [])[1] || '').trim();
    const image = metaContent(html, 'property', 'og:image');

    return json({ url: res.url || target.toString(), title, image, jsonld }, 200, origin);
  },
};
