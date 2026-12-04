'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Lock, LogIn, ShieldCheck, User, AlertCircle } from 'lucide-react';
import { posFetch } from '@/lib/api-client';
import { firstAllowedRoute } from '@/lib/rbac';
import { useAuth } from '@/components/auth-provider';
import type { UserAccount } from '@/lib/types';

const DEMO_ACCOUNTS = [
  { label: 'Administrator', username: 'admin', pass: 'admin123', badge: 'Full Access' },
  { label: 'Store Manager', username: 'manager', pass: 'manager123', badge: 'Operations & Reports' },
  { label: 'Cashier', username: 'farhana', pass: 'cashier123', badge: 'POS & Shifts' },
  { label: 'Accountant', username: 'accountant', pass: 'account123', badge: 'COA & Financials' },
];

export default function LoginPage() {
  const router = useRouter();
  const { user, loading, setUser } = useAuth();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!loading && user) {
      router.replace(firstAllowedRoute(user.permissions));
    }
  }, [loading, user, router]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await posFetch<{ user: UserAccount }>('auth/login', {
        method: 'POST',
        body: { identifier, password },
      });
      setUser(res.user);
      router.replace(firstAllowedRoute(res.user.permissions));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setSubmitting(false);
    }
  }

  function fillDemo(username: string, pass: string) {
    setIdentifier(username);
    setPassword(pass);
    setError(null);
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-bg px-4 py-10">
      <div className="w-full max-w-md space-y-5">
        <div className="text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-deep font-mono text-lg font-bold text-accent-bright shadow-sm">
            P
          </div>
          <h1 className="text-2xl font-semibold tracking-[-0.02em] text-fg">Pinnacle POS</h1>
          <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.14em] text-fg-3">
            Role-Based Point of Sale &amp; Double-Entry Ledger
          </p>
        </div>

        <div className="panel p-6">
          <div className="mb-4 flex items-center gap-2 border-b border-line pb-3">
            <ShieldCheck className="h-4 w-4 text-accent" />
            <h2 className="text-sm font-semibold text-fg">Staff Sign In</h2>
          </div>

          {error ? (
            <div className="mb-4 flex items-center gap-2 rounded-md border border-danger/30 bg-danger-wash px-3 py-2 text-xs text-danger">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="label">Username or Email</label>
              <div className="relative">
                <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-3" />
                <input
                  type="text"
                  required
                  autoComplete="username"
                  autoFocus
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="e.g. admin or farhana"
                  className="input pl-9"
                />
              </div>
            </div>

            <div>
              <label className="label">Password</label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-3" />
                <input
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="input pl-9"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="btn-primary w-full py-2.5 text-sm"
            >
              <LogIn className="h-4 w-4" />
              {submitting ? 'Signing in…' : 'Sign In'}
            </button>
          </form>
        </div>

        <div className="panel p-4">
          <div className="mb-2.5 flex items-center justify-between">
            <span className="font-mono text-[10px] font-medium uppercase tracking-[0.12em] text-fg-3">
              Quick-Fill Role Accounts
            </span>
            <span className="text-[11px] text-fg-3">Click to autofill</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {DEMO_ACCOUNTS.map((acc) => (
              <button
                key={acc.username}
                type="button"
                onClick={() => fillDemo(acc.username, acc.pass)}
                className="rounded-md border border-line bg-surface-2 px-3 py-2 text-left transition-colors hover:border-accent hover:bg-accent-wash/40"
              >
                <div className="text-xs font-semibold text-fg">{acc.label}</div>
                <div className="mt-0.5 font-mono text-[10px] text-fg-3">
                  {acc.username} / {acc.pass}
                </div>
                <div className="mt-1 text-[10px] text-accent">{acc.badge}</div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
