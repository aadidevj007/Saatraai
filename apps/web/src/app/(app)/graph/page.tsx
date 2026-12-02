'use client';

/** Evidence graph — layered DAG over real investigation records. */

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  FlaskConical,
  GitMerge,
  Layers,
  Lightbulb,
  MapPin,
  SearchCheck,
  Waypoints,
} from 'lucide-react';

import { usePageTitle } from '@/components/shell/shell-context';
import { Badge, ButtonLink, EmptyState, LoadingState, Panel, Select } from '@/components/ui';
import { graphApi } from '@/lib/api';
import type { GraphEdge, GraphNode } from '@/lib/analysis/graph';
import { useInvestigations } from '@/lib/hooks/queries';
import { useWorkspaceModel } from '@/lib/hooks/use-workspace-model';
import { cn, formatDateTime, round } from '@/lib/utils';
import { DESIGN_COLORS } from '@/lib/design-tokens';

const COLUMN_ORDER: GraphNode['type'][] = ['question', 'dataset', 'analysis', 'model', 'evidence', 'hypothesis', 'conclusion'];

const TYPE_STYLE: Record<GraphNode['type'], { color: string; label: string }> = {
  question: { color: DESIGN_COLORS.primary, label: 'Question' },
  dataset: { color: DESIGN_COLORS.warning, label: 'Dataset' },
  analysis: { color: DESIGN_COLORS.accent, label: 'Analysis' },
  model: { color: '#3d9bb9', label: 'Model' },
  evidence: { color: DESIGN_COLORS.warning, label: 'Evidence' },
  hypothesis: { color: DESIGN_COLORS.primaryDim, label: 'Hypothesis' },
  conclusion: { color: DESIGN_COLORS.success, label: 'Conclusion' },
};

const EDGE_COLOR: Record<string, string> = {
  SUPPORTS: DESIGN_COLORS.success,
  CONTRADICTS: DESIGN_COLORS.danger,
  WEAKENS: DESIGN_COLORS.primaryDim,
  PRODUCES: DESIGN_COLORS.accent,
  ROUTES_TO: DESIGN_COLORS.accent,
  EXECUTES: '#3d9bb9',
  INPUT_TO: DESIGN_COLORS.warning,
  ANSWERS: DESIGN_COLORS.primary,
  CONCLUDES: DESIGN_COLORS.success,
  ASSOCIATED_WITH: DESIGN_COLORS.neutral,
};

const COL_WIDTH = 315;
const ROW_HEIGHT = 178;
const NODE_W = 265;
const NODE_H = 154;

const STEP_HEADER: Record<GraphNode['type'], { step: string; title: string; color: string; bg: string }> = {
  question: { step: 'STEP 1', title: 'QUERY & SCOPE', color: '#2563eb', bg: '#eff6ff' },
  dataset: { step: 'STEP 2A', title: 'DATASETS & SCENES', color: '#d97706', bg: '#fffbeb' },
  analysis: { step: 'STEP 2B', title: 'SPECIALIZED ANALYSIS', color: '#7c3aed', bg: '#f5f3ff' },
  model: { step: 'STEP 2C', title: 'MODELS & TOOLS', color: '#0284c7', bg: '#f0f9ff' },
  evidence: { step: 'STEP 3', title: 'EVIDENCE & PROVENANCE', color: '#ea580c', bg: '#fff7ed' },
  hypothesis: { step: 'STEP 4', title: 'HYPOTHESIS EVALUATION', color: '#0891b2', bg: '#ecfeff' },
  conclusion: { step: 'STEP 5', title: 'BALANCE & CONCLUSION', color: '#059669', bg: '#ecfdf5' },
};

