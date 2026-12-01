'use client';

/** Orbital Earth reference visual with non-live telemetry overlay. */

import { cn } from '@/lib/utils';

export function EarthVisual({ className }: { className?: string }) {
  return (
    <div className={cn('pointer-events-none relative aspect-square w-full max-w-[520px]', className)} aria-hidden>
      {/* soft field behind the globe */}
      <div className="absolute inset-[8%] rounded-full bg-[radial-gradient(circle_at_35%_30%,rgba(11,12,16,0.06),rgba(11,12,16,0.02)_50%,transparent_72%)]" />

      <div
        className="absolute inset-[14%] overflow-hidden rounded-full"
        style={{
          WebkitMaskImage: 'linear-gradient(to left, rgba(0, 0, 0, 1) 38%, rgba(0, 0, 0, 0.65) 68%, rgba(0, 0, 0, 0) 100%)',
          maskImage: 'linear-gradient(to left, rgba(0, 0, 0, 1) 38%, rgba(0, 0, 0, 0.65) 68%, rgba(0, 0, 0, 0) 100%)',
        }}
      >
        <video
          src="/saatraai-earth-loop.mp4"
          autoPlay
          loop
          muted
          playsInline
          preload="auto"
          className="h-full w-full scale-[1.06] object-cover"
        />
        <div
          className="pointer-events-none absolute inset-0 rounded-full"
          style={{
            background: 'linear-gradient(to left, transparent 35%, rgba(245, 245, 247, 0.55) 72%, rgba(245, 245, 247, 0.96) 100%)',
          }}
        />
      </div>

      {/* These labels describe the illustration; no live collection or sensor metadata is shown. */}
      <div className="absolute left-0 top-[6%] space-y-1">
        <TelemetryLine label="SURFACE" value="BLUE MARBLE" />
        <TelemetryLine label="LAYER" value="WORLD ATLAS" />
      </div>
      <div className="absolute right-0 bottom-[6%] space-y-1 text-right">
        <TelemetryLine label="MODE" value="REFERENCE GLOBE" align="end" />
      </div>
    </div>
  );
}

function TelemetryLine({ label, value, align = 'start' }: { label: string; value: string; align?: 'start' | 'end' }) {
  return (
    <div className={align === 'end' ? 'text-right' : ''}>
      <span className="font-mono text-[9.5px] uppercase tracking-[0.18em] text-ink-faint">{label} </span>
      <span className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-primary/80">{value}</span>
    </div>
  );
}
