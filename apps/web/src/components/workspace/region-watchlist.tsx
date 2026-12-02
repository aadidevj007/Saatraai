'use client';

/** Region Watchlist & Live Weather Anomaly Checker (uses Open-Meteo ERA5 recent archive). */

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, BellRing, CloudRain, Plus, Radar, Trash2 } from 'lucide-react';

import { Badge, Button, Input } from '@/components/ui';

interface WatchRegion {
  id: string;
  name: string;
  lat: number;
  lng: number;
  lastRainMm?: number | null;
  lastPeakMm?: number | null;
  checkedAt?: string;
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

  const checkLive = async (item: WatchRegion) => {
    setCheckingId(item.id);
    try {
      const end = new Date(Date.now() - 5 * 86_400_000).toISOString().slice(0, 10);
      const start = new Date(Date.now() - 19 * 86_400_000).toISOString().slice(0, 10);
      const res = await fetch(`/api/earth/climate?lat=${item.lat}&lng=${item.lng}&start=${start}&end=${end}`);
      const data = (await res.json()) as { series?: Array<{ precipitation_mm: number }> };
      const series = data.series ?? [];
      const total = Math.round(series.reduce((acc, p) => acc + (p.precipitation_mm ?? 0), 0));
      const peak = Math.round(Math.max(0, ...series.map((p) => p.precipitation_mm ?? 0)) * 10) / 10;
      setRegions((prev) =>
        prev.map((r) =>
          r.id === item.id
            ? { ...r, lastRainMm: total, lastPeakMm: peak, checkedAt: new Date().toLocaleTimeString() }
            : r,
        ),
      );
    } finally {
      setCheckingId(null);
    }
  };

  const addRegion = () => {
    const lat = Number(newLat);
    const lng = Number(newLng);
    if (!newName.trim() || !Number.isFinite(lat) || !Number.isFinite(lng)) return;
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
            <BellRing className="h-4 w-4 text-primary" /> Region Watchlist &amp; Live Anomaly Monitor
          </h2>
          <p className="mt-0.5 text-[12.5px] text-ink-faint">
            Check recent 14-day Open-Meteo ERA5 rainfall totals for watched regions and launch an investigation from any spike.
          </p>
        </div>
      </div>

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
          const isHeavy = typeof item.lastPeakMm === 'number' && item.lastPeakMm >= 25;
          return (
            <div key={item.id} className="card flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[14px] font-semibold text-ink">{item.name}</span>
                  <span className="font-mono text-[10.5px] text-ink-faint">
                    {item.lat.toFixed(2)}°, {item.lng.toFixed(2)}°
                  </span>
                  {typeof item.lastRainMm === 'number' && (
                    <Badge tone={isHeavy ? 'warning' : 'success'}>
                      <CloudRain className="mr-1 inline h-3 w-3" />
                      {item.lastRainMm} mm / 14d (peak {item.lastPeakMm} mm)
                    </Badge>
                  )}
                </div>
                {item.checkedAt && (
                  <div className="mt-1 font-mono text-[10px] text-ink-faint">Checked at {item.checkedAt} · Open-Meteo ERA5</div>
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
                  Check live
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  icon={<ArrowRight className="h-3.5 w-3.5" />}
                  onClick={() =>
                    router.push(
                      `/investigations/new?q=${encodeURIComponent(
                        `What recent rainfall or land-surface anomalies occurred in ${item.name}?`,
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
