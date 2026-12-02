'use client';

/** Admin Model Registry — live /tools registry & system status (owner-only). */

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ChevronDown, ChevronRight, Radar } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';

import { errorMessage, providerApi, toolApi } from '@/lib/api';
import type { RegisteredTool } from '@/lib/api/types';

export default function AdminModelsPage() {
  const router = useRouter();
  const [expanded, setExpanded] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/admin/auth')
      .then((r) => r.json())
      .then((d: { authenticated: boolean }) => {
        if (!d.authenticated) router.replace('/admin/login');
      })
      .catch(() => router.replace('/admin/login'));
  }, [router]);

  const toolsQuery = useQuery({ queryKey: ['tools'], queryFn: async () => (await toolApi.list()).tools });
  const statusQuery = useQuery({ queryKey: ['system-status'], queryFn: () => providerApi.status(), retry: false });

  const geochatService = statusQuery.data?.services.find((s) => s.id === 'model_geochat');
  const openrouterService = statusQuery.data?.services.find((s) => s.id === 'model_openrouter');
  const allTools = toolsQuery.data ?? [];

  const renderToolCard = (tool: RegisteredTool) => {
    const integrated = tool.model_name !== 'unintegrated';
    const isGeoChat = tool.model_name.toLowerCase().includes('geochat');
    const isOpenRouter = tool.model_name.toLowerCase().includes('openrouter');
    const activeState = isGeoChat ? geochatService?.state : isOpenRouter ? openrouterService?.state : 'online';
    const activeDetail = isGeoChat ? geochatService?.detail : isOpenRouter ? openrouterService?.detail : undefined;
    const runtimeUnavailable = (isGeoChat || isOpenRouter) && activeState === 'not_configured';
    const runtimeDegraded = (isGeoChat || isOpenRouter) && activeState === 'degraded';

    const badgeLabel = !integrated
      ? 'NOT INTEGRATED'
      : runtimeUnavailable
        ? 'NOT CONFIGURED'
        : runtimeDegraded
          ? 'UNAVAILABLE'
          : !isGeoChat && !isOpenRouter
            ? 'AVAILABLE'
            : activeState === 'online'
              ? 'AVAILABLE'
              : 'CHECKING';

    const badgeCls =
      badgeLabel === 'AVAILABLE'
        ? 'border-emerald-400/30 bg-emerald-400/15 text-emerald-300'
        : badgeLabel === 'CHECKING'
          ? 'border-white/20 bg-white/10 text-white/70'
          : 'border-amber-400/30 bg-amber-400/15 text-amber-300';

    const open = expanded === tool.name;

    return (
      <div key={tool.name} className="rounded-2xl border border-white/10 bg-white/5 p-5 backdrop-blur-xl">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-[13px] font-semibold text-white">{tool.name}</span>
              <span className={`rounded-full border px-2.5 py-0.5 font-mono text-[9.5px] uppercase tracking-wider ${badgeCls}`}>
                {badgeLabel}
              </span>
            </div>
            <p className="mt-1 font-mono text-[11px] text-white/45">
              {tool.task_type} · {tool.model_name} @ {tool.version}
            </p>
          </div>
          <button
            onClick={() => setExpanded(open ? null : tool.name)}
            className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[11.5px] text-white/70 transition hover:bg-white/10 hover:text-white"
          >
            Schemas {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
          </button>
        </div>

        <div className="mt-4 grid gap-3 border-t border-white/10 pt-3 sm:grid-cols-3">
          <div>
            <div className="font-mono text-[9.5px] uppercase tracking-wider text-white/35">Task</div>
            <div className="mt-0.5 text-[12px] text-white/80">{tool.task_type}</div>
          </div>
          <div>
            <div className="font-mono text-[9.5px] uppercase tracking-wider text-white/35">Modalities</div>
            <div className="mt-0.5 text-[12px] text-white/80">{tool.accepted_modalities.join(', ') || '—'}</div>
          </div>
          <div>
            <div className="font-mono text-[9.5px] uppercase tracking-wider text-white/35">Runtime state</div>
            <div className="mt-0.5 text-[12px] text-white/80">{activeDetail ?? badgeLabel}</div>
          </div>
        </div>

        {open && (
          <div className="mt-4 grid gap-3 border-t border-white/10 pt-3 sm:grid-cols-2">
            <div>
              <div className="mb-1 font-mono text-[10px] uppercase tracking-wider text-white/40">Parameter schema</div>
              <pre className="overflow-x-auto rounded-xl border border-white/10 bg-black/40 p-3 font-mono text-[10.5px] text-white/70">
                {JSON.stringify(tool.parameter_schema, null, 2)}
              </pre>
            </div>
            <div>
              <div className="mb-1 font-mono text-[10px] uppercase tracking-wider text-white/40">Output schema</div>
              <pre className="overflow-x-auto rounded-xl border border-white/10 bg-black/40 p-3 font-mono text-[10.5px] text-white/70">
                {JSON.stringify(tool.output_schema, null, 2)}
              </pre>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href="/admin" className="mb-2 inline-flex items-center gap-1.5 text-[12px] text-white/50 hover:text-white">
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Admin Console
          </Link>
          <h1 className="flex items-center gap-2 text-[22px] font-semibold text-white">
            <Radar className="h-5 w-5 text-amber-400" /> Admin Model Registry
          </h1>
          <p className="mt-1 text-[13px] text-white/45">
            Live registered analysis tools, provider availability, and I/O schemas.
          </p>
        </div>
      </div>

      {toolsQuery.isPending ? (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-28 animate-pulse rounded-2xl bg-white/5" />
          ))}
        </div>
      ) : toolsQuery.isError ? (
        <div className="rounded-2xl border border-red-500/30 bg-red-500/10 p-5 text-[13px] text-red-300">
          Failed to load model registry: {errorMessage(toolsQuery.error)}
        </div>
      ) : (
        <div className="space-y-4">{allTools.map(renderToolCard)}</div>
      )}
    </div>
  );
}
