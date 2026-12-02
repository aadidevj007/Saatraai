'use client';

/** Interactive timeline rail — real events grouped by year. */

import { useMemo } from 'react';
import { CalendarRange, Database, FileSearch, HelpCircle, Radio, Zap } from 'lucide-react';

import type { TimelineEvent, TimelineEventKind } from '@/lib/analysis/timeline';
import { DESIGN_COLORS } from '@/lib/design-tokens';
import { cn, formatDate } from '@/lib/utils';

const KIND_STYLE: Record<TimelineEventKind, { color: string; icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }> }> = {
  query: { color: DESIGN_COLORS.primary, icon: HelpCircle },
  image: { color: DESIGN_COLORS.warning, icon: Database },
  execution: { color: DESIGN_COLORS.neutral, icon: Radio },
  evidence: { color: DESIGN_COLORS.warning, icon: FileSearch },
  hypothesis: { color: DESIGN_COLORS.primaryDim, icon: Zap },
  conclusion: { color: DESIGN_COLORS.success, icon: CalendarRange },
  demo: { color: DESIGN_COLORS.warning, icon: Zap },
};

export function TimelineRail({
  events,
  selectedId,
  onSelect,
  range,
}: {
  events: TimelineEvent[];
  selectedId: string | null;
  onSelect: (event: TimelineEvent) => void;
  range?: { start: string; end: string };
}) {
  const years = useMemo(() => {
    const map = new Map<string, TimelineEvent[]>();
    for (const event of events) {
      const year = event.date.slice(0, 4) || '—';
      const list = map.get(year) ?? [];
      list.push(event);
      map.set(year, list);
    }
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [events]);

  if (events.length === 0) {
    return (
      <div className="flex h-full items-center justify-center px-4 text-[12px] text-ink-faint">
        No timeline events yet — events appear as queries, scenes, executions and evidence are recorded.
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center justify-between border-b border-line px-4 py-1.5">
        <span className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-ink-faint">
          <CalendarRange className="h-3 w-3" /> Temporal timeline
        </span>
        <span className="font-mono text-[10px] text-ink-faint">
          {range ? `${range.start} → ${range.end}` : 'range not set'} · {events.length} events
        </span>
      </div>

      <div className="flex min-h-0 flex-1 gap-4 overflow-x-auto px-4 py-2">
        {years.map(([year, yearEvents]) => {
          const density = Math.min(1, yearEvents.length / Math.max(1, events.length));
          const auraAlpha = (0.04 + density * 0.14).toFixed(2);
          return (
            <div
              key={year}
              className="flex shrink-0 flex-col rounded-xl border border-line/60 px-2.5 py-1.5"
              style={{
                background: `radial-gradient(circle at 25% 20%, rgba(11, 12, 16, ${auraAlpha}), rgba(61, 155, 185, ${(Number(auraAlpha) * 0.7).toFixed(2)}) 65%, transparent)`,
              }}
            >
              <div className="mb-1 flex items-center gap-2 font-mono text-[10.5px] font-semibold tracking-wider text-ink-dim">
                <span>{year}</span>
                <span className="rounded bg-black/5 px-1.5 py-0.5 text-[9px] text-ink-faint">{yearEvents.length}</span>
              </div>
              <div className="flex max-h-full flex-wrap gap-1.5">
                {yearEvents.map((event) => {
                  const style = KIND_STYLE[event.kind] ?? KIND_STYLE.evidence;
                  const Icon = style.icon;
                  const active = selectedId === event.id;
                  return (
                    <button
                      key={event.id}
                      onClick={() => onSelect(event)}
                      title={`${formatDate(event.date)} · ${event.title}\n${event.description}`}
                      className={cn(
                        'flex max-w-56 items-center gap-1.5 rounded-lg px-2.5 py-1 text-left transition-all',
                        active ? 'glass-option-active text-white' : 'glass-option',
                      )}
                    >
                      <Icon className="h-3 w-3 shrink-0" style={{ color: active ? '#ffffff' : style.color }} />
                      <span className={cn('truncate text-[11px]', active ? 'text-white' : 'text-ink-dim')}>{event.title}</span>
                      {event.demo && <span className={cn('font-mono text-[8.5px]', active ? 'text-white/70' : 'text-secondary')}>DEMO</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
