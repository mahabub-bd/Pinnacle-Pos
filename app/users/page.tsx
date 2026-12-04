'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  UserPlus,
  ShieldPlus,
  Search,
  Pencil,
  Trash2,
  UserCheck,
  UserX,
  Check,
  Minus,
  ShieldCheck,
  Users as UsersIcon,
  Lock,
} from 'lucide-react';
import { posFetch } from '@/lib/api-client';
import { formatDateTime } from '@/lib/format';
import {
  ALL_PERMISSION_KEYS,
  PERMISSION_GROUPS,
  PERMISSIONS,
  SYSTEM_ROLE_IDS,
  type PermissionKey,
} from '@/lib/rbac';
import { useAuth } from '@/components/auth-provider';
import { Modal, PageHeader, StatusBadge, ToastBanner, useToast } from '@/components/ui';
import type { Role, UserAccount } from '@/lib/types';

type TabKey = 'users' | 'roles';

export default function UsersAndRolesPage() {
  const { user: currentUser, hasPermission, refresh: refreshAuth } = useAuth();
  const canManage = hasPermission('users:manage');

  const [tab, setTab] = useState<TabKey>('users');
  const [users, setUsers] = useState<UserAccount[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');

  // User Create / Edit Modal
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserAccount | null>(null);
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [roleId, setRoleId] = useState<string>(SYSTEM_ROLE_IDS.CASHIER);
  const [password, setPassword] = useState('');
  const [active, setActive] = useState(true);
  const [savingUser, setSavingUser] = useState(false);

  // Role Create / Edit Modal
  const [roleModalOpen, setRoleModalOpen] = useState(false);
  const [editingRole, setEditingRole] = useState<Role | null>(null);
  const [roleCode, setRoleCode] = useState('');
  const [roleName, setRoleName] = useState('');
  const [roleDesc, setRoleDesc] = useState('');
  const [rolePerms, setRolePerms] = useState<PermissionKey[]>([]);
  const [savingRole, setSavingRole] = useState(false);

  const { toast, show: showToast, clear } = useToast();

  const loadData = useCallback(async () => {
    try {
      const [usersData, rolesData] = await Promise.all([
        posFetch<UserAccount[]>('users'),
        posFetch<Role[]>('roles'),
      ]);
      setUsers(usersData);
      setRoles(rolesData);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load users and roles.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== 'ALL' && u.roleId !== roleFilter) return false;
      if (statusFilter === 'active' && !u.active) return false;
      if (statusFilter === 'inactive' && u.active) return false;
      if (!q) return true;
      return (
        u.fullName.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        (u.email?.toLowerCase().includes(q) ?? false) ||
        (u.phone?.toLowerCase().includes(q) ?? false) ||
        u.roleName.toLowerCase().includes(q)
      );
    });
  }, [users, search, roleFilter, statusFilter]);

  const activeCount = users.filter((u) => u.active).length;
  const inactiveCount = users.length - activeCount;

  // --- User Modal Helpers ---
  function openCreateUser() {
    setEditingUser(null);
    setFullName('');
    setUsername('');
    setEmail('');
    setPhone('');
    setRoleId(roles.find((r) => r.id === SYSTEM_ROLE_IDS.CASHIER)?.id ?? roles[0]?.id ?? '');
    setPassword('');
    setActive(true);
    setUserModalOpen(true);
  }

  function openEditUser(u: UserAccount) {
    setEditingUser(u);
    setFullName(u.fullName);
    setUsername(u.username);
    setEmail(u.email ?? '');
    setPhone(u.phone ?? '');
    setRoleId(u.roleId);
    setPassword('');
    setActive(u.active);
    setUserModalOpen(true);
  }

  async function handleSaveUser(e: React.FormEvent) {
    e.preventDefault();
    setSavingUser(true);
    try {
      if (editingUser) {
        await posFetch(`users/${editingUser.id}`, {
          method: 'PATCH',
          body: {
            fullName,
            username,
            email,
            phone,
            roleId,
            active,
            ...(password.trim() ? { password } : {}),
          },
        });
        showToast(`Updated user "${fullName}".`);
        if (editingUser.id === currentUser?.id) {
          void refreshAuth();
        }
      } else {
        await posFetch('users', {
          method: 'POST',
          body: {
            fullName,
            username,
            email,
            phone,
            roleId,
            password,
            active,
          },
        });
        showToast(`Created user "@${username.trim().toLowerCase()}".`);
      }
      setUserModalOpen(false);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save user.', 'error');
    } finally {
      setSavingUser(false);
    }
  }

  async function handleToggleActive(u: UserAccount) {
    try {
      await posFetch(`users/${u.id}`, {
        method: 'PATCH',
        body: { active: !u.active },
      });
      showToast(u.active ? `Deactivated ${u.fullName}.` : `Activated ${u.fullName}.`);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update status.', 'error');
    }
  }

  async function handleDeleteUser(u: UserAccount) {
    if (!window.confirm(`Permanently delete user "${u.fullName}" (@${u.username})?`)) return;
    try {
      await posFetch(`users/${u.id}`, { method: 'DELETE' });
      showToast(`Deleted user "${u.fullName}".`);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not delete user.', 'error');
    }
  }

  // --- Role Modal Helpers ---
  function openCreateRole() {
    setEditingRole(null);
    setRoleCode('');
    setRoleName('');
    setRoleDesc('');
    setRolePerms(['dashboard:view', 'pos:sell', 'sales:view', 'products:view']);
    setRoleModalOpen(true);
  }

  function openEditRole(r: Role) {
    setEditingRole(r);
    setRoleCode(r.code);
    setRoleName(r.name);
    setRoleDesc(r.description ?? '');
    setRolePerms([...r.permissions]);
    setRoleModalOpen(true);
  }

  function togglePerm(key: PermissionKey) {
    setRolePerms((prev) =>
      prev.includes(key) ? prev.filter((p) => p !== key) : [...prev, key],
    );
  }

  function toggleGroupPerms(group: string) {
    const groupKeys = PERMISSIONS.filter((p) => p.group === group).map((p) => p.key);
    const allSelected = groupKeys.every((k) => rolePerms.includes(k));
    if (allSelected) {
      setRolePerms((prev) => prev.filter((k) => !groupKeys.includes(k)));
    } else {
      setRolePerms((prev) => Array.from(new Set([...prev, ...groupKeys])));
    }
  }

  async function handleSaveRole(e: React.FormEvent) {
    e.preventDefault();
    setSavingRole(true);
    try {
      if (editingRole) {
        await posFetch(`roles/${editingRole.id}`, {
          method: 'PATCH',
          body: {
            name: roleName,
            description: roleDesc,
            permissions: rolePerms,
          },
        });
        showToast(`Updated role "${roleName}".`);
        if (editingRole.id === currentUser?.roleId) {
          void refreshAuth();
        }
      } else {
        await posFetch('roles', {
          method: 'POST',
          body: {
            code: roleCode,
            name: roleName,
            description: roleDesc,
            permissions: rolePerms,
          },
        });
        showToast(`Created custom role "${roleName}".`);
      }
      setRoleModalOpen(false);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save role.', 'error');
    } finally {
      setSavingRole(false);
    }
  }

  async function handleDeleteRole(r: Role) {
    if (!window.confirm(`Delete custom role "${r.name}"?`)) return;
    try {
      await posFetch(`roles/${r.id}`, { method: 'DELETE' });
      showToast(`Deleted role "${r.name}".`);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not delete role.', 'error');
    }
  }

  const isEditingAdminRole = editingRole?.id === SYSTEM_ROLE_IDS.ADMIN;

  return (
    <div>
      <PageHeader
        eyebrow="Administration · RBAC"
        title="Users & Role-Based Access"
        subtitle="Manage staff accounts, assign roles, and configure granular module permissions across POS, Inventory, and Accounting."
        actions={
          canManage ? (
            <>
              <button type="button" onClick={openCreateRole} className="btn">
                <ShieldPlus className="h-3.5 w-3.5" />
                New Role
              </button>
              <button type="button" onClick={openCreateUser} className="btn-primary">
                <UserPlus className="h-3.5 w-3.5" />
                New User
              </button>
            </>
          ) : null
        }
      />

      {/* KPI Summary */}
      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="panel p-3.5">
          <div className="label">Total Staff Users</div>
          <div className="mono-num text-xl font-semibold">{users.length}</div>
        </div>
        <div className="panel p-3.5">
          <div className="label">Active Accounts</div>
          <div className="mono-num text-xl font-semibold text-ok">{activeCount}</div>
        </div>
        <div className="panel p-3.5">
          <div className="label">Inactive / Suspended</div>
          <div className="mono-num text-xl font-semibold text-danger">{inactiveCount}</div>
        </div>
        <div className="panel p-3.5">
          <div className="label">Configured Roles</div>
          <div className="mono-num text-xl font-semibold text-accent">{roles.length}</div>
        </div>
      </div>

      {/* Tabs */}
      <div className="mb-4 flex items-center gap-2 border-b border-line pb-2.5">
        <button
          type="button"
          onClick={() => setTab('users')}
          className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
            tab === 'users'
              ? 'bg-accent text-accent-contrast'
              : 'text-fg-2 hover:bg-surface-2 hover:text-fg'
          }`}
        >
          <UsersIcon className="h-3.5 w-3.5" />
          User List ({users.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('roles')}
          className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
            tab === 'roles'
              ? 'bg-accent text-accent-contrast'
              : 'text-fg-2 hover:bg-surface-2 hover:text-fg'
          }`}
        >
          <ShieldCheck className="h-3.5 w-3.5" />
          Roles &amp; Permission Matrix ({roles.length})
        </button>
      </div>

      {tab === 'users' ? (
        <>
          {/* Filter Bar */}
          <div className="panel mb-4 flex flex-wrap items-center gap-3 p-3">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-3" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, @username, email, phone, or role…"
                className="input py-1.5 pl-9 text-xs"
              />
            </div>

            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="input w-auto py-1.5 text-xs"
            >
              <option value="ALL">All Roles</option>
              {roles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} ({r.userCount})
                </option>
              ))}
            </select>

            <div className="flex rounded-md border border-line bg-surface-2 p-0.5 text-xs">
              {(['all', 'active', 'inactive'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`rounded px-2.5 py-1 capitalize transition-colors ${
                    statusFilter === st
                      ? 'bg-surface font-medium text-fg shadow-xs'
                      : 'text-fg-3 hover:text-fg'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          {/* Users Table */}
          <div className="panel">
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>User</th>
                    <th>Contact</th>
                    <th>Role</th>
                    <th>Permissions</th>
                    <th>Status</th>
                    <th>Last Login</th>
                    {canManage ? <th className="text-right">Actions</th> : null}
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr>
                      <td colSpan={canManage ? 7 : 6} className="py-8 text-center text-xs text-fg-3">
                        Loading staff directory…
                      </td>
                    </tr>
                  ) : filteredUsers.length === 0 ? (
                    <tr>
                      <td colSpan={canManage ? 7 : 6} className="py-8 text-center text-xs text-fg-3">
                        No users match your search filter.
                      </td>
                    </tr>
                  ) : (
                    filteredUsers.map((u) => {
                      const isSelf = u.id === currentUser?.id;
                      const initials = u.fullName
                        .split(/\s+/)
                        .filter(Boolean)
                        .slice(0, 2)
                        .map((p) => p[0]?.toUpperCase() ?? '')
                        .join('');
                      return (
                        <tr key={u.id}>
                          <td>
                            <div className="flex items-center gap-2.5">
                              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent-wash font-mono text-xs font-bold text-accent">
                                {initials || 'U'}
                              </span>
                              <div>
                                <div className="flex items-center gap-1.5 font-medium text-fg">
                                  <span>{u.fullName}</span>
                                  {isSelf ? (
                                    <span className="rounded bg-accent-wash px-1.5 py-0.5 font-mono text-[9px] uppercase text-accent">
                                      You
                                    </span>
                                  ) : null}
                                </div>
                                <div className="font-mono text-[11px] text-fg-3">@{u.username}</div>
                              </div>
                            </div>
                          </td>
                          <td className="text-xs text-fg-2">
                            <div>{u.email || '—'}</div>
                            {u.phone ? <div className="text-fg-3">{u.phone}</div> : null}
                          </td>
                          <td>
                            <StatusBadge status={u.roleCode} />
                            <div className="mt-0.5 text-[11px] text-fg-3">{u.roleName}</div>
                          </td>
                          <td className="mono-num text-xs text-fg-2">
                            {u.permissions.length} / {ALL_PERMISSION_KEYS.length}
                          </td>
                          <td>
                            <StatusBadge status={u.active ? 'ACTIVE' : 'INACTIVE'} />
                          </td>
                          <td className="text-xs text-fg-3">
                            {u.lastLoginAt ? formatDateTime(u.lastLoginAt) : 'Never signed in'}
                          </td>
                          {canManage ? (
                            <td className="text-right">
                              <div className="inline-flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => openEditUser(u)}
                                  className="btn px-2 py-1 text-[11px]"
                                  title="Edit user"
                                >
                                  <Pencil className="h-3 w-3" />
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  disabled={isSelf}
                                  onClick={() => handleToggleActive(u)}
                                  className="btn px-2 py-1 text-[11px]"
                                  title={u.active ? 'Deactivate account' : 'Activate account'}
                                >
                                  {u.active ? (
                                    <UserX className="h-3 w-3 text-warn" />
                                  ) : (
                                    <UserCheck className="h-3 w-3 text-ok" />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  disabled={isSelf}
                                  onClick={() => handleDeleteUser(u)}
                                  className="btn-danger px-2 py-1 text-[11px]"
                                  title="Delete user"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              </div>
                            </td>
                          ) : null}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : (
        <div className="space-y-5">
          {/* Role Summary Cards */}
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
            {roles.map((r) => (
              <div key={r.id} className="panel flex flex-col justify-between p-4">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <StatusBadge status={r.code} />
                      <h3 className="mt-2 text-sm font-semibold text-fg">{r.name}</h3>
                    </div>
                    <span className="font-mono text-[10px] uppercase text-fg-3">
                      {r.isSystem ? 'System' : 'Custom'}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-fg-3">
                    {r.description || 'Custom role permission profile.'}
                  </p>
                </div>

                <div className="mt-4 border-t border-line pt-3">
                  <div className="flex items-center justify-between text-xs text-fg-2">
                    <span>
                      <strong className="mono-num text-fg">{r.userCount}</strong> user(s)
                    </span>
                    <span className="mono-num text-[11px] text-fg-3">
                      {r.permissions.length}/{ALL_PERMISSION_KEYS.length} perms
                    </span>
                  </div>
                  {canManage ? (
                    <div className="mt-2.5 flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEditRole(r)}
                        className="btn flex-1 py-1 text-[11px]"
                      >
                        <Pencil className="h-3 w-3" />
                        {r.id === SYSTEM_ROLE_IDS.ADMIN ? 'Details' : 'Edit Permissions'}
                      </button>
                      {!r.isSystem ? (
                        <button
                          type="button"
                          disabled={r.userCount > 0}
                          onClick={() => handleDeleteRole(r)}
                          className="btn-danger px-2 py-1 text-[11px]"
                          title={
                            r.userCount > 0
                              ? 'Reassign users before deleting'
                              : 'Delete custom role'
                          }
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              </div>
            ))}
          </div>

          {/* Permission Matrix Table */}
          <div className="panel">
            <div className="panel-head">
              <div>
                <h2 className="panel-title">Role Permission Matrix</h2>
                <p className="mt-0.5 text-xs text-fg-3">
                  Every API route and navigation page enforces these permissions on the server.
                </p>
              </div>
              {canManage ? (
                <button type="button" onClick={openCreateRole} className="btn-primary">
                  <ShieldPlus className="h-3.5 w-3.5" />
                  Create Custom Role
                </button>
              ) : null}
            </div>
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Permission</th>
                    {roles.map((r) => (
                      <th key={r.id} className="text-center">
                        <div>{r.name}</div>
                        <div className="mt-0.5 font-mono text-[9px] text-fg-3">{r.code}</div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {PERMISSION_GROUPS.map((group) => {
                    const groupPerms = PERMISSIONS.filter((p) => p.group === group);
                    return [
                      <tr key={`grp-${group}`} className="bg-surface-2/80">
                        <td
                          colSpan={roles.length + 1}
                          className="py-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-accent"
                        >
                          {group}
                        </td>
                      </tr>,
                      ...groupPerms.map((perm) => (
                        <tr key={perm.key}>
                          <td>
                            <div className="text-xs font-medium text-fg">{perm.label}</div>
                            <div className="text-[11px] text-fg-3">
                              {perm.description}{' '}
                              <span className="font-mono text-[10px] opacity-75">({perm.key})</span>
                            </div>
                          </td>
                          {roles.map((r) => {
                            const granted = r.permissions.includes(perm.key);
                            return (
                              <td key={r.id} className="text-center">
                                {granted ? (
                                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-ok-wash text-ok">
                                    <Check className="h-3.5 w-3.5" />
                                  </span>
                                ) : (
                                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-surface-2 text-fg-3/50">
                                    <Minus className="h-3.5 w-3.5" />
                                  </span>
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      )),
                    ];
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit User Modal */}
      <Modal
        open={userModalOpen}
        onClose={() => setUserModalOpen(false)}
        title={editingUser ? `Edit User · @${editingUser.username}` : 'Add Staff User'}
        subtitle={
          editingUser
            ? 'Update user profile, role assignment, account status, or reset password.'
            : 'Create a new staff login and assign a role.'
        }
      >
        <form onSubmit={handleSaveUser} className="space-y-3.5">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label">Full Name *</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g. Rafiqul Islam"
                className="input"
              />
            </div>
            <div>
              <label className="label">Username *</label>
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="e.g. rafiq.pos"
                className="input font-mono"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label">Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="staff@pinnaclemart.com"
                className="input"
              />
            </div>
            <div>
              <label className="label">Phone</label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+880 17XX-XXXXXX"
                className="input"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label">Assigned Role *</label>
              <select
                required
                value={roleId}
                onChange={(e) => setRoleId(e.target.value)}
                className="input"
              >
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} ({r.code})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">
                {editingUser ? 'New Password (leave blank to keep)' : 'Initial Password *'}
              </label>
              <input
                type="password"
                required={!editingUser}
                minLength={editingUser ? undefined : 6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={editingUser ? '••••••••' : 'Min 6 characters'}
                className="input"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 rounded-md border border-line bg-surface-2 px-3 py-2 text-xs">
            <input
              type="checkbox"
              checked={active}
              disabled={editingUser?.id === currentUser?.id}
              onChange={(e) => setActive(e.target.checked)}
              className="h-4 w-4 accent-accent"
            />
            <span className="font-medium text-fg">Active account (can sign in to POS)</span>
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className="btn" onClick={() => setUserModalOpen(false)}>
              Cancel
            </button>
            <button type="submit" disabled={savingUser} className="btn-primary">
              {savingUser ? 'Saving…' : editingUser ? 'Save Changes' : 'Create User'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Create / Edit Role Modal */}
      <Modal
        open={roleModalOpen}
        onClose={() => setRoleModalOpen(false)}
        title={editingRole ? `Edit Role · ${editingRole.name}` : 'Create Custom Role'}
        subtitle="Choose which modules and actions users with this role can access."
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSaveRole} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label">Role Name *</label>
              <input
                type="text"
                required
                value={roleName}
                onChange={(e) => setRoleName(e.target.value)}
                placeholder="e.g. Inventory Clerk"
                className="input"
              />
            </div>
            <div>
              <label className="label">Role Code *</label>
              <input
                type="text"
                required
                disabled={Boolean(editingRole)}
                value={roleCode}
                onChange={(e) => setRoleCode(e.target.value.toUpperCase())}
                placeholder="e.g. INVENTORY_CLERK"
                className="input font-mono disabled:opacity-60"
              />
            </div>
          </div>

          <div>
            <label className="label">Description</label>
            <input
              type="text"
              value={roleDesc}
              onChange={(e) => setRoleDesc(e.target.value)}
              placeholder="Short summary of what this role is responsible for"
              className="input"
            />
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="label mb-0">
                Permissions ({rolePerms.length} / {ALL_PERMISSION_KEYS.length} selected)
              </span>
              {isEditingAdminRole ? (
                <span className="inline-flex items-center gap-1 text-[11px] text-ok">
                  <Lock className="h-3 w-3" />
                  Administrator always keeps all permissions
                </span>
              ) : null}
            </div>

            <div className="space-y-3">
              {PERMISSION_GROUPS.map((group) => {
                const items = PERMISSIONS.filter((p) => p.group === group);
                const allInGroup = items.every((p) => rolePerms.includes(p.key));
                return (
                  <div key={group} className="rounded-md border border-line bg-surface-2/60 p-3">
                    <div className="mb-2 flex items-center justify-between border-b border-line pb-1.5">
                      <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-accent">
                        {group}
                      </span>
                      {!isEditingAdminRole ? (
                        <button
                          type="button"
                          onClick={() => toggleGroupPerms(group)}
                          className="text-[11px] font-medium text-accent hover:underline"
                        >
                          {allInGroup ? 'Clear group' : 'Select all'}
                        </button>
                      ) : null}
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {items.map((perm) => {
                        const checked = isEditingAdminRole || rolePerms.includes(perm.key);
                        return (
                          <label
                            key={perm.key}
                            className={`flex items-start gap-2 rounded border px-2.5 py-2 text-xs transition-colors ${
                              checked
                                ? 'border-accent/40 bg-accent-wash/40'
                                : 'border-line bg-surface'
                            } ${isEditingAdminRole ? 'opacity-80' : 'cursor-pointer'}`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={isEditingAdminRole}
                              onChange={() => togglePerm(perm.key)}
                              className="mt-0.5 h-3.5 w-3.5 accent-accent"
                            />
                            <div>
                              <div className="font-medium text-fg">{perm.label}</div>
                              <div className="text-[10px] text-fg-3">{perm.description}</div>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className="btn" onClick={() => setRoleModalOpen(false)}>
              Cancel
            </button>
            <button type="submit" disabled={savingRole} className="btn-primary">
              {savingRole ? 'Saving…' : editingRole ? 'Save Role' : 'Create Role'}
            </button>
          </div>
        </form>
      </Modal>

      <ToastBanner toast={toast} onClose={clear} />
    </div>
  );
}
