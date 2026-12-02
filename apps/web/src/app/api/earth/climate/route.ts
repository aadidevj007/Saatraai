import { NextRequest, NextResponse } from 'next/server';

export const maxDuration = 20;

/**
 * Proxy to Open-Meteo Historical Weather Archive (ERA5 reanalysis).
 * Returns real daily precipitation and temperature for the investigation region & time range.
 */
export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const lat = Number(searchParams.get('lat'));
  const lng = Number(searchParams.get('lng'));
  const start = searchParams.get('start') ?? '';
  const end = searchParams.get('end') ?? '';

  if (!Number.isFinite(lat) || !Number.isFinite(lng) || !/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end)) {
    return NextResponse.json({ error: 'Invalid lat, lng, start, or end parameters.' }, { status: 400 });
  }

  // Open-Meteo Archive lags ~5 days behind today; clamp end_date to yesterday if in the future
  const yesterday = new Date(Date.now() - 5 * 86_400_000).toISOString().slice(0, 10);
  const clampedEnd = end > yesterday ? yesterday : end;
  const clampedStart = start > clampedEnd ? clampedEnd : start;

  const url = new URL('https://archive-api.open-meteo.com/v1/archive');
  url.searchParams.set('latitude', lat.toFixed(4));
  url.searchParams.set('longitude', lng.toFixed(4));
  url.searchParams.set('start_date', clampedStart);
  url.searchParams.set('end_date', clampedEnd);
  url.searchParams.set('daily', 'precipitation_sum,temperature_2m_max,temperature_2m_min');
  url.searchParams.set('timezone', 'UTC');

  try {
    const res = await fetch(url.toString(), { next: { revalidate: 3600 } });
    if (!res.ok) {
      return NextResponse.json({ error: `Open-Meteo returned ${res.status}`, unavailable: true }, { status: 502 });
    }
    const data = (await res.json()) as {
      daily?: {
        time?: string[];
        precipitation_sum?: (number | null)[];
        temperature_2m_max?: (number | null)[];
        temperature_2m_min?: (number | null)[];
      };
    };

    const times = data.daily?.time ?? [];
    const precip = data.daily?.precipitation_sum ?? [];
    const tmax = data.daily?.temperature_2m_max ?? [];
    const tmin = data.daily?.temperature_2m_min ?? [];

    const series = times.map((date, i) => ({
      date,
      precipitation_mm: precip[i] ?? 0,
      temp_max_c: tmax[i] ?? null,
      temp_min_c: tmin[i] ?? null,
    }));

    return NextResponse.json({
      source: 'Open-Meteo ERA5 Archive',
      lat,
      lng,
      start: clampedStart,
      end: clampedEnd,
      series,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Climate fetch failed', unavailable: true },
      { status: 502 },
    );
  }
}
