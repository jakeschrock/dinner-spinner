// Dinner Spinner recipe relay (Cloudflare Worker, free plan).
//
// Browsers won't let the app read other websites directly, so the app asks this
// relay for two things:
//
//   ?url=<recipe page>        Fetch one recipe page. The relay does NOT pass the page
//                             through: it only returns the page's structured recipe
//                             data (schema.org JSON-LD, or microdata turned into
//                             JSON-LD) plus its title and picture.
//   ?search=<words>&site=<id> Search one of the favorite sites below and return a
//                             list of recipe links and titles.
//
// It only answers requests coming from the Dinner Spinner app.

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
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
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
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

// HTML fragment -> plain text, keeping line breaks between blocks.
function htmlToText(s) {
  return decodeEntities(
    s.replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|li|div|h\d)>/gi, '\n')
      .replace(/<[^>]+>/g, ' '),
  ).split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
}

function metaContent(html, attr, value) {
  const re = new RegExp(
    `<meta[^>]+${attr}=["']${value}["'][^>]*content=["']([^"']*)["']|` +
    `<meta[^>]+content=["']([^"']*)["'][^>]*${attr}=["']${value}["']`, 'i');
  const m = html.match(re);
  return m ? decodeEntities(m[1] || m[2] || '').trim() : '';
}

async function fetchPage(url, cacheTtl = 3600) {
  return fetch(url, {
    headers: BROWSER_HEADERS,
    redirect: 'follow',
    cf: { cacheTtl, cacheEverything: true },
  });
}

/* ---------------- Recipe pages ---------------- */

// "30 minutes, with assembly" or "1 hour 15 mins" -> "PT1H15M"
function textToIsoDuration(t) {
  const h = (t.match(/(\d+(?:\.\d+)?)\s*(?:hours?|hrs?)\b/i) || [])[1];
  const m = (t.match(/(\d+)\s*(?:minutes?|mins?)\b/i) || [])[1];
  if (!h && !m) return '';
  const total = Math.round((Number(h) || 0) * 60 + (Number(m) || 0));
  return `PT${Math.floor(total / 60)}H${total % 60}M`;
}

