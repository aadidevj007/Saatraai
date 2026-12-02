'use client';

/** Investigation workspace — the core application screen. */

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  ArrowLeft,
  CalendarRange,
  FileText,
  RefreshCw,
  Share2,
  SlidersHorizontal,
  Waypoints,
} from 'lucide-react';

import { AnalysisPanel, ConclusionPanel } from '@/components/workspace/analysis-panel';
import { ControlPanel } from '@/components/workspace/control-panel';
import { EarthIntelligencePanel } from '@/components/workspace/earth-intelligence-panel';
import { EvidencePanel } from '@/components/workspace/evidence-panel';
import { HypothesisPanel } from '@/components/workspace/hypothesis-panel';
import { MapPanel } from '@/components/workspace/map-panel';
import { TimelineRail } from '@/components/workspace/timeline-rail';
import { usePageTitle } from '@/components/shell/shell-context';
import {
  Badge,
  Button,
  ButtonLink,
  ErrorState,
  Field,
  Input,
  LoadingState,
  Modal,
  Tabs,
} from '@/components/ui';
import { RegionPicker } from '@/components/map/region-picker';
import type { EvidenceRecord } from '@/lib/api/types';
import type { RegionSelection } from '@/lib/investigation-config';
import { errorMessage, investigationApi } from '@/lib/api';
import { useAuth } from '@/lib/auth/auth-context';
import { getInvestigationConfig, saveInvestigationConfig } from '@/lib/investigation-config';
import { useWorkspaceModel } from '@/lib/hooks/use-workspace-model';
import { useToast } from '@/lib/state/toast';

type RightTab = 'hypotheses' | 'evidence' | 'confidence' | 'conclusion';

