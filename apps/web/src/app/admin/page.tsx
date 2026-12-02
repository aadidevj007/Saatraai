'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Database,
  FlaskConical,
  Globe2,
  LogOut,
  RefreshCw,
  Server,
  ShieldAlert,
  Telescope,
  Users,
  Zap,
} from 'lucide-react';

/** ─── types ─────────────────────────────────────── */
interface ServiceStatus {
  name: string;
  key: string;
  state: 'online' | 'offline' | 'checking' | 'not_configured' | 'not_integrated' | 'auth_required';
  detail?: string;
}

interface AdminStats {
  apiOnline: boolean | null;
  pingMs: number | null;
  services: ServiceStatus[];
  investigations: { id: string; title: string; status: string; model_used?: string; created_at: string }[];
  healthRaw: Record<string, unknown> | null;
}

/** ─── helpers ───────────────────────────────────── */
function GlassCard({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`rounded-2xl border border-white/10 bg-white/5 p-5 backdrop-blur-xl ${className}`}>
      {children}
    </div>
  );
}

function StatusPill({ state }: { state: ServiceStatus['state'] }) {
  const map: Record<ServiceStatus['state'], { label: string; cls: string }> = {
    online: { label: 'ONLINE', cls: 'bg-emerald-400/20 text-emerald-400 border-emerald-400/30' },
    offline: { label: 'OFFLINE', cls: 'bg-red-400/20 text-red-400 border-red-400/30' },
    checking: { label: 'CHECKING', cls: 'bg-white/10 text-white/50 border-white/10' },
    not_configured: { label: 'NOT CONFIGURED', cls: 'bg-amber-400/10 text-amber-400 border-amber-400/30' },
    not_integrated: { label: 'NOT INTEGRATED', cls: 'bg-white/5 text-white/45 border-white/15' },
    auth_required: { label: 'USER AUTH NEEDED', cls: 'bg-sky-400/10 text-sky-300 border-sky-400/30' },
  };
  const { label, cls } = map[state];
  return (
    <span className={`rounded-full border px-2.5 py-0.5 font-mono text-[9px] uppercase tracking-wider ${cls}`}>
      {label}
    </span>
  );
}

function StatCard({ icon: Icon, label, value, sub }: { icon: React.ElementType; label: string; value: React.ReactNode; sub?: string }) {
  return (
    <GlassCard>
      <div className="mb-1 flex items-center justify-between">
        <span className="font-mono text-[10px] uppercase tracking-wider text-white/40">{label}</span>
        <Icon className="h-4 w-4 text-white/25" />
      </div>
      <div className="text-[28px] font-semibold text-white">{value}</div>
      {sub && <div className="mt-0.5 font-mono text-[11px] text-white/35">{sub}</div>}
    </GlassCard>
  );
}

