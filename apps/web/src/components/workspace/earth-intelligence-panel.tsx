'use client';

/**
 * Earth Intelligence Panel:
 * - Live Open-Meteo Historical Climate & Rainfall Chart
 * - Live AWS Earth Search STAC (Sentinel-2 L2A) Catalog + Before/After Swipe Curtain + RGB Spectral Proxy
 * - Live GDELT Geospatial News
 * - Claim vs. Reality Auditor (checks pasted claims against real climate & date-window facts)
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CloudRain,
  ExternalLink,
  Newspaper,
  Satellite,
  ScanSearch,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip as ReTooltip,
  XAxis,
  YAxis,
} from 'recharts';

import { Badge, Button, Textarea } from '@/components/ui';
import type { RegionSelection } from '@/lib/investigation-config';

interface ClimatePoint {
  date: string;
  precipitation_mm: number | null;
  temp_max_c: number | null;
  temp_min_c: number | null;
}

interface StacScene {
  id: string;
  datetime: string;
  cloudCover: number | null;
  platform: string;
  tile: string | null;
  bbox: [number, number, number, number] | null;
  thumbnailUrl: string | null;
  visualUrl: string | null;
}

interface NewsArticle {
  url: string;
  title: string;
  date: string;
  domain: string;
  imageUrl: string | null;
}

function getCentroidAndBbox(region: RegionSelection | null): {
  lat: number;
  lng: number;
  bbox: [number, number, number, number];
} | null {
  if (!region || region.polygon.length === 0) return null;
  const lngs = region.polygon.map((p) => p[0]);
  const lats = region.polygon.map((p) => p[1]);
  const w = Math.min(...lngs);
  const e = Math.max(...lngs);
  const s = Math.min(...lats);
  const n = Math.max(...lats);
  return {
    lat: (s + n) / 2,
    lng: (w + e) / 2,
    bbox: [w, s, e, n],
  };
}

export function EarthIntelligencePanel({
  region,
  timeRange,
  question,
}: {
  region: RegionSelection | null;
  timeRange?: { start: string; end: string };
  question?: string;
}) {
  const [subTab, setSubTab] = useState<'climate' | 'stac' | 'news' | 'auditor'>('climate');

  const geo = useMemo(() => getCentroidAndBbox(region), [region]);
  const start = timeRange?.start ?? '2024-01-01';
  const end = timeRange?.end ?? new Date().toISOString().slice(0, 10);

  // ── 1. Climate state ──
  const [climate, setClimate] = useState<ClimatePoint[]>([]);
  const [climateLoading, setClimateLoading] = useState(false);
  const [climateErr, setClimateErr] = useState<string | null>(null);

  useEffect(() => {
    if (!geo) return;
    let active = true;
    const t = window.setTimeout(() => {
      setClimateLoading(true);
      setClimateErr(null);
      fetch(`/api/earth/climate?lat=${geo.lat}&lng=${geo.lng}&start=${start}&end=${end}`)
        .then((r) => r.json())
        .then((d: { series?: ClimatePoint[]; error?: string }) => {
          if (!active) return;
          if (d.error && !d.series) setClimateErr(d.error);
          setClimate(d.series ?? []);
        })
        .catch(() => active && setClimateErr('Climate archive unreachable.'))
        .finally(() => active && setClimateLoading(false));
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(t);
    };
  }, [geo, start, end]);

  const climateSummary = useMemo(() => {
    if (climate.length === 0) return null;
    const sampled = climate.filter(
      (point): point is ClimatePoint & { precipitation_mm: number } =>
        typeof point.precipitation_mm === 'number' && Number.isFinite(point.precipitation_mm),
    );
    if (sampled.length === 0) return null;
    const totalMm = sampled.reduce((total, point) => total + point.precipitation_mm, 0);
    const peak = sampled.reduce((max, point) => point.precipitation_mm > max.precipitation_mm ? point : max);
    const wetDays = sampled.filter((point) => point.precipitation_mm >= 10).length;
    return { totalMm: Math.round(totalMm), peak, wetDays, sampledDays: sampled.length };
  }, [climate]);

  // ── 2. STAC Sentinel-2 state ──
  const [scenes, setScenes] = useState<StacScene[]>([]);
  const [stacLoading, setStacLoading] = useState(false);
  const [stacErr, setStacErr] = useState<string | null>(null);
  const [beforeId, setBeforeId] = useState<string>('');
  const [afterId, setAfterId] = useState<string>('');
  const [swipePct, setSwipePct] = useState(50);

  useEffect(() => {
    if (!geo) return;
    let active = true;
    const t = window.setTimeout(() => {
      setStacLoading(true);
      setStacErr(null);
      fetch('/api/earth/stac', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bbox: geo.bbox, start, end, maxCloud: 45, limit: 10 }),
      })
        .then((r) => r.json())
        .then((d: { scenes?: StacScene[]; error?: string }) => {
          if (!active) return;
          if (d.error && !d.scenes) setStacErr(d.error);
          const list = d.scenes ?? [];
          setScenes(list);
          if (list.length >= 2) {
            setAfterId(list[0].id);
            setBeforeId(list[list.length - 1].id);
          } else if (list.length === 1) {
            setAfterId(list[0].id);
            setBeforeId(list[0].id);
          }
        })
        .catch(() => active && setStacErr('STAC catalog unreachable.'))
        .finally(() => active && setStacLoading(false));
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(t);
    };
  }, [geo, start, end]);

  const beforeScene = scenes.find((s) => s.id === beforeId) ?? null;
  const afterScene = scenes.find((s) => s.id === afterId) ?? null;

  // ── 3. GDELT News state ──
  const [articles, setArticles] = useState<NewsArticle[]>([]);
  const [newsLoading, setNewsLoading] = useState(false);

  useEffect(() => {
    if (!region?.name) return;
    let active = true;
    const cleanRegion = region.name.replace(/\s*\(\+\d+\s+locations?\)/gi, '').split(',')[0].trim();
    const keywords = question
      ? question
          .replace(/[^\w\s]/g, ' ')
          .split(/\s+/)
          .filter((w) => w.length > 4 && !/^(between|during|cause|caused|these|those|which|where|about|their|flooding|alone|more|than)$/i.test(w))
          .slice(0, 3)
          .join(' ')
      : '';
    const topic = [cleanRegion, keywords].filter(Boolean).join(' ');
    const t = window.setTimeout(() => {
      setNewsLoading(true);
      fetch(`/api/earth/news?q=${encodeURIComponent(topic)}&start=${start}&end=${end}`)
        .then((r) => r.json())
        .then((d: { articles?: NewsArticle[] }) => {
          if (active) setArticles(d.articles ?? []);
        })
        .catch(() => active && setArticles([]))
        .finally(() => active && setNewsLoading(false));
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(t);
    };
  }, [region?.name, question, start, end]);

  // ── 4. Claim Auditor state ──
  const [claimText, setClaimText] = useState('');
  const [auditResult, setAuditResult] = useState<Array<{ check: string; status: 'pass' | 'flag' | 'info'; detail: string }> | null>(null);

  const runClaimAudit = () => {
    const text = claimText.trim();
    if (!text) return;
    const lower = text.toLowerCase();
    const findings: Array<{ check: string; status: 'pass' | 'flag' | 'info'; detail: string }> = [];

    // 1. Check region mention
    const cleanRegionName = (region?.name ?? '').replace(/\s*\(\+\d+\s+locations?\)/gi, '').trim();
    const regionToken = cleanRegionName.split(',')[0].trim().toLowerCase();
    if (regionToken && lower.includes(regionToken)) {
      findings.push({ check: 'Region match', status: 'pass', detail: `Claim references "${cleanRegionName}", matching the active investigation region.` });
    } else if (regionToken) {
      findings.push({ check: 'Region mismatch', status: 'flag', detail: `Claim does not mention "${cleanRegionName}". Verify whether it applies to this ROI.` });
    }

    // 2. Check year / date mentions against investigation time window
    const years = text.match(/\b(19|20)\d{2}\b/g) ?? [];
    const startYear = Number(start.slice(0, 4));
    const endYear = Number(end.slice(0, 4));
    if (years.length > 0) {
      const outOfRange = years.filter((y) => Number(y) < startYear || Number(y) > endYear);
      if (outOfRange.length > 0) {
        findings.push({
          check: 'Date-window mismatch',
          status: 'flag',
          detail: `Claim cites year(s) ${[...new Set(outOfRange)].join(', ')}, outside the investigation window (${start} → ${end}).`,
        });
      } else {
        findings.push({
          check: 'Date-window alignment',
          status: 'pass',
          detail: `Cited year(s) (${[...new Set(years)].join(', ')}) fall within ${start} → ${end}.`,
        });
      }
    } else {
      findings.push({ check: 'Missing dates', status: 'info', detail: 'No explicit year found in the pasted claim — temporal grounding is unverified.' });
    }

    // Rainfall reanalysis supplies context and flags direct dry-vs-deluge contradictions.
    const mentionsRainfall = /\b(rain(fall)?|dry|drought|flood(ing|ed|s)?|deluge|monsoon|inundation)\b/i.test(text);
    const claimsDry = /\b(drought|zero\s+rain(fall)?|no\s+rain(fall)?|no\s+flood(ing|ed|s)?|completely\s+dry)\b/i.test(text);
    const claimsFlood = /\b(flood(ing|ed|s)?|deluge|inundation|heavy\s+rain(fall)?|extreme\s+rain(fall)?)\b/i.test(text) && !/\bno\s+flood(ing|ed|s)?\b/i.test(text);
    if (mentionsRainfall) {
      if (!climateSummary) {
        findings.push({
          check: 'ERA5 rainfall context unavailable',
          status: 'info',
          detail: 'No usable precipitation values are available for this window, so no rainfall comparison was made.',
        });
      } else if (claimsDry && (climateSummary.totalMm > 100 || climateSummary.peak.precipitation_mm >= 20)) {
        findings.push({
          check: 'ERA5 rainfall contradiction',
          status: 'flag',
          detail: `Claim asserts drought / zero rainfall / no flooding, which directly contradicts Open-Meteo ERA5 reanalysis (${climateSummary.totalMm} mm across ${climateSummary.sampledDays} sampled day(s); peak ${climateSummary.peak.precipitation_mm} mm on ${climateSummary.peak.date}).`,
        });
      } else if (claimsFlood && climateSummary.totalMm < 10 && climateSummary.peak.precipitation_mm < 5) {
        findings.push({
          check: 'ERA5 rainfall contradiction',
          status: 'flag',
          detail: `Claim asserts flooding / heavy rainfall, while Open-Meteo ERA5 reanalysis recorded minimal precipitation (${climateSummary.totalMm} mm across ${climateSummary.sampledDays} sampled day(s); peak ${climateSummary.peak.precipitation_mm} mm on ${climateSummary.peak.date}).`,
        });
      } else {
        findings.push({
          check: 'ERA5 rainfall context',
          status: 'info',
          detail: `Open-Meteo ERA5 reports ${climateSummary.totalMm} mm across ${climateSummary.sampledDays} sampled day(s); the peak was ${climateSummary.peak.precipitation_mm} mm on ${climateSummary.peak.date}. This gridded reanalysis is context only and cannot verify local flooding or establish causation.`,
        });
      }
    }

    setAuditResult(findings);
  };

  return (
    <div className="border-t border-line bg-surface">
      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5">
        <div className="flex items-center gap-2">
          <Sparkles className="h-3.5 w-3.5 text-primary" />
          <span className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.14em] text-ink">
            Live Earth Data &amp; Claim Context
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'climate', label: 'Rainfall & Climate', icon: CloudRain },
            { id: 'stac', label: `Sentinel-2 (${scenes.length})`, icon: Satellite },
            { id: 'news', label: `Live News (${articles.length})`, icon: Newspaper },
            { id: 'auditor', label: 'Claim Auditor', icon: ShieldCheck },
          ].map((t) => {
            const Icon = t.icon;
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setSubTab(t.id as typeof subTab)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11.5px] font-medium transition ${
                  active ? 'glass-option-active text-white' : 'glass-option text-ink-dim hover:text-ink'
                }`}
              >
                <Icon className="h-3 w-3" />
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="p-4">
        {/* ── TAB 1: CLIMATE ── */}
        {subTab === 'climate' && (
          <div>
            {!geo ? (
              <p className="text-[12.5px] text-ink-faint">Set a region of interest to load Open-Meteo ERA5 rainfall &amp; temperature.</p>
            ) : climateLoading ? (
              <div className="h-44 animate-pulse rounded-xl bg-elevated" />
            ) : climateErr ? (
              <p className="text-[12.5px] text-warning">{climateErr}</p>
            ) : climate.length === 0 ? (
              <p className="text-[12.5px] text-ink-faint">No climate records returned for this window.</p>
            ) : (
              <div className="space-y-3">
                {climateSummary && (
                  <div className="flex flex-wrap items-center gap-3 text-[12px]">
                    <Badge tone="primary">Open-Meteo ERA5</Badge>
                    <span className="text-ink-dim">
                      Total rainfall ({climateSummary.sampledDays} sampled days): <strong className="text-ink">{climateSummary.totalMm} mm</strong>
                    </span>
                    <span className="text-ink-dim">
                      Peak day: <strong className="text-ink">{climateSummary.peak.precipitation_mm} mm</strong> ({climateSummary.peak.date})
                    </span>
                    <span className="text-ink-dim">
                      Heavy-rain days (≥10 mm): <strong className="text-ink">{climateSummary.wetDays}</strong>
                    </span>
                  </div>
                )}
                <div className="h-44 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={climate.slice(-120)}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(11,12,16,0.08)" />
                      <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#6b7280' }} minTickGap={24} />
                      <YAxis tick={{ fontSize: 10, fill: '#6b7280' }} width={36} unit="mm" />
                      <ReTooltip
                        contentStyle={{
                          background: '#ffffff',
                          border: '1px solid rgba(11,12,16,0.12)',
                          borderRadius: 10,
                          fontSize: 12,
                        }}
                      />
                      <Bar dataKey="precipitation_mm" name="Precipitation (mm)" fill="#0b0c10" radius={[3, 3, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <p className="text-[10.5px] leading-relaxed text-ink-faint">
                  ERA5 is gridded weather reanalysis, not a local rain gauge. Rainfall context alone cannot confirm flooding or explain its cause.
                </p>
              </div>
            )}
          </div>
        )}

        {/* ── TAB 2: STAC + SWIPE CURTAIN + RGB PROXY ── */}
        {subTab === 'stac' && (
          <div className="space-y-4">
            {stacLoading ? (
              <div className="h-40 animate-pulse rounded-xl bg-elevated" />
            ) : stacErr ? (
              <p className="text-[12.5px] text-warning">{stacErr}</p>
            ) : scenes.length === 0 ? (
              <p className="text-[12.5px] text-ink-faint">
                No Sentinel-2 L2A scenes with ≤45% cloud cover found in AWS Earth Search STAC for this region and date range.
              </p>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[12px] text-ink-dim">
                    Live catalog from <strong>AWS Earth Search (Sentinel-2 L2A)</strong> — select two scenes to swipe-compare:
                  </span>
                  <div className="flex flex-wrap items-center gap-2 text-[11.5px]">
                    <select
                      value={beforeId}
                      onChange={(e) => setBeforeId(e.target.value)}
                      className="rounded-lg border border-line bg-elevated px-2 py-1 text-ink"
                      aria-label="Before Sentinel-2 scene"
                    >
                      {scenes.map((s) => (
                        <option key={s.id} value={s.id}>
                          Before: {s.datetime.slice(0, 10)} ({s.cloudCover ?? '?'}% cloud)
                        </option>
                      ))}
                    </select>
                    <select
                      value={afterId}
                      onChange={(e) => setAfterId(e.target.value)}
                      className="rounded-lg border border-line bg-elevated px-2 py-1 text-ink"
                      aria-label="After Sentinel-2 scene"
                    >
                      {scenes.map((s) => (
                        <option key={s.id} value={s.id}>
                          After: {s.datetime.slice(0, 10)} ({s.cloudCover ?? '?'}% cloud)
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Before/After Swipe Curtain */}
                {beforeScene?.thumbnailUrl && afterScene?.thumbnailUrl && (
                  <div className="space-y-2">
                    <div className="relative h-64 w-full overflow-hidden rounded-xl border border-line bg-black/90">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={afterScene.thumbnailUrl}
                        alt={`After ${afterScene.datetime.slice(0, 10)}`}
                        className="absolute inset-0 h-full w-full object-contain"
                      />
                      <div
                        className="absolute inset-0 overflow-hidden"
                        style={{ clipPath: `inset(0 ${100 - swipePct}% 0 0)` }}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={beforeScene.thumbnailUrl}
                          alt={`Before ${beforeScene.datetime.slice(0, 10)}`}
                          className="h-full w-full object-contain"
                        />
                      </div>
                      {/* Divider line */}
                      <div
                        className="pointer-events-none absolute inset-y-0 w-0.5 bg-white shadow-[0_0_8px_rgba(0,0,0,0.8)]"
                        style={{ left: `${swipePct}%` }}
                      />
                      <span className="absolute left-3 top-2 rounded bg-black/70 px-2 py-0.5 font-mono text-[10px] text-white">
                        BEFORE · {beforeScene.datetime.slice(0, 10)}
                      </span>
                      <span className="absolute right-3 top-2 rounded bg-black/70 px-2 py-0.5 font-mono text-[10px] text-white">
                        AFTER · {afterScene.datetime.slice(0, 10)}
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      <SlidersHorizontal className="h-3.5 w-3.5 text-ink-faint" />
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={swipePct}
                        onChange={(e) => setSwipePct(Number(e.target.value))}
                        className="h-1.5 flex-1 cursor-pointer accent-primary"
                        aria-label="Before/after swipe position"
                      />
                      <span className="font-mono text-[11px] text-ink-dim">{swipePct}%</span>
                    </div>
                  </div>
                )}

                {/* RGB Spectral Proxy Widget */}
                {afterScene?.thumbnailUrl && <RgbSpectralProxy imageUrl={afterScene.thumbnailUrl} label={afterScene.datetime.slice(0, 10)} />}

                {/* Scene strip */}
                <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                  {scenes.slice(0, 4).map((s) => (
                    <div key={s.id} className="rounded-xl border border-line bg-elevated p-2.5 text-[11.5px]">
                      {s.thumbnailUrl && (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img src={s.thumbnailUrl} alt={s.id} className="mb-2 h-24 w-full rounded-lg bg-black/80 object-cover" />
                      )}
                      <div className="font-mono text-[10.5px] font-semibold text-ink">{s.datetime.slice(0, 10)}</div>
                      <div className="mt-0.5 flex items-center justify-between text-[10.5px] text-ink-faint">
                        <span>Cloud: {s.cloudCover ?? '?'}%</span>
                        {s.tile && <span>Tile {s.tile}</span>}
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        )}

        {/* ── TAB 3: LIVE GDELT NEWS ── */}
        {subTab === 'news' && (
          <div>
            {newsLoading ? (
              <div className="h-32 animate-pulse rounded-xl bg-elevated" />
            ) : articles.length === 0 ? (
              <p className="text-[12.5px] text-ink-faint">
                No matching English news articles returned by GDELT 2.0 for &ldquo;{region?.name ?? 'this region'}&rdquo; in {start} → {end}.
              </p>
            ) : (
              <div className="space-y-2">
                <div className="font-mono text-[10px] uppercase tracking-wider text-ink-faint">
                  Live articles from GDELT 2.0 Global News
                </div>
                {articles.map((a) => (
                  <a
                    key={a.url}
                    href={a.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="card flex items-start justify-between gap-3 p-3 text-[12.5px]"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="font-medium text-ink">{a.title}</div>
                      <div className="mt-1 font-mono text-[10.5px] text-ink-faint">
                        {a.domain} · {a.date || 'undated'}
                      </div>
                    </div>
                    <ExternalLink className="h-3.5 w-3.5 shrink-0 text-ink-faint" />
                  </a>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ── TAB 4: CLAIM AUDITOR ── */}
        {subTab === 'auditor' && (
          <div className="space-y-3">
            <p className="text-[12.5px] text-ink-dim">
              Paste a news snippet, social post, or report claim. SAATRAAI checks its region, dates, and rainfall assertions against live Open-Meteo ERA5 records.
            </p>
            <Textarea
              rows={3}
              value={claimText}
              onChange={(e) => setClaimText(e.target.value)}
              placeholder="e.g. 'There was zero rainfall in Kerala during August 2018...'"
              aria-label="Claim text to audit"
            />
            <div className="flex items-center gap-2">
              <Button size="sm" variant="primary" icon={<ScanSearch className="h-3.5 w-3.5" />} onClick={runClaimAudit}>
                Audit claim against Earth data
              </Button>
              <button
                type="button"
                onClick={() => setClaimText(`There was zero rainfall in ${region?.name.split(',')[0] ?? 'this region'} in ${end.slice(0, 4)}.`)}
                className="text-[11.5px] text-ink-faint hover:text-ink"
              >
                Try sample false claim
              </button>
            </div>
            {auditResult && (
              <div className="space-y-2.5 pt-1">
                {auditResult.some((r) => r.status === 'flag') && (
                  <div className="rounded-xl border border-danger/40 bg-danger/10 p-3 text-[12.5px] font-medium text-danger">
                    ⚠ Potential False / Contradicted Information Detected — The given claim or hypothesis conflicts with verified Earth data. Please check into it.
                  </div>
                )}
                <ul className="space-y-2">
                  {auditResult.map((r, idx) => (
                  <li
                    key={idx}
                    className={`flex items-start gap-2.5 rounded-xl border p-3 text-[12.5px] ${
                      r.status === 'flag'
                        ? 'border-danger/30 bg-danger/5 text-ink'
                        : r.status === 'pass'
                          ? 'border-success/30 bg-success/5 text-ink'
                          : 'border-line bg-elevated text-ink-dim'
                    }`}
                  >
                    {r.status === 'flag' ? (
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-danger" />
                    ) : r.status === 'pass' ? (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" />
                    ) : (
                      <ScanSearch className="mt-0.5 h-4 w-4 shrink-0 text-ink-faint" />
                    )}
                    <div>
                      <div className="font-semibold">{r.check}</div>
                      <div className="mt-0.5 text-ink-dim">{r.detail}</div>
                    </div>
                  </li>
                ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/** Client-side RGB proxy index inspector on a Sentinel-2 thumbnail (clearly labeled as RGB proxy). */
function RgbSpectralProxy({ imageUrl, label }: { imageUrl: string; label: string }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [stats, setStats] = useState<{ greenPct: number; waterProxyPct: number } | null>(null);
  const [corsBlocked, setCorsBlocked] = useState(false);

  useEffect(() => {
    let active = true;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (!active || !canvasRef.current) return;
      try {
        const canvas = canvasRef.current;
        const w = 160;
        const h = Math.max(80, Math.round((img.height / img.width) * w));
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, w, h);
        const data = ctx.getImageData(0, 0, w, h).data;
        let greenCount = 0;
        let waterCount = 0;
        const total = w * h;
        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          if (g > r + 10 && g > b) greenCount += 1;
          if (b > r + 12 && r < 90 && g < 110) waterCount += 1;
        }
        setStats({
          greenPct: Math.round((greenCount / total) * 1000) / 10,
          waterProxyPct: Math.round((waterCount / total) * 1000) / 10,
        });
        setCorsBlocked(false);
      } catch {
        setCorsBlocked(true);
      }
    };
    img.onerror = () => active && setCorsBlocked(true);
    img.src = imageUrl;
    return () => {
      active = false;
    };
  }, [imageUrl]);

  return (
    <div className="rounded-xl border border-line bg-elevated p-3 text-[12px]">
      <canvas ref={canvasRef} className="hidden" />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-mono text-[10px] uppercase tracking-wider text-ink-dim">
          Visual RGB Spectral Proxy · {label}
        </span>
        <span className="rounded bg-black/5 px-2 py-0.5 font-mono text-[9.5px] text-ink-faint">
          RGB Proxy (not calibrated NIR/SWIR reflectance)
        </span>
      </div>
      {corsBlocked ? (
        <p className="mt-1.5 text-[11.5px] text-ink-faint">Pixel-level RGB proxy unavailable (remote thumbnail CORS policy).</p>
      ) : stats ? (
        <div className="mt-2 flex flex-wrap gap-4 text-[12px]">
          <span>Vegetation-tone pixels: <strong className="text-success">{stats.greenPct}%</strong></span>
          <span>Dark/water-tone pixels: <strong className="text-primary">{stats.waterProxyPct}%</strong></span>
        </div>
      ) : (
        <p className="mt-1.5 text-[11.5px] text-ink-faint">Computing RGB pixel ratios…</p>
      )}
    </div>
  );
}
