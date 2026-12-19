import React, { useEffect, useState } from 'react';
import { Check, Plus, Save, Shield, UserPlus } from 'lucide-react';
import { api } from '../lib/api';
import { formatDateIN } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { DataTable } from '../components/ui/DataTable';
import { Modal } from '../components/ui/Modal';
import { StatusBadge } from '../components/ui/StatusBadge';

export function AdminPage() {
  const { user, companies: authCompanies } = useAuth();
  const { showToast } = useToast();
  const [tab, setTab] = useState<'permissions' | 'users' | 'companies' | 'audit'>('permissions');

  const [roles, setRoles] = useState<any[]>([]);
  const [permissions, setPermissions] = useState<any[]>([]);
  const [selectedRoleId, setSelectedRoleId] = useState<string>('');
  const [checkedPermIds, setCheckedPermIds] = useState<Set<string>>(new Set());
  const [savingPerms, setSavingPerms] = useState(false);

  const [users, setUsers] = useState<any[]>([]);
  const [companies, setCompanies] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const [userModal, setUserModal] = useState(false);
  const [assignModal, setAssignModal] = useState<any>(null);
  const [roleModal, setRoleModal] = useState(false);
  const [compModal, setCompModal] = useState(false);

  const [userForm, setUserForm] = useState({
    name: '',
    email: '',
    phone: '',
    password: 'User@123',
    isSuperAdmin: false,
    companyId: '',
    branchId: '',
    roleId: '',
  });
  const [assignForm, setAssignForm] = useState({ companyId: '', branchId: '', roleId: '' });
  const [roleForm, setRoleForm] = useState({ code: '', name: '' });
  const [compForm, setCompForm] = useState({ code: '', name: '', gstin: '', city: '', state: '', branchCode: 'HO', branchName: 'Head Office' });

  const loadAll = () => {
    setLoading(true);
    const reqs = [
      api.get('/admin/roles').then((r) => {
        const list = r.data.data || [];
        setRoles(list);
        if (list.length > 0 && !selectedRoleId) {
          setSelectedRoleId(list[0].id);
          setCheckedPermIds(new Set((list[0].permissions || []).map((p: any) => p.permissionId || p.permission?.id)));
        }
      }),
      api.get('/admin/permissions').then((r) => setPermissions(r.data.data || [])),
      api.get('/admin/users').then((r) => setUsers(r.data.data || [])),
      api.get('/admin/audit-logs', { params: { limit: 30 } }).then((r) => setAuditLogs(r.data.data || [])),
    ];
    if (user?.isSuperAdmin) {
      reqs.push(api.get('/admin/companies').then((r) => setCompanies(r.data.data || [])));
    }
    Promise.all(reqs).finally(() => setLoading(false));
  };

  useEffect(() => {
    loadAll();
  }, [user?.isSuperAdmin]);

  const handleSelectRole = (role: any) => {
    setSelectedRoleId(role.id);
    setCheckedPermIds(new Set((role.permissions || []).map((p: any) => p.permissionId || p.permission?.id)));
  };

  const togglePerm = (pid: string) => {
    setCheckedPermIds((prev) => {
      const next = new Set(prev);
      if (next.has(pid)) next.delete(pid);
      else next.add(pid);
      return next;
    });
  };

  const saveRolePermissions = async () => {
    if (!selectedRoleId) return;
    setSavingPerms(true);
    try {
      await api.patch(`/admin/roles/${selectedRoleId}/permissions`, {
        permissionIds: Array.from(checkedPermIds),
      });
      showToast('Role module permissions updated & logged');
      loadAll();
    } catch (err: any) {
      showToast(err.response?.data?.error || 'Failed to update permissions', 'error');
    } finally {
      setSavingPerms(false);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/admin/users', userForm);
      setUserModal(false);
      showToast('User created & assigned to company/role');
      loadAll();
    } catch (err: any) {
      showToast(err.response?.data?.error || 'Failed to create user', 'error');
    }
  };

  const handleAssignRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignModal) return;
    try {
      await api.post(`/admin/users/${assignModal.id}/assign-role`, assignForm);
      setAssignModal(null);
      showToast('Company & module role assigned to user');
      loadAll();
    } catch (err: any) {
      showToast(err.response?.data?.error || 'Failed to assign role', 'error');
    }
  };

  const toggleUserActive = async (u: any) => {
    await api.patch(`/admin/users/${u.id}`, { isActive: !u.isActive });
    showToast(`User ${!u.isActive ? 'activated' : 'deactivated'}`);
    loadAll();
  };

  const handleCreateRole = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await api.post('/admin/roles', { ...roleForm, permissionIds: [] });
      setRoleModal(false);
      setRoleForm({ code: '', name: '' });
      showToast('Custom role created — assign modules below');
      loadAll();
      if (res.data.data?.id) {
        setSelectedRoleId(res.data.data.id);
        setCheckedPermIds(new Set());
      }
    } catch (err: any) {
      showToast(err.response?.data?.error || 'Failed to create role', 'error');
    }
  };

  const handleCreateCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/admin/companies', compForm);
      setCompModal(false);
      showToast('Company created successfully');
      loadAll();
    } catch (err: any) {
      showToast(err.response?.data?.error || 'Failed to create company', 'error');
    }
  };

  // Group permissions by module
  const permsByModule = permissions.reduce<Record<string, any[]>>((acc, p) => {
    if (!acc[p.module]) acc[p.module] = [];
    acc[p.module].push(p);
    return acc;
  }, {});

  const allCompanies = companies.length > 0 ? companies : authCompanies;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Administration, Module Access &amp; Audit</h1>
          <p className="text-xs text-slate-500">Configure kaun kis module mein kya kar sakta hai (View, Create, Approve, Verify), assign users &amp; companies</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {tab === 'permissions' && (
            <button type="button" onClick={() => setRoleModal(true)} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold">
              <Plus className="w-4 h-4" /> New Role
            </button>
          )}
          {tab === 'users' && (
            <button
              type="button"
              onClick={() => {
                setUserForm({
                  name: '', email: '', phone: '', password: 'User@123', isSuperAdmin: false,
                  companyId: allCompanies[0]?.id || '', branchId: allCompanies[0]?.branches?.[0]?.id || '', roleId: roles[0]?.id || '',
                });
                setUserModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-sm"
            >
              <UserPlus className="w-4 h-4" /> Add User
            </button>
          )}
          {tab === 'companies' && user?.isSuperAdmin && (
            <button type="button" onClick={() => setCompModal(true)} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-sm">
              <Plus className="w-4 h-4" /> Add Company
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5 bg-white p-1 rounded-xl border border-slate-200 w-fit shadow-sm">
        <button type="button" onClick={() => setTab('permissions')} className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${tab === 'permissions' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-100'}`}>
          Module &amp; Role Permissions
        </button>
        <button type="button" onClick={() => setTab('users')} className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${tab === 'users' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-100'}`}>
          Users &amp; Assignments
        </button>
        {user?.isSuperAdmin && (
          <button type="button" onClick={() => setTab('companies')} className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${tab === 'companies' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-100'}`}>
            Companies
          </button>
        )}
        <button type="button" onClick={() => setTab('audit')} className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${tab === 'audit' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-100'}`}>
          Audit Logs
        </button>
      </div>

      {/* TAB 1: MODULE & ROLE PERMISSION MATRIX */}
      {tab === 'permissions' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-2 h-fit">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-400 px-1 mb-2">Select Role to Configure</div>
            {roles.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => handleSelectRole(r)}
                className={`w-full text-left px-3.5 py-2.5 rounded-xl border transition-all flex items-center justify-between ${
                  selectedRoleId === r.id
                    ? 'bg-blue-50 border-blue-500 text-blue-900 shadow-sm'
                    : 'bg-slate-50/50 border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <div>
                  <div className="text-xs font-bold">{r.name}</div>
                  <div className="text-[11px] font-mono opacity-75">{r.code}</div>
                </div>
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-white border border-slate-200">
                  {(r.permissions || []).length} perms
                </span>
              </button>
            ))}
          </div>

          <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-blue-600" />
                <span className="text-sm font-bold text-slate-900">
                  Module Permissions — {roles.find((r) => r.id === selectedRoleId)?.name || 'Select Role'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCheckedPermIds(new Set(permissions.map((p) => p.id)))}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Select All
                </button>
                <button
                  type="button"
                  onClick={() => setCheckedPermIds(new Set())}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Clear
                </button>
                <button
                  type="button"
                  disabled={savingPerms}
                  onClick={saveRolePermissions}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-sm disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  {savingPerms ? 'Saving...' : 'Save Permissions'}
                </button>
              </div>
            </div>

            <div className="divide-y divide-slate-100">
              {Object.entries(permsByModule).map(([mod, list]) => (
                <div key={mod} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/50">
                  <div className="min-w-[160px]">
                    <div className="text-xs font-bold text-slate-900">{mod}</div>
                    <div className="text-[11px] text-slate-500">{list.length} actions</div>
                  </div>
                  <div className="flex flex-wrap gap-2 flex-1">
                    {list.map((p) => {
                      const active = checkedPermIds.has(p.id);
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => togglePerm(p.id)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-all ${
                            active
                              ? 'bg-blue-600 border-blue-600 text-white shadow-sm'
                              : 'bg-white border-slate-300 text-slate-600 hover:bg-slate-100'
                          }`}
                          title={p.description}
                        >
                          {active && <Check className="w-3 h-3" />}
                          <span className="capitalize">{p.action}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: USERS & ASSIGNMENTS */}
      {tab === 'users' && (
        <DataTable
          loading={loading}
          data={users}
          columns={[
            { key: 'name', header: 'User', render: (r: any) => <div><div className="font-semibold text-slate-900">{r.name}</div><div className="text-xs text-slate-500">{r.email}</div></div> },
            { key: 'sa', header: 'Access Level', render: (r: any) => <StatusBadge status={r.isSuperAdmin ? 'SUPER_ADMIN' : (r.isActive === false ? 'INACTIVE' : 'ACTIVE')} /> },
            {
              key: 'roles',
              header: 'Assigned Companies & Roles',
              render: (r: any) => (
                <div className="flex flex-wrap gap-1">
                  {(r.companyRoles || []).map((cr: any, idx: number) => (
                    <span key={idx} className="inline-flex items-center px-2 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200 text-[11px] font-semibold">
                      {cr.company?.code}: {cr.role?.name}
                    </span>
                  ))}
                </div>
              ),
            },
            {
              key: 'act',
              header: 'Manage',
              align: 'right',
              render: (r: any) => (
                <div className="flex items-center justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setAssignForm({
                        companyId: allCompanies[0]?.id || '',
                        branchId: allCompanies[0]?.branches?.[0]?.id || '',
                        roleId: roles[0]?.id || '',
                      });
                      setAssignModal(r);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 border border-blue-200 text-xs font-semibold hover:bg-blue-100"
                  >
                    Assign Role
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleUserActive(r)}
                    className="px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    {r.isActive === false ? 'Activate' : 'Deactivate'}
                  </button>
                </div>
              ),
            },
          ]}
        />
      )}

      {/* TAB 3: COMPANIES */}
      {tab === 'companies' && (
        <DataTable
          loading={loading}
          data={companies}
          columns={[
            { key: 'code', header: 'Code', render: (r: any) => <span className="font-mono font-bold text-xs">{r.code}</span> },
            { key: 'name', header: 'Company', render: (r: any) => <div><div className="font-semibold">{r.name}</div><div className="text-xs text-slate-500">GSTIN: {r.gstin || '-'}</div></div> },
            { key: 'branches', header: 'Branches', render: (r: any) => (r.branches || []).map((b: any) => b.code).join(', ') },
            { key: 'tz', header: 'Currency / TZ', render: (r: any) => `${r.currency} • ${r.timezone}` },
          ]}
        />
      )}

      {/* TAB 4: AUDIT LOGS */}
      {tab === 'audit' && (
        <DataTable
          loading={loading}
          data={auditLogs}
          columns={[
            { key: 'dt', header: 'Timestamp', render: (r: any) => formatDateIN(r.createdAt) },
            { key: 'user', header: 'User', render: (r: any) => r.user?.name || r.userId },
            { key: 'ent', header: 'Entity', render: (r: any) => `${r.entityType} (${r.entityId.slice(0, 8)}...)` },
            { key: 'act', header: 'Action', render: (r: any) => <StatusBadge status={r.action} /> },
          ]}
        />
      )}

      {/* ADD USER MODAL */}
      <Modal open={userModal} onClose={() => setUserModal(false)} title="Create User & Assign Module Role">
        <form onSubmit={handleCreateUser} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-slate-600">Full Name *</label>
              <input required value={userForm.name} onChange={(e) => setUserForm({ ...userForm, name: e.target.value })} className="mt-1 w-full border rounded-lg px-3 py-2" />
            </div>
            <div>
              <label className="font-semibold text-slate-600">Email *</label>
              <input type="email" required value={userForm.email} onChange={(e) => setUserForm({ ...userForm, email: e.target.value })} className="mt-1 w-full border rounded-lg px-3 py-2" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-slate-600">Password *</label>
              <input required value={userForm.password} onChange={(e) => setUserForm({ ...userForm, password: e.target.value })} className="mt-1 w-full border rounded-lg px-3 py-2" />
            </div>
            <div>
              <label className="font-semibold text-slate-600">Phone</label>
              <input value={userForm.phone} onChange={(e) => setUserForm({ ...userForm, phone: e.target.value })} className="mt-1 w-full border rounded-lg px-3 py-2" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-slate-600">Assign Company *</label>
              <select required value={userForm.companyId} onChange={(e) => setUserForm({ ...userForm, companyId: e.target.value })} className="mt-1 w-full border rounded-lg px-3 py-2">
                {allCompanies.map((c) => <option key={c.id} value={c.id}>{c.code} — {c.name}</option>)}
              </select>
            </div>
            <div>
              <label className="font-semibold text-slate-600">Assign Role *</label>
              <select required value={userForm.roleId} onChange={(e) => setUserForm({ ...userForm, roleId: e.target.value })} className="mt-1 w-full border rounded-lg px-3 py-2">
                {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t">
            <button type="button" onClick={() => setUserModal(false)} className="px-4 py-2 rounded-lg border font-semibold">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 text-white font-semibold">Create User</button>
          </div>
        </form>
      </Modal>

      {/* ASSIGN ROLE TO EXISTING USER MODAL */}
      <Modal open={!!assignModal} onClose={() => setAssignModal(null)} title={`Assign Company & Role — ${assignModal?.name || ''}`}>
        <form onSubmit={handleAssignRole} className="space-y-3 text-xs">
          <div>
            <label className="font-semibold text-slate-600">Company *</label>
            <select required value={assignForm.companyId} onChange={(e) => setAssignForm({ ...assignForm, companyId: e.target.value })} className="mt-1 w-full border rounded-lg px-3 py-2">
              {allCompanies.map((c) => <option key={c.id} value={c.id}>{c.code} — {c.name}</option>)}
            </select>
          </div>
          <div>
            <label className="font-semibold text-slate-600">Role (Module Permissions) *</label>
            <select required value={assignForm.roleId} onChange={(e) => setAssignForm({ ...assignForm, roleId: e.target.value })} className="mt-1 w-full border rounded-lg px-3 py-2">
              {roles.map((r) => <option key={r.id} value={r.id}>{r.name} ({(r.permissions || []).length} permissions)</option>)}
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t">
            <button type="button" onClick={() => setAssignModal(null)} className="px-4 py-2 rounded-lg border font-semibold">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 text-white font-semibold">Save Assignment</button>
          </div>
        </form>
      </Modal>

      {/* CREATE CUSTOM ROLE MODAL */}
      <Modal open={roleModal} onClose={() => setRoleModal(false)} title="Create Custom Role">
        <form onSubmit={handleCreateRole} className="space-y-3 text-xs">
          <div>
            <label className="font-semibold text-slate-600">Role Code *</label>
            <input required value={roleForm.code} onChange={(e) => setRoleForm({ ...roleForm, code: e.target.value })} placeholder="SITE_SUPERVISOR" className="mt-1 w-full border rounded-lg px-3 py-2" />
          </div>
          <div>
            <label className="font-semibold text-slate-600">Role Name *</label>
            <input required value={roleForm.name} onChange={(e) => setRoleForm({ ...roleForm, name: e.target.value })} placeholder="Site Supervisor" className="mt-1 w-full border rounded-lg px-3 py-2" />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t">
            <button type="button" onClick={() => setRoleModal(false)} className="px-4 py-2 rounded-lg border font-semibold">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 text-white font-semibold">Create Role</button>
          </div>
        </form>
      </Modal>

      {/* CREATE COMPANY MODAL */}
      <Modal open={compModal} onClose={() => setCompModal(false)} title="Create New Company">
        <form onSubmit={handleCreateCompany} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-slate-600">Company Code *</label>
              <input required value={compForm.code} onChange={(e) => setCompForm({ ...compForm, code: e.target.value })} placeholder="R11M" className="mt-1 w-full border rounded-lg px-3 py-2" />
            </div>
            <div>
              <label className="font-semibold text-slate-600">GSTIN</label>
              <input value={compForm.gstin} onChange={(e) => setCompForm({ ...compForm, gstin: e.target.value })} className="mt-1 w-full border rounded-lg px-3 py-2" />
            </div>
          </div>
          <div>
            <label className="font-semibold text-slate-600">Company Name *</label>
            <input required value={compForm.name} onChange={(e) => setCompForm({ ...compForm, name: e.target.value })} className="mt-1 w-full border rounded-lg px-3 py-2" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-slate-600">Branch Code *</label>
              <input required value={compForm.branchCode} onChange={(e) => setCompForm({ ...compForm, branchCode: e.target.value })} className="mt-1 w-full border rounded-lg px-3 py-2" />
            </div>
            <div>
              <label className="font-semibold text-slate-600">Branch Name *</label>
              <input required value={compForm.branchName} onChange={(e) => setCompForm({ ...compForm, branchName: e.target.value })} className="mt-1 w-full border rounded-lg px-3 py-2" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t">
            <button type="button" onClick={() => setCompModal(false)} className="px-4 py-2 rounded-lg border font-semibold">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 text-white font-semibold">Create Company</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