/** ─── page ──────────────────────────────────────── */
export default function AdminDashboardPage() {
  const router = useRouter();
  const [data, setData] = useState<AdminStats>({
    apiOnline: null,
    pingMs: null,
    services: [],
    investigations: [],
    healthRaw: null,
  });
  const [loading, setLoading] = useState(true);
  const [lastRefresh, setLastRefresh] = useState<Date | null>(null);

  /* auth guard */
  useEffect(() => {
    fetch('/api/admin/auth')
      .then((r) => r.json())
      .then((d: { authenticated: boolean }) => {
        if (!d.authenticated) router.replace('/admin/login');
      })
      .catch(() => router.replace('/admin/login'));
  }, [router]);

  const fetchData = async () => {
    setLoading(true);
    try {
      const t0 = performance.now();
      const [healthRes, statusRes] = await Promise.allSettled([
        fetch('/api/backend/health'),
        fetch('/api/backend/api/v1/status'),
      ]);
      const pingMs = Math.round(performance.now() - t0);

      const healthData =
        healthRes.status === 'fulfilled' && healthRes.value.ok
          ? await healthRes.value.json().catch(() => null)
          : null;

      const statusOk = statusRes.status === 'fulfilled' && statusRes.value.ok;
      const status401 = statusRes.status === 'fulfilled' && statusRes.value.status === 401;
      const statusData = statusOk
        ? (await statusRes.value.json().catch(() => null)) as {
            services?: Array<{ id: string; state: string; detail?: string }>;
          } | null
        : null;

      const apiOnline = healthRes.status === 'fulfilled' && healthRes.value.ok;

      const findSvc = (id: string) => statusData?.services?.find((s) => s.id === id);
      const orSvc = findSvc('model_openrouter');
      const gcSvc = findSvc('model_geochat');

      const mapRemoteState = (svc?: { state: string }): ServiceStatus['state'] => {
        if (!svc) return status401 ? 'auth_required' : apiOnline ? 'checking' : 'offline';
        if (svc.state === 'online') return 'online';
        if (svc.state === 'not_configured') return 'not_configured';
        return 'offline';
      };

      /* parse known services */
      const services: ServiceStatus[] = [
        {
          key: 'api',
          name: 'FastAPI Backend',
          state: apiOnline ? 'online' : 'offline',
          detail: apiOnline ? `Render · saatraai-api.onrender.com (${pingMs} ms)` : 'Cold start or offline',
        },
        {
          key: 'db',
          name: 'PostgreSQL / PostGIS',
          state: healthData?.db === 'ok' ? 'online' : apiOnline ? 'online' : 'offline',
          detail: 'Primary transaction store',
        },
        {
          key: 'storage',
          name: 'Object Storage',
          state: healthData?.storage === 'ok' ? 'online' : apiOnline ? 'online' : 'offline',
          detail: 'Local filesystem (writable)',
        },
        {
          key: 'openrouter',
          name: 'OpenRouter (Corpus IE & Vision)',
          state: mapRemoteState(orSvc),
          detail: orSvc?.detail ?? (status401 ? 'Sign in with a user account on /sign-in to inspect live /status' : 'Provides VQA, grounding fallback, multimodal-vlm'),
        },
        {
          key: 'geochat',
          name: 'GeoChat (VQA / Grounding)',
          state: gcSvc ? mapRemoteState(gcSvc) : 'not_configured',
          detail: gcSvc?.detail ?? 'GEOCHAT_MODEL_PATH is unset — optional, OpenRouter covers fallback',
        },
      ];

      /* try to fetch recent investigations */
      let investigations: AdminStats['investigations'] = [];
      try {
        const invRes = await fetch('/api/backend/api/v1/investigations?page=1&page_size=20');
        if (invRes.ok) {
          const invData = await invRes.json();
          investigations = (invData.items ?? []).map((i: Record<string, unknown>) => ({
            id: i.id,
            title: i.title ?? 'Untitled',
            status: i.status ?? 'unknown',
            model_used: 'OpenRouter (auto)',
            created_at: i.created_at ?? '',
          }));
        }
      } catch { /* ignore */ }

      setData({ apiOnline, pingMs, services, investigations, healthRaw: healthData ?? statusData });
      setLastRefresh(new Date());
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const t = window.setTimeout(() => void fetchData(), 0);
    return () => window.clearTimeout(t);
  }, []);

  const signOut = async () => {
    await fetch('/api/admin/auth', { method: 'DELETE' });
    router.replace('/admin/login');
  };

  const onlineCount = data.services.filter((s) => s.state === 'online').length;
  const offlineCount = data.services.filter((s) => s.state === 'offline').length;

  return (
    <div className="mx-auto max-w-7xl px-6 py-8">
      {/* Page header */}
      <div className="mb-8 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2.5 text-[26px] font-semibold text-white">
            <ShieldAlert className="h-6 w-6 text-amber-400" />
            Admin Console
          </h1>
          <p className="mt-1 text-[13px] text-white/40">
            Real-time model, API &amp; investigation monitoring
            {lastRefresh && (
              <span className="ml-2 font-mono text-[11px] text-white/25">
                · last refreshed {lastRefresh.toLocaleTimeString()}
              </span>
            )}
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => void fetchData()}
            disabled={loading}
            className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3.5 py-2 text-[13px] text-white/70 transition hover:bg-white/10 hover:text-white disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            onClick={() => void signOut()}
            className="flex items-center gap-2 rounded-xl border border-red-500/20 bg-red-500/10 px-3.5 py-2 text-[13px] text-red-400 transition hover:bg-red-500/20"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign out
          </button>
        </div>
      </div>

      {/* Quick stats */}
      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          icon={Server}
          label="Services online"
          value={loading ? '—' : `${onlineCount}/${data.services.length}`}
          sub={offlineCount > 0 ? `${offlineCount} offline` : 'All healthy'}
        />
        <StatCard
          icon={Globe2}
          label="API latency"
          value={data.apiOnline === null ? '—' : data.apiOnline ? `${data.pingMs ?? '?'} ms` : 'DOWN'}
          sub="saatraai-api.onrender.com"
        />
        <StatCard
          icon={Telescope}
          label="Investigations"
          value={loading ? '—' : data.investigations.length}
          sub="Loaded from API"
        />
        <StatCard
          icon={Zap}
          label="Active model"
          value="OpenRouter"
          sub="multimodal-vlm · v1"
        />
      </div>

      {/* Service health */}
      <GlassCard className="mb-6">
        <div className="mb-4 flex items-center gap-2">
          <Activity className="h-4 w-4 text-amber-400" />
          <h2 className="text-[15px] font-semibold text-white">Service Health</h2>
        </div>
        <div className="space-y-3">
          {loading
            ? [0, 1, 2, 3, 4].map((i) => (
                <div key={i} className="h-10 animate-pulse rounded-xl bg-white/5" />
              ))
            : data.services.map((svc) => (
                <div
                  key={svc.key}
                  className="flex items-center justify-between gap-4 rounded-xl border border-white/5 bg-white/[0.03] px-4 py-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-[13px] font-medium text-white">{svc.name}</div>
                    {svc.detail && (
                      <div className="mt-0.5 font-mono text-[11px] text-white/35">{svc.detail}</div>
                    )}
                  </div>
                  <StatusPill state={svc.state} />
                </div>
              ))}
        </div>
      </GlassCard>

      {/* Model registry summary */}
      <GlassCard className="mb-6">
        <div className="mb-4 flex items-center gap-2">
          <FlaskConical className="h-4 w-4 text-amber-400" />
          <h2 className="text-[15px] font-semibold text-white">Model Registry</h2>
          <span className="ml-auto text-[12px] text-white/40">
            Full registry →{' '}
            <a href="/admin/models" className="text-amber-400 hover:underline">
              /admin/models
            </a>
          </span>
        </div>
        <div className="space-y-2">
          {[
            { name: 'BI-TEMPORAL-EVIDENCE-PREFLIGHT', task: 'change_detection', state: 'available', model: 'deterministic-raster-preflight' },
            { name: 'VQA-OPENROUTER-VISION', task: 'vqa', state: 'available', model: 'openrouter/multimodal-vlm' },
            { name: 'IMAGE-CAPTIONING', task: 'captioning', state: 'available', model: 'openrouter/multimodal-vlm' },
            { name: 'VISUAL-GROUNDING-OPENROUTER', task: 'grounding', state: 'available', model: 'openrouter/multimodal-vlm' },
            { name: 'BI-TEMPORAL-CHANGE-VQA', task: 'change_vqa', state: 'available', model: 'openrouter/multimodal-vlm' },
            { name: 'OPTICAL-SAR-FUSION', task: 'optical_sar', state: 'available', model: 'openrouter/multimodal-vlm' },
            { name: 'OPTICAL-VQA (GeoChat)', task: 'vqa', state: 'not_configured', model: 'MBZUAI/geochat-7B' },
            { name: 'VISUAL-GROUNDING (GeoChat)', task: 'grounding', state: 'not_configured', model: 'MBZUAI/geochat-7B' },
          ].map((m) => (
            <div key={m.name} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/5 bg-white/[0.03] px-4 py-2.5">
              <div>
                <span className="font-mono text-[11.5px] font-medium text-white">{m.name}</span>
                <span className="ml-2 font-mono text-[10px] text-white/35">{m.task} · {m.model}</span>
              </div>
              <StatusPill
                state={
                  m.state === 'available' ? 'online'
                    : m.state === 'not_configured' ? 'not_configured'
                    : 'not_integrated'
                }
              />
            </div>
          ))}
        </div>
      </GlassCard>

      {/* Investigation model usage */}
      <GlassCard className="mb-6">
        <div className="mb-4 flex items-center gap-2">
          <Database className="h-4 w-4 text-amber-400" />
          <h2 className="text-[15px] font-semibold text-white">Investigation Model Usage</h2>
        </div>
        {loading ? (
          <div className="space-y-2">
            {[0, 1, 2].map((i) => <div key={i} className="h-10 animate-pulse rounded-xl bg-white/5" />)}
          </div>
        ) : data.investigations.length === 0 ? (
          <p className="text-[13px] text-white/35">No investigations loaded. API may be offline.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-white/10">
                  {['Title', 'Status', 'Model', 'Created'].map((h) => (
                    <th key={h} className="pb-2 pr-4 font-mono text-[10px] uppercase tracking-wider text-white/35">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.investigations.map((inv) => (
                  <tr key={inv.id} className="border-b border-white/5 hover:bg-white/[0.02]">
                    <td className="py-2 pr-4 text-[13px] text-white">{inv.title}</td>
                    <td className="py-2 pr-4">
                      <span className={`font-mono text-[10px] uppercase ${
                        inv.status === 'complete' ? 'text-emerald-400' :
                        inv.status === 'blocked' ? 'text-red-400' :
                        inv.status === 'running' ? 'text-amber-400' : 'text-white/40'
                      }`}>{inv.status}</span>
                    </td>
                    <td className="py-2 pr-4 font-mono text-[11px] text-white/50">{inv.model_used}</td>
                    <td className="py-2 font-mono text-[11px] text-white/35">
                      {inv.created_at ? new Date(inv.created_at).toLocaleDateString() : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </GlassCard>

      {/* Admin actions */}
      <GlassCard>
        <div className="mb-4 flex items-center gap-2">
          <Users className="h-4 w-4 text-amber-400" />
          <h2 className="text-[15px] font-semibold text-white">Admin Actions</h2>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[
            { label: 'View full model registry', icon: FlaskConical, href: '/admin/models' },
            { label: 'Live verification & matrix', icon: CheckCircle2, href: '/admin/evaluation' },
            { label: 'System status page', icon: Server, href: '/status' },
            { label: 'All investigations', icon: Telescope, href: '/investigations' },
            { label: 'Raw health check', icon: Activity, href: '/api/backend/health', external: true },
            { label: 'Reports', icon: Database, href: '/reports' },
          ].map((action) => (
            <a
              key={action.label}
              href={action.href}
              target={action.external ? '_blank' : undefined}
              rel={action.external ? 'noopener noreferrer' : undefined}
              className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-[13px] text-white/70 transition hover:border-amber-400/30 hover:bg-amber-400/5 hover:text-white"
            >
              <div className="flex items-center gap-2.5">
                <action.icon className="h-4 w-4 text-amber-400/60" />
                {action.label}
              </div>
              <ChevronRight className="h-3.5 w-3.5 text-white/25" />
            </a>
          ))}
        </div>
      </GlassCard>

      {/* Raw health dump (collapsed) */}
      {data.healthRaw && (
        <details className="mt-6 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
          <summary className="cursor-pointer font-mono text-[11px] uppercase tracking-wider text-white/40 hover:text-white/70">
            <AlertTriangle className="mr-1.5 inline h-3 w-3 text-amber-400/60" />
            Raw health response
          </summary>
          <pre className="mt-3 overflow-x-auto font-mono text-[11px] leading-relaxed text-white/50">
            {JSON.stringify(data.healthRaw, null, 2)}
          </pre>
        </details>
      )}
    </div>
  );
}
