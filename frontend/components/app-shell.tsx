'use client';

import { useAuth } from '@/components/auth-provider';
import { Modal, StatusBadge, ToastBanner, useToast } from '@/components/ui';
import { posFetch, resolveAssetUrl } from '@/lib/api-client';
import { formatTaka } from '@/lib/format';
import { canAccessRoute, firstAllowedRoute, type PermissionKey } from '@/lib/rbac';
import type { RegisterShift } from '@/lib/types';
import { invalidateSettings, loadSettings } from '@/lib/settings-store';
import {
  Award,
  BarChart3,
  BookOpen,
  Boxes,
  ChevronUp,
  ClipboardList,
  Clock,
  FolderKanban,
  KeyRound,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  Moon,
  Package,
  Receipt,
  Ruler,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Sun,
  Tags,
  Truck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';

interface NavItem {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  anyOf: PermissionKey[];
}

interface NavGroup {
  label: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Counter',
    items: [
      { href: '/', label: 'Dashboard', icon: LayoutDashboard, anyOf: ['dashboard:view'] },
      { href: '/pos', label: 'POS Terminal', icon: ShoppingCart, anyOf: ['pos:sell'] },
      { href: '/shifts', label: 'Register Shifts', icon: Clock, anyOf: ['shifts:manage'] },
    ],
  },
  {
    label: 'Sales & Stock',
    items: [
      { href: '/sales', label: 'Sales & Returns', icon: Receipt, anyOf: ['sales:view', 'sales:return'] },
      { href: '/customers', label: 'Customers (AR)', icon: Users, anyOf: ['customers:manage'] },
      { href: '/products', label: 'Products Catalog', icon: Package, anyOf: ['products:view', 'products:manage'] },
      { href: '/categories', label: 'Categories', icon: Tags, anyOf: ['products:view', 'products:manage'] },
      { href: '/brands', label: 'Brands', icon: Award, anyOf: ['products:view', 'products:manage'] },
      { href: '/units', label: 'Units', icon: Ruler, anyOf: ['products:view', 'products:manage'] },
      { href: '/inventory', label: 'Inventory & Stock', icon: Boxes, anyOf: ['products:view', 'products:manage'] },
      { href: '/purchases', label: 'Purchases & AP', icon: Truck, anyOf: ['purchases:manage'] },
    ],
  },
  {
    label: 'Double-Entry Ledger',
    items: [
      { href: '/accounts', label: 'Chart of Accounts', icon: BookOpen, anyOf: ['accounts:view', 'accounts:manage'] },
      { href: '/expenses', label: 'Expenses', icon: Wallet, anyOf: ['expenses:manage'] },
      { href: '/expense-categories', label: 'Expense Categories', icon: FolderKanban, anyOf: ['expenses:manage'] },
      { href: '/reports', label: 'Reports & Analytics', icon: BarChart3, anyOf: ['reports:view'] },
    ],
  },
  {
    label: 'Administration',
    items: [
      { href: '/users', label: 'Users & Roles', icon: ShieldCheck, anyOf: ['users:view', 'users:manage'] },
      { href: '/audit-logs', label: 'Audit Logs', icon: ClipboardList, anyOf: ['audit:view'] },
      { href: '/settings', label: 'Business Settings', icon: Settings, anyOf: ['settings:manage'] },
    ],
  },
];

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, loading, logout, hasPermission, hasAnyPermission } = useAuth();
  const [dark, setDark] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [activeShift, setActiveShift] = useState<RegisterShift | null>(null);
  const [storeName, setStoreName] = useState('Pinnacle POS');
  const [storeLogoUrl, setStoreLogoUrl] = useState('');

  const [pwdOpen, setPwdOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const userMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!userMenuOpen) return;
    const onPointer = (e: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setUserMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [userMenuOpen]);

  useEffect(() => {
    setUserMenuOpen(false);
  }, [pathname]);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPwd, setSavingPwd] = useState(false);
  const { toast, show: showToast, clear } = useToast();

  useEffect(() => {
    const saved = window.localStorage.getItem('pos-theme');
    if (saved === 'dark') {
      setDark(true);
      document.documentElement.setAttribute('data-theme', 'dark');
    }
  }, []);

  useEffect(() => {
    if (loading) return;
    if (!user && pathname !== '/login') {
      router.replace('/login');
    }
  }, [loading, user, pathname, router]);

  useEffect(() => {
    if (!user) {
      setActiveShift(null);
      return;
    }
    // Refresh on sign-in and whenever a shift is opened or closed, rather than
    // on every navigation. The shifts screen dispatches 'pinnacle-shift-updated'.
    const refreshShift = () => {
      posFetch<{ activeShift: RegisterShift | null }>('shifts')
        .then((res) => setActiveShift(res.activeShift))
        .catch(() => { });
    };
    refreshShift();
    window.addEventListener('pinnacle-shift-updated', refreshShift);
    return () => window.removeEventListener('pinnacle-shift-updated', refreshShift);
  }, [user]);

  useEffect(() => {
    if (!user) return;
    const loadStoreName = () => {
      loadSettings()
        .then((s) => {
          if (s.storeName) setStoreName(s.storeName);
          setStoreLogoUrl(s.logoUrl ?? '');
        })
        .catch(() => { });
    };
    const onSettingsUpdated = () => {
      invalidateSettings();
      loadStoreName();
    };
    loadStoreName();
    window.addEventListener('pinnacle-settings-updated', onSettingsUpdated);
    return () => window.removeEventListener('pinnacle-settings-updated', onSettingsUpdated);
  }, [user]);

  function toggleTheme() {
    const next = !dark;
    setDark(next);
    document.documentElement.setAttribute('data-theme', next ? 'dark' : 'light');
    window.localStorage.setItem('pos-theme', next ? 'dark' : 'light');
  }

  async function handleLogout() {
    await logout();
    router.replace('/login');
  }

  async function handlePasswordChange(e: React.FormEvent) {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      showToast('New password and confirmation do not match.', 'error');
      return;
    }
    setSavingPwd(true);
    try {
      await posFetch('auth/password', {
        method: 'PATCH',
        body: { currentPassword, newPassword },
      });
      setPwdOpen(false);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      showToast('Password updated successfully.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not change password.', 'error');
    } finally {
      setSavingPwd(false);
    }
  }

  // Standalone render for login page
  if (pathname === '/login') {
    return <>{children}</>;
  }

  // Loading or redirecting to login
  if (loading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-bg text-fg">
        <div className="flex flex-col items-center gap-2 text-center">
          <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-deep font-mono text-base font-bold text-accent-bright">
            P
          </span>
          <p className="font-mono text-xs uppercase tracking-[0.12em] text-fg-3">
            Loading Pinnacle POS…
          </p>
        </div>
      </div>
    );
  }

  const visibleNavGroups = NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => hasAnyPermission(item.anyOf)),
  })).filter((group) => group.items.length > 0);

  const routeAllowed = canAccessRoute(pathname, user.permissions);
  const canShift = hasPermission('shifts:manage');
  const canSell = hasPermission('pos:sell');

  const initials = user.fullName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');

  return (
    <div className="flex min-h-screen bg-bg text-fg">
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex h-dvh w-72 max-w-[85vw] flex-col bg-deep text-deep-fg transition-transform lg:sticky lg:top-0 lg:h-screen lg:shrink-0 lg:translate-x-0 ${mobileOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-deep-line px-5 py-5">
          <Link href={firstAllowedRoute(user.permissions)} className="flex items-center gap-2.5">
            {storeLogoUrl ? (
              <img
                src={resolveAssetUrl(storeLogoUrl)}
                alt={storeName}
                className="h-8 w-8 shrink-0 rounded-md bg-white/10 object-contain p-0.5"
              />
            ) : (
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-accent-bright/20 font-mono text-sm font-bold text-accent-bright">
                {(storeName[0] || 'P').toUpperCase()}
              </span>
            )}
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold tracking-[-0.01em] text-deep-fg">
                {storeName}
              </div>

            </div>
          </Link>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="rounded p-1 text-deep-fg-2 hover:bg-deep-2 lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="sidebar-nav min-h-0 flex-1 space-y-6 overflow-y-auto px-4 py-5">
          {visibleNavGroups.map((group) => (
            <div key={group.label}>
              <div className="mb-2 px-3 font-mono text-[9px] font-medium uppercase tracking-[0.14em] text-deep-fg-2/70">
                {group.label}
              </div>
              <div className="space-y-1">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active =
                    item.href === '/'
                      ? pathname === '/'
                      : pathname === item.href || pathname.startsWith(`${item.href}/`);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMobileOpen(false)}
                      className={`flex items-center gap-3 rounded-md px-3 py-2.5 text-[13px] font-medium transition-colors ${active
                          ? 'bg-accent-bright/15 text-accent-bright'
                          : 'text-deep-fg-2 hover:bg-deep-2 hover:text-deep-fg'
                        }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span>{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="shrink-0 space-y-3 border-t border-deep-line p-4">
          {canShift ? (
            <Link
              href="/shifts"
              className="block rounded-md border border-deep-line bg-deep-2 p-3 transition-colors hover:border-accent-bright/40"
            >
              <div className="flex items-center justify-between">
                <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-deep-fg-2">
                  Register Shift
                </span>
                <span
                  className={`h-2 w-2 rounded-full ${activeShift ? 'bg-accent-bright' : 'bg-amber-400'
                    }`}
                />
              </div>
              {activeShift ? (
                <div className="mt-1">
                  <div className="text-xs font-medium text-deep-fg">
                    {activeShift.shiftNo} · {activeShift.cashierName}
                  </div>
                  <div className="mt-0.5 font-mono text-[10px] text-deep-fg-2">
                    Drawer: {formatTaka(activeShift.expectedCashMinor)}
                  </div>
                </div>
              ) : (
                <div className="mt-1 text-xs text-amber-300">No shift open · Click to open</div>
              )}
            </Link>
          ) : null}

          <div ref={userMenuRef} className="relative">
            {userMenuOpen ? (
              <div
                role="menu"
                className="absolute bottom-full left-0 right-0 z-50 mb-2 overflow-hidden rounded-md border border-deep-line bg-deep-2 py-1 shadow-xl"
              >
                <div className="border-b border-deep-line px-3 py-2">
                  <div className="truncate text-xs font-medium text-deep-fg">{user.fullName}</div>
                  <div className="truncate font-mono text-[10px] text-deep-fg-2">@{user.username}</div>
                  {user.email ? (
                    <div className="truncate text-[10px] text-deep-fg-2">{user.email}</div>
                  ) : null}
                </div>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setUserMenuOpen(false);
                    setPwdOpen(true);
                  }}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-deep-fg-2 transition-colors hover:bg-deep hover:text-deep-fg"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  Change Password
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setUserMenuOpen(false);
                    void handleLogout();
                  }}
                  className="flex w-full items-center gap-2 border-t border-deep-line px-3 py-2 text-left text-xs text-red-300 transition-colors hover:bg-deep hover:text-red-200"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sign Out
                </button>
              </div>
            ) : null}

            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={userMenuOpen}
              onClick={() => setUserMenuOpen((v) => !v)}
              className={`flex w-full items-center gap-3 rounded-md border p-3 text-left transition-colors ${userMenuOpen
                  ? 'border-accent-bright/40 bg-deep'
                  : 'border-deep-line bg-deep-2 hover:border-accent-bright/40'
                }`}
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent-bright/20 font-mono text-xs font-bold text-accent-bright">
                {initials || 'U'}
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs font-medium text-deep-fg">{user.fullName}</div>
                <div className="truncate font-mono text-[9px] uppercase tracking-widest text-accent-bright">
                  {user.roleName}
                </div>
              </div>
              <ChevronUp
                className={`h-4 w-4 shrink-0 text-deep-fg-2 transition-transform ${userMenuOpen ? '' : 'rotate-180'
                  }`}
              />
            </button>
          </div>
        </div>
      </aside>

      {mobileOpen ? (
        <div
          className="fixed inset-0 z-30 bg-black/40 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      ) : null}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-13 items-center justify-between gap-3 border-b border-line bg-surface/90 px-4 backdrop-blur-sm sm:px-5 lg:px-6 xl:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded p-1.5 text-fg-2 hover:bg-surface-2 lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            {canSell ? (
              <Link
                href="/pos"
                className="inline-flex items-center gap-1.5 rounded-md bg-accent px-3 py-1.5 text-xs font-semibold text-accent-contrast hover:opacity-90"
              >
                <ShoppingCart className="h-3.5 w-3.5" />
                New POS Sale
              </Link>
            ) : (
              <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-fg-3">
                Signed in as {user.roleName}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            {canShift ? (
              activeShift ? (
                <Link
                  href="/shifts"
                  className="hidden items-center gap-1.5 rounded-full border border-ok/30 bg-ok-wash px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.06em] text-ok sm:inline-flex"
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-ok" />
                  {activeShift.shiftNo} Open
                </Link>
              ) : (
                <Link
                  href="/shifts"
                  className="hidden items-center gap-1.5 rounded-full border border-warn/30 bg-warn-wash px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.06em] text-warn sm:inline-flex"
                >
                  Shift Closed
                </Link>
              )
            ) : null}

            <div className="hidden items-center gap-2 rounded-md border border-line bg-surface-2 px-2.5 py-1 md:flex">
              <span className="text-xs font-medium text-fg">{user.fullName}</span>
              <StatusBadge status={user.roleCode} />
            </div>

            <button
              type="button"
              onClick={toggleTheme}
              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-line bg-surface-2 text-fg-2 hover:text-fg"
              title="Toggle light / dark theme"
            >
              {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </header>

        <main className="w-full flex-1 p-4 sm:p-5 lg:p-6 xl:p-8">
          {routeAllowed ? (
            children
          ) : (
            <div className="mx-auto mt-12 max-w-md panel p-6 text-center">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-danger-wash text-danger">
                <Lock className="h-5 w-5" />
              </div>
              <h2 className="text-base font-semibold text-fg">Access Restricted</h2>
              <p className="mt-1.5 text-xs text-fg-3">
                Your current role (<strong>{user.roleName}</strong>) does not have permission to
                access <span className="font-mono">{pathname}</span>. Contact an administrator if
                you need access.
              </p>
              <div className="mt-5 flex justify-center gap-2">
                <Link href={firstAllowedRoute(user.permissions)} className="btn-primary">
                  Go to Allowed Page
                </Link>
                <button type="button" onClick={handleLogout} className="btn">
                  Switch Account
                </button>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Change Own Password Modal */}
      <Modal
        open={pwdOpen}
        onClose={() => setPwdOpen(false)}
        title="Change Password"
        subtitle={`Update sign-in password for @${user.username}`}
        maxWidth="max-w-sm"
      >
        <form onSubmit={handlePasswordChange} className="space-y-3">
          <div>
            <label className="label">Current Password *</label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="input"
            />
          </div>
          <div>
            <label className="label">New Password (min 6 chars) *</label>
            <input
              type="password"
              required
              minLength={6}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="input"
            />
          </div>
          <div>
            <label className="label">Confirm New Password *</label>
            <input
              type="password"
              required
              minLength={6}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="input"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className="btn" onClick={() => setPwdOpen(false)}>
              Cancel
            </button>
            <button type="submit" disabled={savingPwd} className="btn-primary">
              {savingPwd ? 'Saving…' : 'Update Password'}
            </button>
          </div>
        </form>
      </Modal>

      <ToastBanner toast={toast} onClose={clear} />
    </div>
  );
}