export default function EvidenceGraphPage() {
  const router = useRouter();
  usePageTitle('Evidence Graph');

  const investigationsQuery = useInvestigations({ page: 1, page_size: 50 });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [viewBox, setViewBox] = useState({ x: 0, y: 0, w: 1100, h: 620 });
  const [activeNode, setActiveNode] = useState<GraphNode | null>(null);

  /* deep link ?inv=… */
  useEffect(() => {
    const t = window.setTimeout(() => {
      const inv = new URLSearchParams(window.location.search).get('inv');
      if (inv) setSelectedId(inv);
    }, 0);
    return () => window.clearTimeout(t);
  }, []);

  /* default to first investigation */
  useEffect(() => {
    const t = window.setTimeout(() => {
      if (!selectedId && investigationsQuery.data?.items.length) {
        setSelectedId(investigationsQuery.data.items[0].id);
      }
    }, 0);
    return () => window.clearTimeout(t);
  }, [investigationsQuery.data, selectedId]);

  const { model, bundle } = useWorkspaceModel(selectedId ?? undefined);

  const graph = useMemo(
    () =>
      graphApi.build({
        queries: model.queries,
        images: model.images,
        executions: model.executions,
        evidence: model.evidence,
        hypotheses: model.hypotheses,
        conclusions: model.conclusions,
      }),
    [model],
  );

  /* layered layout */
  const layout = useMemo(() => {
    const columns = new Map<GraphNode['type'], GraphNode[]>();
    for (const type of COLUMN_ORDER) columns.set(type, []);
    for (const node of graph.nodes) columns.get(node.type)!.push(node);

    let maxRows = 0;
    for (const list of columns.values()) maxRows = Math.max(maxRows, list.length);

    const positions = new Map<string, { x: number; y: number }>();
    COLUMN_ORDER.forEach((type, colIndex) => {
      const list = columns.get(type)!;
      const totalHeight = list.length * ROW_HEIGHT;
      list.forEach((node, rowIndex) => {
        positions.set(node.id, {
          x: 40 + colIndex * COL_WIDTH,
          y: (maxRows * ROW_HEIGHT - totalHeight) / 2 + rowIndex * ROW_HEIGHT + 30,
        });
      });
    });

    const width = 80 + COLUMN_ORDER.length * COL_WIDTH;
    const height = Math.max(280, maxRows * ROW_HEIGHT + 120);
    return { positions, width, height, columns };
  }, [graph]);

  const nodeById = useMemo(() => new Map(graph.nodes.map((n) => [n.id, n])), [graph]);

  /* auto-fit viewBox to populated nodes whenever graph changes */
  useEffect(() => {
    if (graph.nodes.length === 0) return;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const n of graph.nodes) {
      const p = layout.positions.get(n.id);
      if (!p) continue;
      minX = Math.min(minX, p.x);
      minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x + NODE_W);
      maxY = Math.max(maxY, p.y + NODE_H);
    }
    if (!Number.isFinite(minX)) return;
    const padX = 60;
    const padY = 86;
    const w = Math.max(920, maxX - minX + padX * 2);
    const h = Math.max(520, maxY - minY + padY + 40);
    const t = window.setTimeout(() => {
      setViewBox({ x: minX - padX, y: Math.min(0, minY - padY), w, h });
    }, 0);
    return () => window.clearTimeout(t);
  }, [graph.nodes, layout.positions]);

  /* pan + zoom */
  const dragRef = useRef<{ x: number; y: number; vx: number; vy: number } | null>(null);

  const investigations = investigationsQuery.data?.items ?? [];

  const pipelineSteps = useMemo(() => {
    const inv = bundle.investigation;
    const cfg = bundle.config;
    const qText = model.queries[0]?.text ?? cfg?.question ?? inv?.configuration?.question ?? inv?.title ?? 'Pending query';
    const locs = cfg?.extractedLocations ?? inv?.configuration?.extracted_locations ?? [];
    const locSummary = locs.length > 0
      ? locs.slice(0, 4).map((l) => l.name).join(', ') + (locs.length > 4 ? ` (+${locs.length - 4})` : '')
      : cfg?.region?.name ?? 'No locations extracted';
    const dateWin = cfg?.timeRange ? `${cfg.timeRange.start} → ${cfg.timeRange.end}` : 'No date window';
    const supporting = model.evidence.filter((e) => e.polarity === 'supporting').length;
    const contradicting = model.evidence.filter((e) => e.polarity === 'contradicting').length;
    const neutral = model.evidence.filter((e) => e.polarity === 'neutral' || e.polarity === 'insufficient').length;
    const topConclusion = model.conclusions[0];

    return [
      {
        step: 1,
        title: 'Query Understanding',
        icon: BookOpen,
        status: model.queries.length > 0 || inv ? 'done' : 'pending',
        detail: truncate(qText, 120),
        meta: `${model.queries.length} query · mode ${cfg?.mode ?? 'deep'}`,
      },
      {
        step: 2,
        title: 'Location / Temporal Extraction',
        icon: MapPin,
        status: locs.length > 0 || cfg?.region ? 'done' : 'pending',
        detail: `${locSummary} · Window: ${dateWin}`,
        meta: `${locs.filter((l) => l.geocoded).length}/${locs.length} geocoded`,
      },
      {
        step: 3,
        title: 'Investigation Planning',
        icon: ClipboardList,
        status: cfg?.region || cfg?.timeRange ? 'done' : 'pending',
        detail: `ROI scoped to ${cfg?.region?.name ?? 'region'} with Sentinel-2 STAC, Open-Meteo ERA5, and News verification.`,
        meta: cfg?.region ? 'ROI active' : 'Awaiting ROI',
      },
      {
        step: 4,
        title: 'Hypothesis Generation',
        icon: Lightbulb,
        status: model.hypotheses.length > 0 ? 'done' : 'pending',
        detail: model.hypotheses[0]?.statement ? truncate(model.hypotheses[0].statement, 120) : 'No hypotheses generated yet.',
        meta: `${model.hypotheses.length} hypotheses`,
      },
      {
        step: 5,
        title: 'Evidence Planning',
        icon: CheckCircle2,
        status: model.hypotheses.length > 0 ? 'done' : 'pending',
        detail: cfg?.evidencePlan?.length
          ? truncate(cfg.evidencePlan.join(' · '), 120)
          : 'Paired supporting + falsification checks across corpus claims, rainfall reanalysis, and imagery.',
        meta: `${model.evidence.length} recorded`,
      },
      {
        step: 6,
        title: 'Multimodal Acquisition',
        icon: Layers,
        status: model.images.length > 0 || model.evidence.length > 0 ? 'done' : 'active',
        detail: `${model.images.length} scene(s) ingested; live ERA5 rainfall, Sentinel-2 STAC & news feeds linked in workspace.`,
        meta: `${model.images.length} scenes`,
      },
      {
        step: 7,
        title: 'Specialized Analysis',
        icon: FlaskConical,
        status: model.executions.length > 0 || model.evidence.length > 0 ? 'done' : 'pending',
        detail: `${model.executions.length} execution run(s) recorded across corpus IE and spatial attribution.`,
        meta: `${model.executions.length} runs`,
      },
      {
        step: 8,
        title: 'Hypothesis Testing / Fusion',
        icon: GitMerge,
        status: model.evidence.length > 0 ? 'done' : 'pending',
        detail: `Fused ${supporting} supporting, ${contradicting} contradicting, and ${neutral} neutral finding(s).`,
        meta: `${model.evidence.length} total findings`,
      },
      {
        step: 9,
        title: 'Falsification Search',
        icon: SearchCheck,
        status: contradicting > 0 ? 'done' : model.evidence.length > 0 ? 'active' : 'pending',
        detail: contradicting > 0
          ? `${contradicting} contradicting finding(s) detected and surfaced for review.`
          : 'No contradicting corpus evidence yet — use Claim Auditor in Workspace to test against live ERA5 rainfall.',
        meta: `${contradicting} conflicts`,
      },
      {
        step: 10,
        title: 'Confidence / Graph Generation',
        icon: BarChart3,
        status: model.conclusions.length > 0 || graph.nodes.length > 0 ? 'done' : 'pending',
        detail: topConclusion
          ? truncate(topConclusion.summary, 115)
          : `Graph assembled with ${graph.nodes.length} nodes and ${graph.edges.length} edges.`,
        meta: model.confidence ? `${round(model.confidence.overall * 100)}% reliability` : `${graph.nodes.length} nodes`,
      },
    ];
  }, [bundle.investigation, bundle.config, model, graph.nodes.length, graph.edges.length]);

  return (
    <div className="mx-auto flex max-w-[1500px] flex-col gap-5 px-6 py-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-[22px] font-semibold text-ink">
            <Waypoints className="h-5 w-5 text-primary" /> Evidence Graph
          </h1>
          <p className="mt-1 text-[13px] text-ink-dim">
            See how your questions, scenes, runs, and findings connect. Click any node for details.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Select
            value={selectedId ?? ''}
            onChange={(e) => {
              setSelectedId(e.target.value || null);
              setActiveNode(null);
            }}
            aria-label="Select investigation"
            className="w-72 py-1.5 leading-normal"
          >
            <option value="">Select investigation…</option>
            {investigations.map((inv) => (
              <option key={inv.id} value={inv.id}>
                {inv.title}
              </option>
            ))}
          </Select>
          {selectedId && (
            <ButtonLink href={`/investigations/${selectedId}`} variant="secondary" icon={<ArrowRight className="h-3.5 w-3.5" />}>
              Workspace
            </ButtonLink>
          )}
        </div>
      </div>

      {investigationsQuery.isPending ? (
        <div className="mt-6"><LoadingState label="Loading investigations…" /></div>
      ) : investigations.length === 0 ? (
        <div className="mt-6">
          <EmptyState
            title="No investigations yet"
            description="Create an investigation to build its evidence graph."
            action={{ label: 'New investigation', onClick: () => router.push('/investigations/new') }}
          />
        </div>
      ) : !selectedId ? (
        <div className="mt-6">
          <EmptyState title="Select an investigation" description="Pick one above to assemble its evidence graph from persisted records." />
        </div>
      ) : bundle.isLoading ? (
        <div className="mt-6"><LoadingState label="Assembling graph…" /></div>
      ) : graph.nodes.length === 0 ? (
        <div className="mt-6">
          <EmptyState
            title="No records to graph yet"
            description="Questions, scenes, executions, evidence, hypotheses and conclusions appear here as they are recorded."
          />
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
          {/* graph canvas */}
          <Panel className="relative h-[540px] overflow-hidden lg:h-[600px]" bodyClassName="h-full p-0">
            <svg
              className="h-full w-full cursor-grab active:cursor-grabbing"
              viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.w} ${viewBox.h}`}
              onWheel={(e) => {
                const factor = e.deltaY > 0 ? 1.1 : 0.9;
                setViewBox((v) => {
                  const w = Math.min(3200, Math.max(480, v.w * factor));
                  const h = Math.min(2200, Math.max(280, v.h * factor));
                  return { ...v, w, h };
                });
              }}
              onPointerDown={(e) => {
                dragRef.current = { x: e.clientX, y: e.clientY, vx: viewBox.x, vy: viewBox.y };
                (e.target as Element).setPointerCapture?.(e.pointerId);
              }}
              onPointerMove={(e) => {
                const drag = dragRef.current;
                if (!drag) return;
                const scale = viewBox.w / (e.currentTarget.clientWidth || 1);
                setViewBox((v) => ({ ...v, x: drag.vx - (e.clientX - drag.x) * scale, y: drag.vy - (e.clientY - drag.y) * scale }));
              }}
              onPointerUp={() => (dragRef.current = null)}
              onPointerLeave={() => (dragRef.current = null)}
              role="img"
              aria-label="Evidence graph"
            >
              <defs>
                <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                  <path d="M 0 0 L 10 5 L 0 10 z" fill={DESIGN_COLORS.neutral} />
                </marker>
              </defs>

              {/* Step header badges above populated columns */}
              <g>
                {COLUMN_ORDER.map((type, colIndex) => {
                  const list = layout.columns.get(type) ?? [];
                  if (list.length === 0) return null;
                  const hdr = STEP_HEADER[type];
                  const x = 40 + colIndex * COL_WIDTH;
                  return (
                    <foreignObject key={`hdr-${type}`} x={x} y={-48} width={NODE_W} height={46}>
                      <div
                        className="flex h-full flex-col justify-center rounded-lg border-2 px-3 py-1 text-center shadow-xs"
                        style={{ borderColor: hdr.color, backgroundColor: hdr.bg }}
                      >
                        <div className="font-mono text-[9px] font-bold tracking-[0.16em]" style={{ color: hdr.color }}>
                          {hdr.step}
                        </div>
                        <div className="truncate text-[11px] font-bold tracking-wide text-slate-900">
                          {hdr.title}
                        </div>
                      </div>
                    </foreignObject>
                  );
                })}
              </g>

              {/* orthogonal elbow edges */}
              <g>
                {graph.edges.map((edge) => {
                  const from = layout.positions.get(edge.source);
                  const to = layout.positions.get(edge.target);
                  if (!from || !to) return null;
                  const x1 = from.x + NODE_W;
                  const y1 = from.y + NODE_H / 2;
                  const x2 = to.x;
                  const y2 = to.y + NODE_H / 2;
                  const mx = x1 + (x2 - x1) / 2;
                  return (
                    <path
                      key={edge.id}
                      d={`M ${x1} ${y1} L ${mx} ${y1} L ${mx} ${y2} L ${x2} ${y2}`}
                      fill="none"
                      stroke={EDGE_COLOR[edge.type] ?? DESIGN_COLORS.neutral}
                      strokeWidth={edge.type === 'SUPPORTS' || edge.type === 'CONCLUDES' ? 2.2 : 1.7}
                      strokeOpacity={0.78}
                      strokeDasharray={edge.type === 'CONTRADICTS' ? '6 4' : undefined}
                      markerEnd="url(#arrow)"
                    >
                      <title>{edge.type}</title>
                    </path>
                  );
                })}
              </g>

              {/* detailed structured decision-tree cards */}
              <g>
                {graph.nodes.map((node) => {
                  const pos = layout.positions.get(node.id);
                  if (!pos) return null;
                  const style = TYPE_STYLE[node.type];
                  const hdr = STEP_HEADER[node.type];
                  const active = activeNode?.id === node.id;
                  const evRecord = node.type === 'evidence'
                    ? model.evidence.find((e) => `ev-${e.id}` === node.id || e.summary === node.label)
                    : undefined;
                  const locs = bundle.config?.extractedLocations ?? bundle.investigation?.configuration?.extracted_locations ?? [];
                  const supportingCount = model.evidence.filter((e) => e.polarity === 'supporting').length;
                  const contradictingCount = model.evidence.filter((e) => e.polarity === 'contradicting').length;
                  const coords = evRecord && Array.isArray(evRecord.provenance?.coordinates) && evRecord.provenance.coordinates.length === 2
                    ? `${Number(evRecord.provenance.coordinates[1]).toFixed(2)}°N, ${Number(evRecord.provenance.coordinates[0]).toFixed(2)}°E`
                    : null;

                  return (
                    <foreignObject
                      key={node.id}
                      x={pos.x}
                      y={pos.y}
                      width={NODE_W}
                      height={NODE_H}
                      onPointerUp={(e) => {
                        e.stopPropagation();
                        setActiveNode(node);
                      }}
                      className="cursor-pointer overflow-visible"
                    >
                      <div
                        className={cn(
                          'flex h-full flex-col justify-between rounded-xl border-2 bg-white p-2.5 shadow-sm transition-all',
                          active ? 'ring-2 ring-slate-900 shadow-md' : 'hover:shadow-md',
                        )}
                        style={{ borderColor: active ? '#0b0c10' : hdr.color }}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-1.5 border-b pb-1" style={{ borderColor: `${hdr.color}30` }}>
                            <span className="font-mono text-[9px] font-bold uppercase tracking-wider" style={{ color: hdr.color }}>
                              {style.label}
                            </span>
                            {node.polarity && (
                              <span className={cn(
                                'rounded px-1.5 py-0.5 font-mono text-[8.5px] font-semibold uppercase',
                                node.polarity === 'supporting' ? 'bg-emerald-50 text-emerald-700' :
                                node.polarity === 'contradicting' ? 'bg-rose-50 text-rose-700' :
                                'bg-slate-100 text-slate-600',
                              )}>
                                {node.polarity}
                              </span>
                            )}
                          </div>
                          <p className="mt-1.5 line-clamp-3 text-[11px] font-semibold leading-snug text-slate-900">
                            {node.label}
                          </p>
                        </div>

                        <div className="mt-1.5 space-y-0.5 border-t border-slate-100 pt-1 text-[9.5px] leading-tight text-slate-600">
                          {node.type === 'question' && (
                            <>
                              <div>(1) Places: {locs.slice(0, 3).map((l) => l.name).join(', ') || bundle.config?.region?.name || 'ROI'}</div>
                              <div>(2) Window: {bundle.config?.timeRange ? `${bundle.config.timeRange.start} → ${bundle.config.timeRange.end}` : '—'}</div>
                            </>
                          )}
                          {node.type === 'evidence' && (
                            <>
                              <div>(1) Source: {typeof evRecord?.provenance?.source === 'string' ? evRecord.provenance.source : 'Corpus / Analysis'}</div>
                              <div>(2) {coords ? `Coords: ${coords}` : 'Textual / Temporal attribution'}</div>
                            </>
                          )}
                          {node.type === 'hypothesis' && (
                            <>
                              <div>(1) Status: {node.detail ?? 'proposed'}</div>
                              <div>(2) Supporting {supportingCount} · Conflicting {contradictingCount}</div>
                            </>
                          )}
                          {node.type === 'conclusion' && (
                            <>
                              <div>(1) Balance: {supportingCount} supporting vs. {contradictingCount} conflicting</div>
                              <div>(2) Reliability: {model.confidence ? `${round(model.confidence.overall * 100)}%` : 'Pending'}</div>
                            </>
                          )}
                          {(node.type === 'dataset' || node.type === 'analysis' || node.type === 'model') && node.detail && (
                            <div>(1) {truncate(node.detail, 42)}</div>
                          )}
                        </div>
                      </div>
                    </foreignObject>
                  );
                })}
              </g>
            </svg>

            {/* legend */}
            <div className="pointer-events-none absolute bottom-3 left-3 flex flex-wrap gap-x-3 gap-y-1 rounded-xl border border-line bg-white/90 px-3 py-2 shadow-sm backdrop-blur-md">
              {Object.entries(TYPE_STYLE).map(([type, style]) => (
                <span key={type} className="flex items-center gap-1.5 font-mono text-[9.5px] uppercase tracking-wider text-ink-dim">
                  <span className="h-2 w-2 rounded-sm" style={{ background: style.color }} />
                  {style.label}
                </span>
              ))}
            </div>
          </Panel>

          {/* inspector */}
          <aside className="h-[540px] lg:h-[600px]">
            <Panel title="Inspector" subtitle={activeNode ? TYPE_STYLE[activeNode.type].label : 'Investigation summary'} className="flex h-full flex-col" bodyClassName="flex-1 overflow-y-auto">
              {!activeNode ? (
                <div className="space-y-3 text-[12.5px]">
                  <p className="text-ink-dim">Click any node on the graph to inspect its full evidence details, provenance, and connections.</p>
                  <div className="grid grid-cols-2 gap-2 pt-1 font-mono text-[11px]">
                    <div className="rounded-lg border border-line bg-card px-2.5 py-2">
                      <div className="text-[9.5px] uppercase text-ink-faint">Findings</div>
                      <div className="mt-0.5 text-[15px] font-semibold text-ink">{model.evidence.length}</div>
                    </div>
                    <div className="rounded-lg border border-line bg-card px-2.5 py-2">
                      <div className="text-[9.5px] uppercase text-ink-faint">Hypotheses</div>
                      <div className="mt-0.5 text-[15px] font-semibold text-ink">{model.hypotheses.length}</div>
                    </div>
                    <div className="rounded-lg border border-line bg-card px-2.5 py-2">
                      <div className="text-[9.5px] uppercase text-ink-faint">Locations</div>
                      <div className="mt-0.5 text-[15px] font-semibold text-ink">{bundle.config?.extractedLocations?.length ?? bundle.investigation?.configuration?.extracted_locations?.length ?? 0}</div>
                    </div>
                    <div className="rounded-lg border border-line bg-card px-2.5 py-2">
                      <div className="text-[9.5px] uppercase text-ink-faint">Reliability</div>
                      <div className="mt-0.5 text-[15px] font-semibold text-ink">
                        {model.confidence ? `${round(model.confidence.overall * 100)}%` : '—'}
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div>
                    <div className="font-mono text-[10px] uppercase tracking-[0.16em]" style={{ color: TYPE_STYLE[activeNode.type].color }}>
                      {TYPE_STYLE[activeNode.type].label}
                    </div>
                    <p className="mt-1 text-[13px] leading-relaxed text-ink">{activeNode.label}</p>
                    {activeNode.detail && <p className="mt-1 font-mono text-[11px] text-ink-faint">{activeNode.detail}</p>}
                    {activeNode.polarity && <div className="mt-2"><Badge tone={activeNode.polarity === 'supporting' ? 'success' : activeNode.polarity === 'contradicting' ? 'danger' : activeNode.polarity === 'insufficient' ? 'warning' : 'neutral'}>{activeNode.polarity}</Badge></div>}
                  </div>

                  <div>
                    <div className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.16em] text-ink-faint">Connections</div>
                    <ul className="space-y-1.5">
                      {graph.edges.filter((e: GraphEdge) => e.source === activeNode.id || e.target === activeNode.id).map((edge) => {
                        const otherId = edge.source === activeNode.id ? edge.target : edge.source;
                        const other = nodeById.get(otherId);
                        if (!other) return null;
                        return (
                          <li key={edge.id}>
                            <button
                              onClick={() => setActiveNode(other)}
                              className="w-full rounded-md border border-line bg-card px-2.5 py-1.5 text-left transition-colors hover:border-line-strong"
                            >
                              <span className="font-mono text-[9.5px] uppercase tracking-wider" style={{ color: EDGE_COLOR[edge.type] ?? DESIGN_COLORS.neutral }}>
                                {edge.source === activeNode.id ? `→ ${edge.type}` : `← ${edge.type}`}
                              </span>
                              <span className="block truncate text-[11.5px] text-ink-dim">{other.label}</span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                    {graph.edges.filter((e) => e.source === activeNode.id || e.target === activeNode.id).length === 0 && (
                      <p className="text-[12px] text-ink-faint">No connections recorded.</p>
                    )}
                  </div>

                  <div className="border-t border-line pt-3 font-mono text-[10px] uppercase tracking-wider text-ink-faint">
                    node id · {activeNode.id}
                  </div>
                </div>
              )}
            </Panel>
          </aside>
        </div>
      )}

      {/* stats bar */}
      <div className="flex flex-wrap items-center gap-4 border-t border-line pt-2.5 font-mono text-[10px] uppercase tracking-wider text-ink-faint">
        <span className={cn('flex items-center gap-1.5')}>
          <Waypoints className="h-3 w-3" /> {graph.nodes.length} nodes · {graph.edges.length} edges
        </span>
        {model.demo && <Badge tone="demo">DEMO DATA</Badge>}
        <span>scroll to zoom · drag to pan</span>
        <span className="ml-auto">assembled from persisted records — no synthetic edges</span>
      </div>

      {/* 10-step investigation pipeline breakdown */}
      {selectedId && !bundle.isLoading && (
        <Panel
          title="10-Step Investigation Pipeline"
          subtitle="End-to-end reasoning trace from query understanding to confidence & graph generation"
        >
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {pipelineSteps.map((s) => {
              const Icon = s.icon;
              return (
                <div
                  key={s.step}
                  className="flex flex-col justify-between rounded-xl border border-line bg-card p-3.5 transition-colors hover:border-line-strong"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        <Icon className="h-3.5 w-3.5" />
                      </span>
                      <Badge tone={s.status === 'done' ? 'success' : s.status === 'active' ? 'primary' : 'neutral'}>
                        {s.status === 'done' ? 'DONE' : s.status === 'active' ? 'ACTIVE' : 'PENDING'}
                      </Badge>
                    </div>
                    <div className="mt-2.5 font-mono text-[10px] uppercase tracking-wider text-ink-faint">
                      Step {s.step}
                    </div>
                    <h3 className="mt-0.5 text-[13px] font-semibold text-ink">{s.title}</h3>
                    <p className="mt-1.5 text-[12px] leading-relaxed text-ink-dim">{s.detail}</p>
                  </div>
                  <div className="mt-3 border-t border-line pt-2 font-mono text-[10px] uppercase tracking-wider text-ink-faint">
                    {s.meta}
                  </div>
                </div>
              );
            })}
          </div>
        </Panel>
      )}

      {/* Detailed Evidence Ledger */}
      {selectedId && !bundle.isLoading && (
        <Panel
          title="Detailed Evidence & Findings"
          subtitle={`${model.evidence.length} persisted evidence record(s) with full provenance, coordinates, and timestamps`}
        >
          {model.evidence.length === 0 ? (
            <p className="text-[12.5px] text-ink-faint">No evidence records persisted for this investigation yet.</p>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {model.evidence.map((ev, idx) => {
                const coords = Array.isArray(ev.provenance?.coordinates) && ev.provenance.coordinates.length === 2
                  ? `${Number(ev.provenance.coordinates[1]).toFixed(4)}° N, ${Number(ev.provenance.coordinates[0]).toFixed(4)}° E`
                  : null;
                const sourceName = typeof ev.provenance?.source === 'string'
                  ? ev.provenance.source
                  : typeof ev.provenance?.location === 'string'
                    ? ev.provenance.location
                    : 'Corpus / Analysis';
                return (
                  <div key={ev.id} className="rounded-xl border border-line bg-card p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[10px] uppercase tracking-wider text-ink-faint">
                          E{idx + 1}
                        </span>
                        <Badge
                          tone={
                            ev.polarity === 'supporting'
                              ? 'success'
                              : ev.polarity === 'contradicting'
                                ? 'danger'
                                : ev.polarity === 'insufficient'
                                  ? 'warning'
                                  : 'neutral'
                          }
                        >
                          {ev.polarity}
                        </Badge>
                      </div>
                      <span className="font-mono text-[10px] text-ink-faint">
                        {formatDateTime(ev.created_at)}
                      </span>
                    </div>
                    <p className="mt-2 text-[13px] leading-relaxed text-ink">{ev.summary}</p>
                    <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 border-t border-line pt-2 font-mono text-[10px] text-ink-faint">
                      <span>Source: {sourceName}</span>
                      {coords && <span>Coords: {coords}</span>}
                      {ev.source_uri && <span>URI: {ev.source_uri}</span>}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Panel>
      )}
    </div>
  );
}

function truncate(value: string, max: number): string {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}
