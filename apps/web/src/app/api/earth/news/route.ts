import { NextRequest, NextResponse } from 'next/server';

export const maxDuration = 15;

interface NewsArticle {
  url: string;
  title: string;
  date: string;
  domain: string;
  imageUrl: string | null;
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

async function fetchGoogleNewsRss(query: string): Promise<NewsArticle[]> {
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-IN&gl=IN&ceid=IN:en`;
  const res = await fetch(url, { next: { revalidate: 1800 } });
  if (!res.ok) return [];
  const xml = await res.text();
  const items = xml.match(/<item>[\s\S]*?<\/item>/g) ?? [];
  const out: NewsArticle[] = [];
  for (const item of items.slice(0, 8)) {
    const titleMatch = item.match(/<title>([\s\S]*?)<\/title>/);
    const linkMatch = item.match(/<link>([\s\S]*?)<\/link>/);
    const pubMatch = item.match(/<pubDate>([\s\S]*?)<\/pubDate>/);
    const srcMatch = item.match(/<source[^>]*>([\s\S]*?)<\/source>/);
    if (!titleMatch || !linkMatch) continue;
    const rawDate = pubMatch?.[1]?.trim() ?? '';
    const parsedDate = rawDate ? new Date(rawDate) : null;
    const date = parsedDate && !Number.isNaN(parsedDate.getTime()) ? parsedDate.toISOString().slice(0, 10) : '';
    out.push({
      title: decodeXmlEntities(titleMatch[1].trim()),
      url: linkMatch[1].trim(),
      date,
      domain: srcMatch?.[1] ? decodeXmlEntities(srcMatch[1].trim()) : 'Google News',
      imageUrl: null,
    });
  }
  return out;
}

/**
 * Proxy to GDELT 2.0 Doc API with automatic fallback to Google News RSS for historical or narrow queries.
 */
export async function GET(req: NextRequest) {
  const rawQ = req.nextUrl.searchParams.get('q')?.trim() ?? '';
  const start = req.nextUrl.searchParams.get('start') ?? '';
  const end = req.nextUrl.searchParams.get('end') ?? '';

  if (!rawQ) {
    return NextResponse.json({ error: 'Query q is required.' }, { status: 400 });
  }

  // Strip UI annotations like "(+11 locations)"
  const q = rawQ.replace(/\s*\(\+\d+\s+locations?\)/gi, '').trim();

  const url = new URL('https://api.gdeltproject.org/api/v2/doc/doc');
  url.searchParams.set('query', `${q} sourcelang:english`);
  url.searchParams.set('mode', 'ArtList');
  url.searchParams.set('maxrecords', '8');
  url.searchParams.set('format', 'json');
  url.searchParams.set('sort', 'HybridRel');

  if (/^\d{4}-\d{2}-\d{2}$/.test(start)) {
    url.searchParams.set('startdatetime', `${start.replace(/-/g, '')}000000`);
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(end)) {
    url.searchParams.set('enddatetime', `${end.replace(/-/g, '')}235959`);
  }

  try {
    const res = await fetch(url.toString(), { next: { revalidate: 1800 } });
    if (res.ok) {
      const text = await res.text();
      const data = JSON.parse(text) as {
        articles?: Array<{
          url?: string;
          title?: string;
          seendate?: string;
          domain?: string;
          socialimage?: string;
        }>;
      };
      const articles: NewsArticle[] = (data.articles ?? [])
        .filter((a) => a.url && a.title)
        .map((a) => ({
          url: a.url!,
          title: a.title!,
          date: a.seendate ? `${a.seendate.slice(0, 4)}-${a.seendate.slice(4, 6)}-${a.seendate.slice(6, 8)}` : '',
          domain: a.domain ?? 'news',
          imageUrl: a.socialimage || null,
        }));
      if (articles.length > 0) {
        return NextResponse.json({ source: 'GDELT 2.0 Global News', articles });
      }
    }
  } catch {
    /* fall through to Google News RSS */
  }

  // Fallback for historical windows (>90 days) where GDELT ArtList returns 0
  try {
    const yearHint = /^\d{4}/.test(end) ? ` ${end.slice(0, 4)}` : '';
    const rssArticles = await fetchGoogleNewsRss(`${q}${yearHint}`);
    return NextResponse.json({
      source: 'Google News RSS',
      articles: rssArticles,
    });
  } catch (err) {
    return NextResponse.json({
      source: 'News lookup',
      articles: [],
      unavailable: true,
      error: err instanceof Error ? err.message : 'News lookup failed',
    });
  }
}
