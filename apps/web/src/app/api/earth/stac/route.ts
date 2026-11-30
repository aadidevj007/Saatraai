import { NextRequest, NextResponse } from 'next/server';

export const maxDuration = 20;

/**
 * Proxy to AWS Earth Search STAC API (public Sentinel-2 L2A catalog).
 * Returns real satellite scene metadata, cloud cover, footprints, and preview thumbnails.
 */
export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as {
    bbox?: [number, number, number, number];
    start?: string;
    end?: string;
    maxCloud?: number;
    limit?: number;
  };

  const bbox = body.bbox;
  const start = body.start;
  const end = body.end;
  if (!Array.isArray(bbox) || bbox.length !== 4 || !start || !end) {
    return NextResponse.json({ error: 'bbox [w,s,e,n], start, and end are required.' }, { status: 400 });
  }

  const maxCloud = typeof body.maxCloud === 'number' ? body.maxCloud : 45;
  const limit = Math.min(16, typeof body.limit === 'number' ? body.limit : 10);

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
