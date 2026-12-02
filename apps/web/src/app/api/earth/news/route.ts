import { NextRequest, NextResponse } from 'next/server';

export const maxDuration = 15;

function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
}

/**
 * Proxy to GDELT 2.0 Doc API for real, dated geospatial news articles.
 */
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams.get('q')?.trim() ?? '';
  const start = req.nextUrl.searchParams.get('start') ?? '';
  const end = req.nextUrl.searchParams.get('end') ?? '';

  if (!q || q.length > 500) {
    return NextResponse.json({ error: 'Query q is required and must be at most 500 characters.' }, { status: 400 });
  }
  if ((start && !isIsoDate(start)) || (end && !isIsoDate(end)) || (start && end && start > end)) {
    return NextResponse.json({ error: 'start and end must be valid dates in YYYY-MM-DD order.' }, { status: 400 });
  }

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
    if (!res.ok) {
      return NextResponse.json({ articles: [], unavailable: true, error: `GDELT returned ${res.status}` });
    }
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

    const articles = (data.articles ?? [])
      .filter((a) => a.url && a.title)
      .map((a) => ({
        url: a.url!,
        title: a.title!,
        date: a.seendate ? `${a.seendate.slice(0, 4)}-${a.seendate.slice(4, 6)}-${a.seendate.slice(6, 8)}` : '',
        domain: a.domain ?? 'news',
        imageUrl: a.socialimage || null,
      }));

    return NextResponse.json({
      source: 'GDELT 2.0 Global News',
      articles,
    });
  } catch (err) {
    return NextResponse.json({
      source: 'GDELT 2.0 Global News',
      articles: [],
      unavailable: true,
      error: err instanceof Error ? err.message : 'News lookup failed',
    });
  }
}
