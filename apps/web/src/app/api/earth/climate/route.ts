import { NextRequest, NextResponse } from 'next/server';

export const maxDuration = 20;

function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
}

/**
 * Proxy to Open-Meteo Historical Weather Archive (ERA5 reanalysis).
 * Returns real daily precipitation and temperature for the investigation region & time range.
 */
export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const latParam = searchParams.get('lat');
  const lngParam = searchParams.get('lng');
  const lat = latParam === null || latParam.trim() === '' ? Number.NaN : Number(latParam);
  const lng = lngParam === null || lngParam.trim() === '' ? Number.NaN : Number(lngParam);
  const start = searchParams.get('start') ?? '';
  const end = searchParams.get('end') ?? '';

  if (
    !Number.isFinite(lat) || lat < -90 || lat > 90 ||
    !Number.isFinite(lng) || lng < -180 || lng > 180 ||
    !isIsoDate(start) || !isIsoDate(end) || start > end
  ) {
    return NextResponse.json({ error: 'Provide valid coordinates and dates in YYYY-MM-DD order.' }, { status: 400 });
  }

  // Open-Meteo Archive lags ~5 days behind today; clamp end_date to yesterday if in the future
  const latestAvailable = new Date(Date.now() - 5 * 86_400_000).toISOString().slice(0, 10);
  const clampedEnd = end > latestAvailable ? latestAvailable : end;
  if (start > clampedEnd) {
    return NextResponse.json({ error: `No archive data is available for dates after ${latestAvailable}.` }, { status: 400 });
  }
  const clampedStart = start;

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
      precipitation_mm: precip[i] ?? null,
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