// Some sites (e.g. Smitten Kitchen) mark recipes up with schema.org microdata
// instead of JSON-LD. Turn the common fields into a JSON-LD Recipe.
function microdataRecipe(html) {
  const start = html.search(/itemtype=["']https?:\/\/schema\.org\/Recipe["']/i);
  if (start < 0) return null;
  const chunk = html.slice(start, start + 300000);
  const props = (name) => [...chunk.matchAll(new RegExp(
    `<(\\w+)([^>]*itemprop=["']${name}["'][^>]*)>([\\s\\S]*?)</\\1>`, 'gi'))];

  const name = props('name').map((m) => htmlToText(m[3]))[0] || '';
  const recipeIngredient = props('recipeIngredient').map((m) => htmlToText(m[3])).filter(Boolean);
  if (!recipeIngredient.length) return null;

  let steps = props('recipeInstructions').map((m) => htmlToText(m[3])).join('\n');
  if (!steps) {
    const d = chunk.match(/<div[^>]*class=["'][^"']*recipe-directions[^"']*["'][^>]*>([\s\S]*?)<\/div>/i);
    if (d) steps = htmlToText(d[1]);
  }

  let totalTime = '';
  const t = props('totalTime')[0];
  if (t) {
    const dt = (t[2].match(/datetime=["']([^"']*)["']/i) || [])[1] || htmlToText(t[3]);
    totalTime = /^P/i.test(dt) ? dt : textToIsoDuration(dt);
  }
  const recipeYield = (props('recipeYield').map((m) => htmlToText(m[3]))[0] || '')
    .replace(/^(servings|serves|yield)\s*:?\s*/i, '');

  return {
    '@type': 'Recipe',
    name,
    recipeIngredient,
    recipeInstructions: steps.split('\n').filter(Boolean),
    totalTime,
    recipeYield: recipeYield && /^\d/.test(recipeYield) ? `Serves ${recipeYield}` : recipeYield,
  };
}

async function handleRecipe(target, origin) {
  if (!isPublicHttpUrl(target)) return json({ error: 'That link isn’t a public web page.' }, 400, origin);

  let res;
  try {
    res = await fetchPage(target.toString());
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

  if (!jsonld.some((b) => /["']Recipe["']/.test(b))) {
    const r = microdataRecipe(html);
    if (r) jsonld.push(JSON.stringify(r));
  }

  const title =
    metaContent(html, 'property', 'og:title') ||
    decodeEntities((html.match(/<title[^>]*>([^<]*)<\/title>/i) || [])[1] || '').trim();
  const image = metaContent(html, 'property', 'og:image');

  return json({ url: res.url || target.toString(), title, image, jsonld }, 200, origin);
}

/* ---------------- Searching favorite sites ---------------- */

// "/recipe/quick-chicken-piccata-1234" -> "Quick Chicken Piccata"
function titleFromSlug(path) {
  const slug = path.split('/').filter(Boolean).pop() || '';
  return slug
    .replace(/^\d+-/, '').replace(/-\d+$/, '').replace(/^epi-syn-/, '').replace(/-recipe$/, '')
    .replace(/-/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

const unique = (list) => {
  const seen = new Set();
  return list.filter((r) => !seen.has(r.url) && seen.add(r.url));
};

// WordPress food blogs have a built-in search feed.
function wordpress(base) {
  return async (q, n) => {
    const res = await fetchPage(
      `${base}/wp-json/wp/v2/posts?search=${encodeURIComponent(q)}&per_page=${n}&orderby=relevance&_fields=title,link`, 1800);
    if (!res.ok) throw new Error(`status ${res.status}`);
    const posts = await res.json();
    return posts.map((p) => ({ url: p.link, title: htmlToText(p.title?.rendered || '') }));
  };
}

// Sites whose search page lists results as plain links. searchUrl(q, page):
// sites with short pages are read a few pages deep when more results are wanted.
function searchPage(searchUrl, base, linkRe, maxPages = 1) {
  return async (q, n) => {
    let list = [];
    for (let page = 1; page <= maxPages && list.length < n; page++) {
      const res = await fetchPage(searchUrl(encodeURIComponent(q), page), 1800);
      if (!res.ok) {
        if (page === 1) throw new Error(`status ${res.status}`);
        break;
      }
      const html = await res.text();
      const before = list.length;
      list = unique(list.concat(
        [...html.matchAll(linkRe)].map((m) => ({ url: base + m[1], title: titleFromSlug(m[1]) }))));
      if (list.length === before) break; // no new results: last page
    }
    return list.slice(0, n);
  };
}

// Search the site's list of every recipe page (its sitemap) by words in the address.
function sitemap(indexUrl, recipeRe) {
  return async (q, n) => {
    const idx = await fetchPage(indexUrl, 86400);
    if (!idx.ok) throw new Error(`status ${idx.status}`);
    const pages = [...(await idx.text()).matchAll(/<loc>([^<]+)<\/loc>/g)]
      .map((m) => decodeEntities(m[1])).slice(0, 10);
    const words = q.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 1)
      .map((w) => w.replace(/(es|s)$/, ''));
    const found = [];
    for (const page of pages) {
      const res = await fetchPage(page, 86400);
      if (!res.ok) continue;
      for (const m of (await res.text()).matchAll(/<loc>([^<]+)<\/loc>/g)) {
        const url = decodeEntities(m[1]);
        if (!recipeRe.test(url)) continue;
        const slug = url.split('/').pop();
        if (words.every((w) => slug.includes(w))) found.push({ url, title: titleFromSlug(slug), extra: slug.length });
      }
    }
    // Shorter names first: "banana-bread-recipe" before "chocolate-chip-banana-bread-muffins-recipe".
    return unique(found).sort((a, b) => a.extra - b.extra).slice(0, n).map(({ url, title }) => ({ url, title }));
  };
}

const SITES = {
  smittenkitchen: wordpress('https://smittenkitchen.com'),
  recipetineats: wordpress('https://www.recipetineats.com'),
  bonappetit: searchPage(
    (q, page) => `https://www.bonappetit.com/search?q=${q}&page=${page}`,
    'https://www.bonappetit.com',
    /href="(\/recipe\/[a-z0-9-]+)"/g,
    3), // 10 results a page
  nytcooking: searchPage(
    (q) => `https://cooking.nytimes.com/search?q=${q}`,
    'https://cooking.nytimes.com',
    /href="(?:https:\/\/cooking\.nytimes\.com)?(\/recipes\/\d+-[a-z0-9-]+)"/g),
  kingarthur: sitemap(
    'https://www.kingarthurbaking.com/sitemap.xml',
    /\/recipes\/[a-z0-9-]+-recipe$/),
};

async function handleSearch(params, origin) {
  const q = (params.get('search') || '').trim().slice(0, 100);
  const site = SITES[params.get('site')];
  const n = Math.min(Math.max(Number(params.get('n')) || 10, 1), 30);
  if (!q) return json({ error: 'Type something to search for.' }, 400, origin);
  if (!site) return json({ error: 'Unknown site.' }, 400, origin);
  try {
    return json({ results: await site(q, n) }, 200, origin);
  } catch (e) {
    return json({ error: 'That site’s search isn’t answering right now.' }, 502, origin);
  }
}

/* ================= Household sync =================
 * Each household (a 12-character code) is one Durable Object holding a flat map of
 * items, e.g. "meals|<id>" -> JSON text. Phones send only what changed; the object applies
 * changes one request at a time, so two phones saving at once can't overwrite each other.
 */
import { DurableObject } from 'cloudflare:workers';

const CODE_RE = /^[A-HJ-NP-Z2-9]{12}$/;
const MAX_SYNC_BYTES = 2 * 1024 * 1024;
const MAX_ITEMS = 10000;

export class Household extends DurableObject {
  async snapshot() {
    const rev = (await this.ctx.storage.get('rev')) || 0;
    const items = {};
    for (const [k, v] of await this.ctx.storage.list({ prefix: 'i:' })) items[k.slice(2)] = v;
    return { rev, items };
  }

  async fetch(request) {
    const since = Number(new URL(request.url).searchParams.get('since'));
    if (request.method === 'GET') {
      const rev = (await this.ctx.storage.get('rev')) || 0;
      if (rev === since) return Response.json({ rev });
      return Response.json(await this.snapshot());
    }
    const { changes } = await request.json();
    if (!changes || typeof changes !== 'object') return Response.json({ error: 'Bad changes' }, { status: 400 });
    const puts = {};
    const dels = [];
    for (const [k, v] of Object.entries(changes)) {
      if (typeof k !== 'string' || k.length > 500) continue;
      if (v === null) dels.push(`i:${k}`);
      else if (typeof v === 'string') puts[`i:${k}`] = v;
    }
    const count = (await this.ctx.storage.list({ prefix: 'i:' })).size;
    if (count + Object.keys(puts).length > MAX_ITEMS) return Response.json({ error: 'Too many items' }, { status: 413 });
    const putKeys = Object.keys(puts);
    for (let i = 0; i < putKeys.length; i += 100) {
      const batch = {};
      for (const k of putKeys.slice(i, i + 100)) batch[k] = puts[k];
      await this.ctx.storage.put(batch);
    }
    for (let i = 0; i < dels.length; i += 100) await this.ctx.storage.delete(dels.slice(i, i + 100));
    const rev = ((await this.ctx.storage.get('rev')) || 0) + 1;
    await this.ctx.storage.put('rev', rev);
    return Response.json(await this.snapshot());
  }
}

async function handleSync(request, env, origin) {
  const url = new URL(request.url);
  const code = (url.searchParams.get('h') || '').toUpperCase();
  if (!CODE_RE.test(code)) return json({ error: 'That household code isn’t valid.' }, 400, origin);
  if (request.method === 'POST') {
    const len = Number(request.headers.get('Content-Length') || 0);
    if (len > MAX_SYNC_BYTES) return json({ error: 'Too big' }, 413, origin);
  }
  const stub = env.HOUSEHOLD.get(env.HOUSEHOLD.idFromName(code));
  const res = await stub.fetch(`https://household/?since=${Number(url.searchParams.get('since')) || 0}`, {
    method: request.method,
    body: request.method === 'POST' ? await request.text() : undefined,
  });
  return json(await res.json(), res.status, origin);
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';

    if (request.method === 'OPTIONS') return new Response(null, { headers: corsHeaders(origin) });
    if (!ALLOWED_ORIGINS.includes(origin)) return json({ error: 'Not allowed' }, 403, origin);
    if (new URL(request.url).pathname === '/sync') return handleSync(request, env, origin);
    if (request.method !== 'GET') return json({ error: 'Use GET' }, 405, origin);

    const params = new URL(request.url).searchParams;
    if (params.has('search')) return handleSearch(params, origin);

    let target;
    try {
      target = new URL(params.get('url') || '');
    } catch {
      return json({ error: 'That doesn’t look like a web link.' }, 400, origin);
    }
    return handleRecipe(target, origin);
  },
};
