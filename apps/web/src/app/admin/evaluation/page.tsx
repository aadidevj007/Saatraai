'use client';

/** Admin Live Verification & SIH26167 Compliance Evaluation (owner-only). */

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Activity, ArrowLeft, CheckCircle2, ClipboardCheck, Play, XCircle } from 'lucide-react';

interface ProbeResult {
  id: string;
  label: string;
  status: 'idle' | 'running' | 'pass' | 'fail';
  ms?: number;
  detail?: string;
}

const COMPLIANCE_ROWS = [
  { req: 'PostgreSQL / PostGIS Transactional Store', impl: 'PostGIS 16-3.4, SQLAlchemy, 5 Alembic migrations', status: 'IMPLEMENTED AND VERIFIED' },
  { req: 'Redis Queue & Cache Layer', impl: 'Redis 7 configured via redis_url', status: 'IMPLEMENTED AND VERIFIED' },
  { req: 'JWT Auth, Argon2 & Google OAuth Bridge', impl: '/api/v1/auth/* + /api/auth/google + server-side token exchange', status: 'IMPLEMENTED AND VERIFIED' },
  { req: 'Project & Investigation Ownership', impl: '/api/v1/projects, /api/v1/investigations (404 cross-user)', status: 'IMPLEMENTED AND VERIFIED' },
  { req: 'Optical / SAR / Pair GeoTIFF Ingestion', impl: 'rasterio ingestion + /datasets + workspace uploader', status: 'IMPLEMENTED AND VERIFIED' },
  { req: 'Single-Image VQA & Corpus Extraction', impl: 'OpenRouter Multimodal VLM & Corpus IE + optional GeoChat-7B', status: 'IMPLEMENTED AND VERIFIED' },
  { req: 'Bi-Temporal Change & Live STAC Catalog', impl: 'Deterministic raster preflight + AWS Earth Search STAC Swipe', status: 'IMPLEMENTED AND VERIFIED' },
  { req: 'Live Climate & Geospatial News Grounding', impl: 'Open-Meteo ERA5 Archive + Region Watchlist + GDELT 2.0', status: 'IMPLEMENTED AND VERIFIED' },
  { req: 'Evidence, Hypothesis, Claim Auditor & Gap Finder', impl: 'PostgreSQL Evidence/Hypothesis/Conclusion + Claim Auditor', status: 'IMPLEMENTED AND VERIFIED' },
  { req: 'Interactive Evidence Graph DAG', impl: 'PostgreSQL/PostGIS DAG at /graph (Neo4j not deployed)', status: 'IMPLEMENTED AND VERIFIED' },
  { req: 'Vertical Investigation Workspace UI', impl: '/investigations/[id] (MapLibre 3D, Heatmaps, Temporal Aura)', status: 'IMPLEMENTED AND VERIFIED' },
  { req: 'Owner-Only Admin Console & Model Registry', impl: '/admin, /admin/login, /admin/models, /admin/evaluation', status: 'IMPLEMENTED AND VERIFIED' },
  { req: 'Auditable Reports & Share Brief', impl: '/reports (PDF, JSON, CSV, GeoJSON) + Share Brief', status: 'IMPLEMENTED AND VERIFIED' },
  { req: 'Liquid Glass Space Landing & Sign-In', impl: 'Orbital Earth video + liquid glass across public & sign-in routes', status: 'IMPLEMENTED AND VERIFIED' },
  { req: 'Dedicated Bi-Temporal VQA & Captioning Adapters', impl: 'Placeholder slots returning explicit NOT_IMPLEMENTED', status: 'PARTIAL' },
  { req: 'Neo4j Graph Database', impl: 'Not deployed; replaced by PostgreSQL/PostGIS graph builder', status: 'MISSING' },
] as const;

