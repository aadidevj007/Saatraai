import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Admin — SAATRAAI',
  robots: { index: false, follow: false },
};

/**
 * Admin layout: completely separate from the (app) user layout.
 * No sidebar, no Google auth — only admin-specific UI.
 */
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-gradient-to-br from-[#0b0c10] via-[#111218] to-[#1a1b22] text-white">
      {/* top nav */}
      <header className="border-b border-white/10 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-3">
          <div className="flex items-center gap-3">
            <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-white/40">SAATRAAI</span>
            <span className="font-mono text-[10px] text-white/20">·</span>
            <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-amber-400">Admin Console</span>
          </div>
          <span className="rounded-full border border-amber-400/30 bg-amber-400/10 px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-amber-400">
            Owner Access
          </span>
        </div>
      </header>
      {children}
    </div>
  );
}
