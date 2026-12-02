'use client';

/** First-time profile confirmation after Google sign-in — no password, identity comes from Google. */

import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, Building2, GraduationCap, Lightbulb } from 'lucide-react';

import { Avatar } from '@/components/auth/google-sign-in';
import { Button, Field, Input, PageTransition } from '@/components/ui';
import { useAuth } from '@/lib/auth/auth-context';
import { formatDateTime } from '@/lib/utils';

export default function ProfileSetupPage() {
  const router = useRouter();
  const { status, user, google, needsProfile, completeProfile, updateDisplayName, preferences } = useAuth();

  const [displayNameInput, setDisplayNameInput] = useState(user?.display_name ?? google?.name ?? '');
  const [interest, setInterest] = useState(preferences?.research_interest ?? '');
  const [organization, setOrganization] = useState(preferences?.organization ?? '');
  const [role, setRole] = useState(preferences?.role ?? '');

  const [savedMsg, setSavedMsg] = useState(false);

  useEffect(() => {
    if (status === 'unauthenticated') router.replace('/sign-in');
  }, [status, router]);

  if (status !== 'authenticated') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-void">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    );
  }

  const name = user?.display_name ?? google?.name ?? user?.email ?? 'Researcher';

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = displayNameInput.trim();
    if (trimmed && trimmed !== user?.display_name) {
      await updateDisplayName(trimmed).catch(() => null);
    }
    const wasOnboarding = needsProfile;
    completeProfile({
      research_interest: interest.trim() || undefined,
      organization: organization.trim() || undefined,
      role: role.trim() || undefined,
    });
    if (wasOnboarding) {
      router.replace('/dashboard');
    } else {
      setSavedMsg(true);
    }
  };

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-void px-6 py-12">
      <div className="aurora" aria-hidden />
      <PageTransition className="w-full max-w-lg">
        <div className="glass-surface glow-edge w-full rounded-2xl p-8">
          <div className="flex flex-col items-center text-center">
            <Avatar src={google?.picture} name={name} size={72} />
            <p className="mt-4 font-mono text-[10.5px] uppercase tracking-[0.22em] text-primary">Welcome</p>
            <h1 className="mt-2 text-[22px] font-semibold text-ink">{name}</h1>
            <p className="mt-1 text-[13px] text-ink-dim">{user?.email}</p>
            <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
              <span className="glass-option rounded px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-ink-faint">
                Google account
              </span>
              <span className="glass-option rounded px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-ink-faint">
                Signed in {formatDateTime(new Date().toISOString())}
              </span>
            </div>
          </div>

          <form onSubmit={submit} className="mt-8 space-y-4">
            <p className="text-[12.5px] leading-relaxed text-ink-dim">
              Tell us a bit about your focus if you’d like — it’s optional and saved only in this browser.
            </p>

            <Field label="Display name" htmlFor="p-display-name">
              <Input
                id="p-display-name"
                value={displayNameInput}
                onChange={(e) => setDisplayNameInput(e.target.value)}
                placeholder="Your display name"
              />
            </Field>

            <Field label="Research interest" htmlFor="interest">
              <div className="relative">
                <Lightbulb className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-faint" />
                <Input
                  id="interest"
                  value={interest}
                  onChange={(e) => setInterest(e.target.value)}
                  placeholder="Floods, urban growth, crops…"
                  className="pl-9"
                />
              </div>
            </Field>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Organization" htmlFor="org">
                <div className="relative">
                  <Building2 className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-faint" />
                  <Input
                    id="org"
                    value={organization}
                    onChange={(e) => setOrganization(e.target.value)}
                    placeholder="Team or school"
                    className="pl-9"
                  />
                </div>
              </Field>
              <Field label="Role" htmlFor="role">
                <div className="relative">
                  <GraduationCap className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-faint" />
                  <Input
                    id="role"
                    value={role}
                    onChange={(e) => setRole(e.target.value)}
                    placeholder="Researcher, Analyst…"
                    className="pl-9"
                  />
                </div>
              </Field>
            </div>

            {savedMsg && (
              <div className="rounded-xl border border-success/30 bg-success/10 px-3.5 py-2.5 text-[12.5px] text-success">
                Profile updated successfully.
              </div>
            )}

            <div className="flex flex-wrap gap-2.5">
              <Button type="submit" variant="primary" size="lg" className="flex-1" icon={<ArrowRight className="h-4 w-4" />}>
                {needsProfile ? 'Enter SAATRAAI' : 'Save profile'}
              </Button>
              {!needsProfile && (
                <Button type="button" variant="secondary" size="lg" onClick={() => router.push('/dashboard')}>
                  Back to dashboard
                </Button>
              )}
            </div>
          </form>
        </div>
      </PageTransition>
    </main>
  );
}