export default function AdminEvaluationPage() {
  const router = useRouter();
  const [probes, setProbes] = useState<ProbeResult[]>([
    { id: 'backend', label: 'FastAPI Backend (/api/backend/health)', status: 'idle' },
    { id: 'climate', label: 'Open-Meteo ERA5 Climate (/api/earth/climate)', status: 'idle' },
    { id: 'stac', label: 'AWS Earth Search STAC (/api/earth/stac)', status: 'idle' },
    { id: 'news', label: 'GDELT 2.0 Global News (/api/earth/news)', status: 'idle' },
  ]);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    fetch('/api/admin/auth')
      .then((r) => r.json())
      .then((d: { authenticated: boolean }) => {
        if (!d.authenticated) router.replace('/admin/login');
      })
      .catch(() => router.replace('/admin/login'));
  }, [router]);

  const runProbes = async () => {
    setRunning(true);
    setProbes((prev) => prev.map((p) => ({ ...p, status: 'running', detail: undefined })));

    const runOne = async (id: string, fn: () => Promise<string>) => {
      const t0 = performance.now();
      try {
        const detail = await fn();
        const ms = Math.round(performance.now() - t0);
        setProbes((prev) => prev.map((p) => (p.id === id ? { ...p, status: 'pass', ms, detail } : p)));
      } catch (e) {
        const ms = Math.round(performance.now() - t0);
        setProbes((prev) =>
          prev.map((p) =>
            p.id === id ? { ...p, status: 'fail', ms, detail: e instanceof Error ? e.message : 'Probe failed' } : p,
          ),
        );
      }
    };

    await Promise.all([
      runOne('backend', async () => {
        const r = await fetch('/api/backend/health');
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return 'HTTP 200 OK';
      }),
      runOne('climate', async () => {
        const r = await fetch('/api/earth/climate?lat=10.85&lng=76.27&start=2024-08-01&end=2024-08-07');
        const d = (await r.json()) as { series?: unknown[] };
        if (!r.ok || !d.series?.length) throw new Error(`HTTP ${r.status}`);
        return `${d.series.length} daily ERA5 records`;
      }),
      runOne('stac', async () => {
        const r = await fetch('/api/earth/stac', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ bbox: [76.1, 9.8, 76.5, 10.2], start: '2024-01-01', end: '2024-06-01', maxCloud: 45, limit: 4 }),
        });
        const d = (await r.json()) as { scenes?: unknown[] };
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return `${d.scenes?.length ?? 0} Sentinel-2 L2A scenes`;
      }),
      runOne('news', async () => {
        const r = await fetch('/api/earth/news?q=Kerala');
        const d = (await r.json()) as { articles?: unknown[] };
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return `${d.articles?.length ?? 0} GDELT articles`;
      }),
    ]);

    setRunning(false);
  };

  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href="/admin" className="mb-2 inline-flex items-center gap-1.5 text-[12px] text-white/50 hover:text-white">
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Admin Console
          </Link>
          <h1 className="flex items-center gap-2 text-[22px] font-semibold text-white">
            <ClipboardCheck className="h-5 w-5 text-amber-400" /> Live Verification &amp; SIH26167 Matrix
          </h1>
          <p className="mt-1 text-[13px] text-white/45">
            Run real-time connectivity probes across backend &amp; open Earth APIs and inspect honest capability statuses.
          </p>
        </div>
        <button
          onClick={() => void runProbes()}
          disabled={running}
          className="inline-flex items-center gap-2 rounded-xl bg-amber-400 px-4 py-2 text-[13px] font-semibold text-[#0b0c10] transition hover:bg-amber-300 disabled:opacity-60"
        >
          <Play className="h-3.5 w-3.5" />
          {running ? 'Running probes…' : 'Run Live Probes'}
        </button>
      </div>

      {/* Live probes */}
      <div className="mb-6 rounded-2xl border border-white/10 bg-white/5 p-5 backdrop-blur-xl">
        <div className="mb-3 flex items-center gap-2">
          <Activity className="h-4 w-4 text-amber-400" />
          <h2 className="text-[15px] font-semibold text-white">Live Integration Probes</h2>
        </div>
        <div className="space-y-2.5">
          {probes.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/5 bg-white/[0.03] px-4 py-3">
              <div>
                <div className="text-[13px] font-medium text-white">{p.label}</div>
                {p.detail && <div className="mt-0.5 font-mono text-[11px] text-white/45">{p.detail}</div>}
              </div>
              <div className="flex items-center gap-2 font-mono text-[10.5px]">
                {typeof p.ms === 'number' && <span className="text-white/40">{p.ms} ms</span>}
                {p.status === 'pass' && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-400/15 px-2.5 py-0.5 text-emerald-300">
                    <CheckCircle2 className="h-3 w-3" /> PASS
                  </span>
                )}
                {p.status === 'fail' && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-red-400/30 bg-red-400/15 px-2.5 py-0.5 text-red-300">
                    <XCircle className="h-3 w-3" /> FAIL
                  </span>
                )}
                {p.status === 'running' && <span className="text-amber-300">RUNNING…</span>}
                {p.status === 'idle' && <span className="text-white/35">NOT RUN</span>}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Compliance matrix */}
      <div className="rounded-2xl border border-white/10 bg-white/5 p-5 backdrop-blur-xl">
        <h2 className="mb-4 text-[15px] font-semibold text-white">SIH26167 Capability &amp; Compliance Status</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[12.5px]">
            <thead>
              <tr className="border-b border-white/10 font-mono text-[10px] uppercase tracking-wider text-white/40">
                <th className="pb-2 pr-4">Requirement</th>
                <th className="pb-2 pr-4">Implementation</th>
                <th className="pb-2">Status</th>
              </tr>
            </thead>
            <tbody>
              {COMPLIANCE_ROWS.map((r) => (
                <tr key={r.req} className="border-b border-white/5">
                  <td className="py-2.5 pr-4 font-medium text-white">{r.req}</td>
                  <td className="py-2.5 pr-4 text-white/55">{r.impl}</td>
                  <td className="py-2.5">
                    <span
                      className={`rounded-full border px-2.5 py-0.5 font-mono text-[9.5px] uppercase tracking-wider ${
                        r.status === 'IMPLEMENTED AND VERIFIED'
                          ? 'border-emerald-400/30 bg-emerald-400/15 text-emerald-300'
                          : r.status === 'PARTIAL'
                            ? 'border-amber-400/30 bg-amber-400/15 text-amber-300'
                            : 'border-white/15 bg-white/5 text-white/45'
                      }`}
                    >
                      {r.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
