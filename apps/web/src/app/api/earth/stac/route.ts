import { NextRequest, NextResponse } from 'next/server';

export const maxDuration = 20;

function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
}

/**
 * Proxy to AWS Earth Search STAC API (public Sentinel-2 L2A catalog).
 * Returns real satellite scene metadata, cloud cover, footprints, and preview thumbnails.
 */
export async function POST(req: NextRequest) {
  const rawBody: unknown = await req.json().catch(() => null);
  const body = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as {
    bbox?: [number, number, number, number];
    start?: string;
    end?: string;
    maxCloud?: number;
    limit?: number;
  };

  const bbox = body.bbox;
  const start = body.start;
  const end = body.end;
  if (
    !Array.isArray(bbox) ||
    bbox.length !== 4 ||
    !bbox.every((coordinate) => typeof coordinate === 'number' && Number.isFinite(coordinate)) ||
    !start ||
    !end
  ) {
    return NextResponse.json({ error: 'A numeric bbox [west,south,east,north], start, and end are required.' }, { status: 400 });
  }

  const [west, south, east, north] = bbox;
  if (west < -180 || east > 180 || south < -90 || north > 90 || west >= east || south >= north) {
    return NextResponse.json({ error: 'bbox coordinates must be ordered and within longitude/latitude bounds.' }, { status: 400 });
  }
  if (!isIsoDate(start) || !isIsoDate(end) || start > end) {
    return NextResponse.json({ error: 'start and end must be valid dates in YYYY-MM-DD order.' }, { status: 400 });
  }

  const maxCloud = typeof body.maxCloud === 'number' ? body.maxCloud : 45;
  const limit = Math.min(16, typeof body.limit === 'number' ? body.limit : 10);
  if (!Number.isFinite(maxCloud) || maxCloud < 0 || maxCloud > 100) {
    return NextResponse.json({ error: 'maxCloud must be between 0 and 100.' }, { status: 400 });
  }
  if (!Number.isInteger(limit) || limit < 1) {
    return NextResponse.json({ error: 'limit must be an integer between 1 and 16.' }, { status: 400 });
  }

  try {
    const res = await fetch('https://earth-search.aws.element84.com/v1/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        collections: ['sentinel-2-l2a'],
        bbox,
        datetime: `${start}T00:00:00Z/${end}T23:59:59Z`,
        limit,
        query: {
          'eo:cloud_cover': { lte: maxCloud },
        },
        sortby: [{ field: 'properties.datetime', direction: 'desc' }],
      }),
    });

    if (!res.ok) {
      return NextResponse.json({ error: `STAC catalog returned ${res.status}`, unavailable: true }, { status: 502 });
    }

    const data = (await res.json()) as {
      features?: Array<{
        id: string;
        bbox?: [number, number, number, number];
        properties?: {
          datetime?: string;
          'eo:cloud_cover'?: number;
          platform?: string;
          's2:mgrs_tile'?: string;
        };
        assets?: {
          thumbnail?: { href?: string };
          rendered_preview?: { href?: string };
          visual?: { href?: string };
        };
      }>;
    };

    const isWebImage = (url?: string): string | null => {
      if (!url) return null;
      const clean = url.split('?')[0].toLowerCase();
      if (clean.endsWith('.jp2') || clean.endsWith('.tif') || clean.endsWith('.tiff')) return null;
      return url;
    };

    const scenes = (data.features ?? []).map((f) => ({
      id: f.id,
      datetime: f.properties?.datetime ?? '',
      cloudCover: typeof f.properties?.['eo:cloud_cover'] === 'number' ? Math.round(f.properties['eo:cloud_cover'] * 10) / 10 : null,
      platform: f.properties?.platform ?? 'sentinel-2',
      tile: f.properties?.['s2:mgrs_tile'] ?? null,
      bbox: f.bbox ?? null,
      thumbnailUrl: isWebImage(f.assets?.thumbnail?.href) ?? isWebImage(f.assets?.rendered_preview?.href),
      visualUrl: f.assets?.visual?.href ?? null,
    }));

    return NextResponse.json({
      provider: 'AWS Earth Search STAC (Sentinel-2 L2A)',
      scenes,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'STAC search failed', unavailable: true },
      { status: 502 },
    );
  }
}
