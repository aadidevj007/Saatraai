'use client';

/** Evidence panel — filterable evidence cards, image previews, related news, + full provenance drawer. */

import { useMemo, useState } from 'react';
import { FileSearch, Image as ImageIcon, Newspaper, Search } from 'lucide-react';

import { Badge, Drawer, EmptyState, Input, InsufficientEvidenceState, NotConfiguredState, Tabs } from '@/components/ui';
import type { EvidenceRecord, ExecutionTrace, HypothesisRecord, IngestedImage, InvestigationQuery } from '@/lib/api/types';
import { formatDateTime, shortId } from '@/lib/utils';

const POLARITY_TABS = [
  { id: 'all', label: 'All' },
  { id: 'supporting', label: 'Supports' },
  { id: 'contradicting', label: 'Conflicts' },
  { id: 'neutral', label: 'Findings' },
  { id: 'insufficient', label: 'Unverified' },
];

const POLARITY_LABEL: Record<string, string> = {
  supporting: 'Supports',
  contradicting: 'Conflict',
  neutral: 'Finding',
  insufficient: 'Unverified',
};

const POLARITY_TONE = {
  supporting: 'success',
  contradicting: 'danger',
  neutral: 'neutral',
  insufficient: 'warning',
} as const;

function readableSource(item: EvidenceRecord): string {
  const kind = String(item.provenance?.source_kind ?? '');
  if (kind === 'corpus_text_extraction') {
    const loc = typeof item.provenance?.location_name === 'string' ? item.provenance.location_name : null;
    const ts = typeof item.provenance?.timestamp === 'string' ? item.provenance.timestamp : null;
    return ['From your text', loc, ts].filter(Boolean).join(' · ');
  }
  if (kind === 'vision_qa') {
    const file = typeof item.provenance?.filename === 'string' ? item.provenance.filename : 'uploaded image';
    return `AI visual check · ${file}`;
  }
  if (kind === 'ai_follow_up_answer') {
    return 'AI answer to your follow-up question';
  }
  const toolName = String(item.provenance?.tool_name ?? '').trim();
  return toolName ? `Analysis · ${toolName}` : 'Recorded observation';
}

/** Demo-only simulated news items to illustrate related news feature */
const DEMO_NEWS_ITEMS = [
  {
    id: 'news-1',
    headline: "Kerala 2018 Floods: Century's Worst — NDTV",
    date: '2018-08-20',
    source: 'NDTV (reference only)',
    tone: 'neutral' as const,
  },
  {
    id: 'news-2',
    headline: 'IMD confirms 42% excess rainfall over Kerala in August 2018',
    date: '2018-09-01',
    source: 'IMD Press Release (reference only)',
    tone: 'supporting' as const,
  },
  {
    id: 'news-3',
    headline: '[FLAGGED] Report claiming "normal rainfall" in 2018 contradicts IMD records',
    date: '2018-09-10',
    source: 'Unknown source — FLAGGED',
    tone: 'contradicting' as const,
  },
];

