'use client';

/** Region watchlist for recent Open-Meteo ERA5 rainfall context. */

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, CloudRain, Plus, Radar, Trash2 } from 'lucide-react';

import { Badge, Button, Input } from '@/components/ui';

interface WatchRegion {
  id: string;
  name: string;
  lat: number;
  lng: number;
  lastRainMm?: number | null;
  lastPeakMm?: number | null;
  checkedAt?: string;
  checkError?: string;
}

const DEFAULT_WATCHLIST: WatchRegion[] = [
  { id: 'w-kerala', name: 'Kerala, India', lat: 10.8505, lng: 76.2711 },
  { id: 'w-sundarbans', name: 'Sundarbans, India/Bangladesh', lat: 21.9497, lng: 89.1833 },
  { id: 'w-chennai', name: 'Chennai, India', lat: 13.0827, lng: 80.2707 },
];

export function RegionWatchlist() {
  const router = useRouter();
  const [regions, setRegions] = useState<WatchRegion[]>(DEFAULT_WATCHLIST);
  const [checkingId, setCheckingId] = useState<string | null>(null);
  const [newName, setNewName] = useState('');
  const [newLat, setNewLat] = useState('');
  const [newLng, setNewLng] = useState('');
  const [inputError, setInputError] = useState<string | null>(null);

  const checkLive = async (item: WatchRegion) => {
    setCheckingId(item.id);
    try {
      const end = new Date(Date.now() - 5 * 86_400_000).toISOString().slice(0, 10);
      const start = new Date(Date.now() - 19 * 86_400_000).toISOString().slice(0, 10);
      const res = await fetch(`/api/earth/climate?lat=${item.lat}&lng=${item.lng}&start=${start}&end=${end}`);
      const data = (await res.json()) as {
        series?: Array<{ precipitation_mm: number | null }>;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error ?? 'Rainfall archive unavailable.');
      const series = data.series ?? [];
      const sampled = series.filter(
        (point): point is { precipitation_mm: number } =>
          typeof point.precipitation_mm === 'number' && Number.isFinite(point.precipitation_mm),
      );
      setRegions((prev) =>
        prev.map((r) =>
          r.id === item.id
            ? sampled.length > 0
              ? {
                  ...r,
                  lastRainMm: Math.round(sampled.reduce((acc, point) => acc + point.precipitation_mm, 0)),
                  lastPeakMm: Math.round(Math.max(...sampled.map((point) => point.precipitation_mm)) * 10) / 10,
                  checkedAt: new Date().toLocaleTimeString(),
                  checkError: undefined,
                }
              : { ...r, lastRainMm: null, lastPeakMm: null, checkError: 'No usable rainfall values returned.' }
            : r,
        ),
      );
    } catch (error) {
      setRegions((prev) => prev.map((region) =>
        region.id === item.id
          ? { ...region, checkError: error instanceof Error ? error.message : 'Rainfall archive unavailable.' }
          : region,
      ));
    } finally {
      setCheckingId(null);
    }
  };

  const addRegion = () => {
    const lat = Number(newLat);
    const lng = Number(newLng);
    if (!newName.trim() || !newLat.trim() || !newLng.trim() || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      setInputError('Enter a region name, latitude, and longitude.');
      return;
    }
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      setInputError('Latitude must be −90 to 90 and longitude −180 to 180.');
      return;
    }
    setInputError(null);
    setRegions((prev) => [
      { id: `w-${Date.now()}`, name: newName.trim(), lat, lng },
      ...prev,
    ]);
    setNewName('');
    setNewLat('');
    setNewLng('');
  };

  return (
    <div className="mt-10">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-[15px] font-semibold text-ink">
            <CloudRain className="h-4 w-4 text-primary" /> Recent Rainfall Context
          </h2>
          <p className="mt-0.5 text-[12.5px] text-ink-faint">
            Check recent 14-day Open-Meteo ERA5 rainfall estimates for watched points. These gridded estimates are context, not flood alerts or local gauge readings.
          </p>
        </div>
      </div>
      {inputError && <p className="mb-3 text-[11.5px] text-danger">{inputError}</p>}

      {/* quick add */}
      <div className="mb-4 flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-white/75 p-3 backdrop-blur-xl">
        <Input
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="Region name (e.g. Assam, India)"
          className="h-9 min-w-44 flex-1"
          aria-label="Watchlist region name"
        />
        <Input
          value={newLat}
          onChange={(e) => setNewLat(e.target.value)}
          placeholder="Lat (e.g. 26.2)"
          className="h-9 w-28"
          aria-label="Watchlist latitude"
        />
        <Input
          value={newLng}
          onChange={(e) => setNewLng(e.target.value)}
          placeholder="Lng (e.g. 92.9)"
          className="h-9 w-28"
          aria-label="Watchlist longitude"
        />
        <Button size="sm" variant="secondary" icon={<Plus className="h-3.5 w-3.5" />} onClick={addRegion}>
          Watch
        </Button>
      </div>

      {/* vertical list */}
      <div className="grid gap-3">
        {regions.map((item) => {
          return (
            <div key={item.id} className="card flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[14px] font-semibold text-ink">{item.name}</span>
                  <span className="font-mono text-[10.5px] text-ink-faint">
                    {item.lat.toFixed(2)}°, {item.lng.toFixed(2)}°
                  </span>
                  {typeof item.lastRainMm === 'number' && (
                    <Badge tone="primary">
                      <CloudRain className="mr-1 inline h-3 w-3" />
                      {item.lastRainMm} mm / 14d (peak {item.lastPeakMm} mm)
                    </Badge>
                  )}
                </div>
                {item.checkedAt && (
                  <div className="mt-1 font-mono text-[10px] text-ink-faint">Checked at {item.checkedAt} · Open-Meteo ERA5</div>
                )}
                {item.checkError && (
                  <div className="mt-1 text-[11px] text-warning">{item.checkError}</div>
                )}
              </div>

              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  loading={checkingId === item.id}
                  icon={<Radar className="h-3.5 w-3.5" />}
                  onClick={() => void checkLive(item)}
                >
                  Check recent rainfall
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  icon={<ArrowRight className="h-3.5 w-3.5" />}
                  onClick={() =>
                    router.push(
                      `/investigations/new?q=${encodeURIComponent(
                        `What rainfall totals does Open-Meteo ERA5 report for ${item.name} over the recent 14-day period, and what other evidence would be needed to assess local flooding?`,
                      )}`,
                    )
                  }
                >
                  Investigate
                </Button>
                <button
                  type="button"
                  onClick={() => setRegions((prev) => prev.filter((r) => r.id !== item.id))}
                  className="rounded-lg p-1.5 text-ink-faint transition hover:bg-elevated hover:text-danger"
                  aria-label={`Remove ${item.name} from watchlist`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