export default function InvestigationWorkspacePage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const { toast } = useToast();
  const { preferences } = useAuth();

  const { model, bundle } = useWorkspaceModel(id);
  const { investigation, config, isLoading, refetchAll } = bundle;

  const [rightTab, setRightTab] = useState<RightTab>('hypotheses');
  const [selectedEvidence, setSelectedEvidence] = useState<EvidenceRecord | null>(null);
  const [focusEvidence, setFocusEvidence] = useState<EvidenceRecord | null>(null);
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [scopeOpen, setScopeOpen] = useState(false);
  const [scopeVersion, setScopeVersion] = useState(0);

  /* scope editor local state */
  const [editStart, setEditStart] = useState('');
  const [editEnd, setEditEnd] = useState('');
  const [editRegion, setEditRegion] = useState<RegionSelection | null>(null);

  usePageTitle(investigation?.title ?? (isLoading ? 'Loading…' : 'Investigation'), investigation?.status);

  /* open evidence drawer when picked from other panels */
  const openEvidence = useCallback((evidence: EvidenceRecord) => {
    setSelectedEvidence(evidence);
    setFocusEvidence(evidence);
    setRightTab('evidence');
  }, []);

  const flyToEvidence = useCallback((evidence: EvidenceRecord) => {
    setFocusEvidence(evidence);
  }, []);

  /* workspace-scoped shortcuts: m (map), e (evidence) */
  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<{ key: string }>).detail;
      if (detail?.key === 'e') setRightTab('evidence');
      if (detail?.key === 'm') {
        document.getElementById('workspace-map')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    };
    window.addEventListener('saatraai:shortcut', handler);
    return () => window.removeEventListener('saatraai:shortcut', handler);
  }, []);

  const selectedEvent = useMemo(
    () => model.timeline.find((e) => e.id === selectedEventId) ?? null,
    [model.timeline, selectedEventId],
  );

  const openScopeEditor = () => {
    setEditStart(config?.timeRange.start ?? '');
    setEditEnd(config?.timeRange.end ?? '');
    setEditRegion(config?.region ?? null);
    setScopeOpen(true);
  };

  const saveScope = async (nextRegion: RegionSelection | null) => {
    if (!nextRegion || editStart >= editEnd) {
      toast({ variant: 'warning', title: 'Invalid scope', description: 'A region and a valid time range are required.' });
      return;
    }
    /* persist to the backend first — the server record is the source of truth */
    try {
      await investigationApi.updateConfiguration(id, {
        region_name: nextRegion.name,
        region_source: nextRegion.source,
        region_polygon: nextRegion.polygon.map(([lng, lat]) => [lng, lat]),
        time_start: editStart,
        time_end: editEnd,
        evidence_sources: config?.sources ?? [],
        question: config?.question ?? investigation?.configuration?.question ?? null,
      });
    } catch (error) {
      toast({ variant: 'error', title: 'Could not save scope to the server', description: errorMessage(error) });
      return;
    }
    /* mirror presentation prefs locally */
    const current = getInvestigationConfig(id);
    if (current) {
      saveInvestigationConfig({ ...current, region: nextRegion, timeRange: { start: editStart, end: editEnd } });
    }
    setScopeVersion((v) => v + 1);
    setScopeOpen(false);
    void refetchAll();
    toast({ variant: 'success', title: 'Scope updated', description: `${nextRegion.name} · ${editStart} → ${editEnd}` });
  };

  /* ── states ── */
  if (isLoading) {
    return (
      <div className="p-6">
        <LoadingState label="Loading investigation workspace…" rows={5} />
      </div>
    );
  }

  if (!investigation) {
    return (
      <div className="p-6">
        <ErrorState
          title="Unable to load this investigation"
          error="The investigation was not found, or it is not owned by the signed-in account."
          onRetry={refetchAll}
        />
        <div className="mt-3 flex justify-center">
          <ButtonLink href="/investigations" variant="secondary" size="sm">Back to investigations</ButtonLink>
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex min-h-full flex-col" data-scope-version={scopeVersion}>
      {/* header */}
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-line bg-surface px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-3">
          <Link href="/investigations" className="text-ink-faint transition-colors hover:text-ink" aria-label="Back to investigations">
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-[14.5px] font-medium text-ink">{investigation.title}</h1>
              <Badge tone={investigation.status === 'complete' ? 'success' : investigation.status === 'blocked' ? 'danger' : 'primary'}>
                {investigation.status}
              </Badge>
              {model.demo && <Badge tone="demo">DEMO DATA</Badge>}
            </div>
            <div className="flex flex-wrap gap-x-3 font-mono text-[9.5px] uppercase tracking-wider text-ink-faint">
              <span>{model.evidence.length} findings</span>
              <span>{model.hypotheses.length} takeaways</span>
              {model.images.length > 0 && <span>{model.images.length} images</span>}
              {preferences?.organization && <span>{preferences.organization}</span>}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <Button size="sm" variant="ghost" onClick={refetchAll} icon={<RefreshCw className="h-3.5 w-3.5" />}>
            Refresh
          </Button>
          <Button size="sm" variant="secondary" onClick={openScopeEditor} icon={<SlidersHorizontal className="h-3.5 w-3.5" />}>
            Edit scope
          </Button>
          <ButtonLink href={`/graph?inv=${investigation.id}`} size="sm" variant="secondary" icon={<Waypoints className="h-3.5 w-3.5" />}>
            Graph
          </ButtonLink>
          <ButtonLink href={`/reports?inv=${investigation.id}`} size="sm" variant="secondary" icon={<FileText className="h-3.5 w-3.5" />}>
            Report
          </ButtonLink>
          <Button
            size="sm"
            variant="secondary"
            icon={<Share2 className="h-3.5 w-3.5" />}
            onClick={() => {
              const brief = [
                `# SAATRAAI Investigation Brief: ${investigation.title}`,
                `Status: ${investigation.status.toUpperCase()}${model.demo ? ' (DEMO DATA)' : ''}`,
                `Region: ${config?.region.name ?? investigation.configuration?.region_name ?? 'N/A'}`,
                `Time Window: ${config?.timeRange.start ?? '—'} → ${config?.timeRange.end ?? '—'}`,
                `Findings: ${model.evidence.length} | Takeaways: ${model.hypotheses.length}`,
                model.conclusions[0] ? `\nSummary:\n${model.conclusions[0].summary}` : '',
                `\nLink: ${window.location.href}`,
              ]
                .filter(Boolean)
                .join('\n');
              void navigator.clipboard?.writeText(brief);
              toast({ variant: 'success', title: 'Investigation brief copied', description: 'Ready to paste into docs, email, or chat.' });
            }}
          >
            Share Brief
          </Button>
        </div>
      </header>

      {/* body — vertical stacked layout */}
      <div className="flex min-h-0 flex-1 flex-col">
        {bundle.failures.length > 0 && (
          <div role="status" className="mx-3 mt-2 rounded-lg border border-warning/50 bg-surface px-4 py-2.5 text-[12px] text-ink shadow-lg">
            Some investigation records could not be loaded: {bundle.failures.join(' · ')}. Available records remain visible; retry with Refresh.
          </div>
        )}

        {/* ROW 1: Control Panel (collapsible top strip) */}
        <div className="shrink-0 border-b border-line">
          <details className="group" open>
            <summary className="flex cursor-pointer items-center gap-2 px-4 py-2.5 text-[12px] font-medium text-ink-dim select-none hover:text-ink">
              <span className="font-mono text-[10px] uppercase tracking-wider">Pipeline &amp; Controls</span>
              <span className="ml-auto font-mono text-[10px] text-ink-faint group-open:rotate-180 transition-transform">▾</span>
            </summary>
            <div className="max-h-[420px] overflow-y-auto border-t border-line pb-2">
              <ControlPanel investigationId={id} model={model} config={config} onRunStarted={refetchAll} />
            </div>
          </details>
        </div>

        {/* ROW 2: Map (main view) */}
        <section id="workspace-map" className="relative h-[520px] shrink-0">
          <MapPanel
            region={config?.region ?? null}
            extractedLocations={config?.extractedLocations ?? investigation.configuration?.extracted_locations ?? undefined}
            images={model.images}
            evidence={model.evidence}
            selectedEvent={selectedEvent}
            selectedEvidence={focusEvidence}
          />
        </section>

        {/* ROW 3: Timeline */}
        <div className="h-32 shrink-0 border-t border-line bg-surface">
          <TimelineRail
            events={model.timeline}
            selectedId={selectedEventId}
            onSelect={(event) => {
              setSelectedEventId(event.id);
              if (event.refType === 'evidence' && event.refId) {
                const match = model.evidence.find((e) => e.id === event.refId);
                if (match) setFocusEvidence(match);
              }
            }}
            range={config?.timeRange}
          />
        </div>

        {/* ROW 4: Live Earth Data & Fact-Check (Open-Meteo Rainfall, STAC Sentinel-2, GDELT News, Claim Auditor) */}
        <div className="shrink-0">
          <EarthIntelligencePanel
            region={config?.region ?? null}
            timeRange={config?.timeRange}
            question={config?.question ?? investigation.configuration?.question ?? undefined}
          />
        </div>

        {/* ROW 5: Tabs panel (Takeaways / Findings / Reliability / Summary) */}
        <div className="shrink-0 border-t border-line bg-surface">
          <div className="px-4 pt-3">
            <Tabs
              value={rightTab}
              onChange={(id) => setRightTab(id as RightTab)}
              tabs={[
                { id: 'hypotheses', label: 'Takeaways', count: model.hypotheses.length },
                { id: 'evidence', label: 'Findings', count: model.evidence.length },
                { id: 'confidence', label: 'Reliability' },
                { id: 'conclusion', label: 'Summary', count: model.conclusions.length },
              ]}
            />
          </div>
          <div className="max-h-[480px] overflow-y-auto">
            {rightTab === 'hypotheses' && (
              <HypothesisPanel
                hypotheses={model.hypotheses}
                demo={model.demo}
                unavailable={model.unavailable}
                onOpenEvidence={openEvidence}
              />
            )}
            {rightTab === 'evidence' && (
              <EvidencePanel
                evidence={model.evidence}
                hypotheses={model.hypotheses}
                images={model.images}
                queries={model.queries}
                executions={model.executions}
                demo={model.demo}
                unavailable={model.unavailable}
                onFlyTo={flyToEvidence}
                selected={selectedEvidence}
                onSelect={setSelectedEvidence}
              />
            )}
            {rightTab === 'confidence' && (
              <AnalysisPanel
                confidence={model.confidence}
                evidence={model.evidence}
                hypotheses={model.hypotheses}
                missingEvidence={model.missingEvidence}
                demo={model.demo}
                unavailable={model.unavailable}
                onOpenEvidence={openEvidence}
              />
            )}
            {rightTab === 'conclusion' && (
              <ConclusionPanel conclusions={model.conclusions} confidence={model.confidence} demo={model.demo} />
            )}
          </div>
        </div>
      </div>

      {/* scope editor */}
      <Modal
        open={scopeOpen}
        onClose={() => setScopeOpen(false)}
        title="Edit investigation scope"
        description="Region and time range drive the map, timeline and report"
        size="lg"
        footer={
          <>
            <Button variant="ghost" onClick={() => setScopeOpen(false)}>Cancel</Button>
            <Button variant="primary" onClick={() => void saveScope(editRegion)}>
              Save scope
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <RegionPicker
            value={editRegion}
            onChange={setEditRegion}
            height={320}
          />
          <p className="text-[11.5px] text-ink-faint">
            Draw or pick a region above, adjust the dates, then press “Save scope” to persist this investigation’s
            scope through the backend.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Start date" htmlFor="scope-start">
              <Input id="scope-start" type="date" value={editStart} onChange={(e) => setEditStart(e.target.value)} />
            </Field>
            <Field label="End date" htmlFor="scope-end">
              <Input id="scope-end" type="date" value={editEnd} onChange={(e) => setEditEnd(e.target.value)} />
            </Field>
          </div>
          <div className="flex items-center gap-2 font-mono text-[10.5px] uppercase tracking-wider text-ink-faint">
            <CalendarRange className="h-3 w-3" /> currently {config?.timeRange.start ?? '—'} → {config?.timeRange.end ?? '—'}
          </div>
        </div>
      </Modal>
    </div>
  );
}