export function EvidencePanel({
  evidence,
  hypotheses,
  images,
  queries,
  executions,
  demo,
  unavailable,
  onFlyTo,
  selected,
  onSelect,
}: {
  evidence: EvidenceRecord[];
  hypotheses: HypothesisRecord[];
  images: IngestedImage[];
  queries: InvestigationQuery[];
  executions: ExecutionTrace[];
  demo: boolean;
  unavailable: Set<string>;
  onFlyTo: (evidence: EvidenceRecord) => void;
  selected: EvidenceRecord | null;
  onSelect: (evidence: EvidenceRecord | null) => void;
}) {
  const [tab, setTab] = useState('all');
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return evidence.filter((e) => {
      if (tab !== 'all' && e.polarity !== tab) return false;
      if (q && !e.summary.toLowerCase().includes(q) && !JSON.stringify(e.provenance).toLowerCase().includes(q)) return false;
      return true;
    });
  }, [evidence, tab, search]);

  if (evidence.length === 0 && unavailable.has('evidence')) {
    return (
      <NotConfiguredState
        title="Evidence endpoint unavailable"
        description="This backend does not expose evidence records for investigations, so none are shown. Nothing is fabricated in their absence."
      />
    );
  }
  if (evidence.length === 0) {
    return (
      <EmptyState
        icon={<FileSearch className="w-5 h-5" />}
        title="No evidence records yet"
        description="Run an analysis in the pipeline panel — each tool execution persists evidence with full provenance, including failures."
      />
    );
  }

  const hypothesisById = new Map(hypotheses.map((h) => [h.id, h]));
  const imageById = new Map(images.map((i) => [i.id, i]));
  const queryById = new Map(queries.map((q) => [q.id, q]));
  const executionByEvidence = new Map(executions.filter((e) => e.evidence_id).map((e) => [e.evidence_id!, e]));

  const flaggedCount = evidence.filter((e) => Boolean(e.provenance?.flagged || e.provenance?.fake_example)).length;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="shrink-0 border-b border-line px-4 pt-3">
        <Tabs tabs={POLARITY_TABS} value={tab} onChange={setTab} />
        <div className="relative py-3">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-faint" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search evidence or provenance…" className="pl-9" aria-label="Search evidence" />
        </div>
      </div>

      {/* Flagged/fake claim banner */}
      {flaggedCount > 0 && (
        <div className="shrink-0 border-b border-warning/30 bg-warning/5 px-4 py-2 text-[12px] text-warning">
          ⚠ {flaggedCount} evidence item{flaggedCount > 1 ? 's' : ''} flagged as potentially erroneous or fabricated — see items marked FLAGGED below.
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        {filtered.length === 0 ? (
          <InsufficientEvidenceState description="No evidence records match this filter." />
        ) : (
          <ul className="space-y-2.5">
            {filtered.map((item) => {
              const isFlagged = Boolean(item.provenance?.flagged || item.provenance?.fake_example);
              const realRef = typeof item.provenance?.real_ref === 'string' ? item.provenance.real_ref : null;
              const linkedImg = item.image_id ? imageById.get(item.image_id) : undefined;
              return (
                <li key={item.id} className={`card p-3 ${isFlagged ? 'border-warning/40 bg-warning/5' : ''}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone={POLARITY_TONE[item.polarity]}>{POLARITY_LABEL[item.polarity] ?? item.polarity}</Badge>
                      {demo && <Badge tone="demo">Sample</Badge>}
                      {isFlagged && <Badge tone="warning">⚠ Flagged</Badge>}
                    </div>
                    <span className="font-mono text-[9.5px] text-ink-faint">{formatDateTime(item.created_at)}</span>
                  </div>
                  <p className="mt-1.5 text-[12.5px] leading-relaxed text-ink">{item.summary}</p>
                  {linkedImg && (
                    <div className="mt-2 flex items-center gap-2 rounded-lg border border-line bg-elevated px-2.5 py-1.5 text-[11px] text-ink-dim">
                      <ImageIcon className="h-3.5 w-3.5 shrink-0 text-primary" />
                      <span className="truncate font-mono">{linkedImg.original_filename}</span>
                      <span className="ml-auto font-mono text-[10px] text-ink-faint">
                        {linkedImg.modality} · {linkedImg.width ?? '?'}×{linkedImg.height ?? '?'}
                      </span>
                    </div>
                  )}
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-ink-faint">
                    <span>{readableSource(item)}</span>
                    {realRef && (
                      <span className="rounded bg-elevated px-1.5 py-0.5 font-mono text-[10px] text-ink-dim">
                        ref: {realRef}
                      </span>
                    )}
                  </div>
                  <div className="mt-2.5 flex gap-2">
                    <button
                      onClick={() => onSelect(item)}
                      className="rounded-md border border-line-strong px-2 py-1 text-[11.5px] text-ink-dim transition-colors hover:border-primary/50 hover:text-primary"
                    >
                      Details
                    </button>
                    <button
                      onClick={() => onFlyTo(item)}
                      className="rounded-md border border-line-strong px-2 py-1 text-[11.5px] text-ink-dim transition-colors hover:border-primary/50 hover:text-primary"
                    >
                      Map
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {/* Uploaded visual imagery gallery */}
        {images.length > 0 && (
          <div className="mt-6">
            <div className="mb-2 flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-ink-faint">
              <ImageIcon className="h-3.5 w-3.5" />
              Visual Imagery ({images.length})
            </div>
            <div className="space-y-2">
              {images.map((img) => (
                <div key={img.id} className="rounded-xl border border-line bg-elevated p-3 text-[12px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-medium text-ink">{img.original_filename}</span>
                    <Badge tone="primary">{String(img.modality).toUpperCase()}</Badge>
                  </div>
                  <div className="mt-1 flex flex-wrap gap-x-3 font-mono text-[10.5px] text-ink-faint">
                    <span>{img.width ?? '?'}×{img.height ?? '?'} px</span>
                    {img.acquisition_at && <span>Acquired {img.acquisition_at.slice(0, 10)}</span>}
                    {img.crs && <span>{img.crs}</span>}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Demo: Related News Section */}
        {demo && (
          <div className="mt-6">
            <div className="mb-2 flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-ink-faint">
              <Newspaper className="h-3.5 w-3.5" />
              Related News &amp; Sources
              <span className="ml-1 rounded bg-demo/20 px-1.5 py-0.5 text-[9px] text-demo">SIMULATED REFERENCES</span>
            </div>
            <ul className="space-y-2">
              {DEMO_NEWS_ITEMS.map((item) => (
                <li
                  key={item.id}
                  className={`rounded-xl border p-3 text-[12.5px] ${
                    item.tone === 'contradicting'
                      ? 'border-danger/30 bg-danger/5'
                      : item.tone === 'supporting'
                        ? 'border-success/30 bg-success/5'
                        : 'border-line bg-elevated'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-medium text-ink">{item.headline}</span>
                    {item.tone === 'contradicting' && <Badge tone="danger">Conflicts</Badge>}
                    {item.tone === 'supporting' && <Badge tone="success">Supports</Badge>}
                  </div>
                  <div className="mt-1 font-mono text-[10px] text-ink-faint">
                    {item.source} · {item.date}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <Drawer
        open={Boolean(selected)}
        onClose={() => onSelect(null)}
        title={selected ? `Evidence ${shortId(selected.id)}` : ''}
        subtitle={selected ? `${selected.polarity.toUpperCase()} · ${formatDateTime(selected.created_at)}` : ''}
      >
        {selected && (
          <div className="space-y-5">
            <Section title="Summary">
              <p className="text-[13px] leading-relaxed text-ink">{selected.summary}</p>
            </Section>

            {(typeof selected.provenance?.location_name === 'string' ||
              typeof selected.provenance?.timestamp === 'string' ||
              typeof selected.provenance?.source_quote === 'string') && (
              <Section title="Extracted metadata">
                <div className="space-y-1.5 rounded-lg border border-line bg-elevated p-3 text-[12px]">
                  {typeof selected.provenance?.location_name === 'string' && (
                    <div>
                      <span className="font-mono text-[10px] uppercase tracking-wider text-ink-faint">Location · </span>
                      <span className="text-ink">{selected.provenance.location_name}</span>
                    </div>
                  )}
                  {typeof selected.provenance?.timestamp === 'string' && (
                    <div>
                      <span className="font-mono text-[10px] uppercase tracking-wider text-ink-faint">Timestamp · </span>
                      <span className="text-ink">{selected.provenance.timestamp}</span>
                    </div>
                  )}
                  {typeof selected.provenance?.source_quote === 'string' && selected.provenance.source_quote && (
                    <blockquote className="border-l-2 border-primary/40 pl-2.5 italic text-ink-dim">
                      &ldquo;{selected.provenance.source_quote}&rdquo;
                    </blockquote>
                  )}
                </div>
              </Section>
            )}

            {/* Flagged claim warning */}
            {Boolean(selected.provenance?.flagged || selected.provenance?.fake_example) && (
              <Section title="⚠ Claim Validation">
                <div className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-[12.5px] text-warning">
                  This evidence record has been flagged as potentially erroneous or fabricated.
                  {typeof selected.provenance?.reason === 'string' && (
                    <div className="mt-1 font-mono text-[11px]">Reason: {selected.provenance.reason}</div>
                  )}
                </div>
              </Section>
            )}

            <Section title="Classification">
              <div className="grid grid-cols-2 gap-2 font-mono text-[11.5px]">
                <KV k="Polarity" v={selected.polarity} />
                <KV k="Evidence ID" v={selected.id} />
                <KV k="Investigation" v={selected.investigation_id} />
                <KV k="Recorded" v={formatDateTime(selected.created_at)} />
              </div>
            </Section>

            <Section title="Related hypothesis">
              {selected.hypothesis_id ? (
                <p className="text-[12.5px] text-ink-dim">
                  {hypothesisById.get(selected.hypothesis_id)?.statement ?? selected.hypothesis_id}
                </p>
              ) : (
                <p className="text-[12.5px] text-ink-faint">Not linked to a hypothesis.</p>
              )}
            </Section>

            <Section title="Source scene">
              {selected.image_id && imageById.get(selected.image_id) ? (
                <div className="grid grid-cols-2 gap-2 font-mono text-[11.5px]">
                  <KV k="File" v={imageById.get(selected.image_id)!.original_filename} />
                  <KV k="Modality" v={String(imageById.get(selected.image_id)!.modality)} />
                  <KV k="Acquired" v={imageById.get(selected.image_id)!.acquisition_at ?? 'unknown'} />
                  <KV k="Size" v={`${imageById.get(selected.image_id)!.width ?? '?'}×${imageById.get(selected.image_id)!.height ?? '?'}`} />
                </div>
              ) : (
                <p className="text-[12.5px] text-ink-faint">No scene attached to this record.</p>
              )}
            </Section>

            <Section title="Linked query">
              {selected.query_id && queryById.get(selected.query_id) ? (
                <p className="text-[12.5px] text-ink-dim">&ldquo;{queryById.get(selected.query_id)!.text}&rdquo;</p>
              ) : (
                <p className="text-[12.5px] text-ink-faint">No query attached.</p>
              )}
            </Section>

            <Section title="Execution">
              {executionByEvidence.get(selected.id) ? (
                <ExecutionFacts trace={executionByEvidence.get(selected.id)!} />
              ) : (
                <p className="text-[12.5px] text-ink-faint">No execution trace linked.</p>
              )}
            </Section>

            <Section title="Technical details">
              <details className="rounded-lg border border-line bg-elevated p-3 text-[11.5px] text-ink-dim">
                <summary className="cursor-pointer font-medium hover:text-ink">Show raw source &amp; model metadata</summary>
                <pre className="mt-2 overflow-x-auto font-mono text-[11px] leading-relaxed">
                  {JSON.stringify(selected.provenance, null, 2)}
                </pre>
                {selected.source_uri && (
                  <p className="mt-2 break-all font-mono text-[11px] text-primary">{selected.source_uri}</p>
                )}
                {selected.source_reference && (
                  <p className="mt-1 font-mono text-[11px] text-ink-faint">ref: {selected.source_reference}</p>
                )}
              </details>
            </Section>

            <p className="text-[11.5px] leading-relaxed text-ink-faint">
              This record was persisted by the SAATRAAI API; the values above are read back from the database and
              were not modified by the client.
            </p>
          </div>
        )}
      </Drawer>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h4 className="mb-2 font-mono text-[10px] uppercase tracking-[0.16em] text-ink-faint">{title}</h4>
      {children}
    </section>
  );
}

function KV({ k, v }: { k: string; v: string }) {
  return (
    <div className="min-w-0">
      <div className="text-[9.5px] uppercase tracking-wider text-ink-faint">{k}</div>
      <div className="truncate text-ink" title={v}>{v}</div>
    </div>
  );
}

function ExecutionFacts({ trace }: { trace: ExecutionTrace }) {
  return (
    <div className="grid grid-cols-2 gap-2 font-mono text-[11.5px]">
      <KV k="Task" v={trace.selected_task} />
      <KV k="Tool" v={trace.selected_tool} />
      <KV k="Model version" v={trace.model_version ?? '—'} />
      <KV k="Status" v={trace.status} />
      <KV k="Started" v={trace.started_at ? formatDateTime(trace.started_at) : '—'} />
      <KV k="Completed" v={trace.completed_at ? formatDateTime(trace.completed_at) : '—'} />
      {trace.error && (
        <div className="col-span-2 text-danger">{trace.error}</div>
      )}
    </div>
  );
}
