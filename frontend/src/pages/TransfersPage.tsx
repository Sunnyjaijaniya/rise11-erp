import React, { useEffect, useState } from 'react';
import { CheckCircle, Plus } from 'lucide-react';
import { api } from '../lib/api';
import { formatDateIN, formatINR, todayISO } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import { DataTable } from '../components/ui/DataTable';
import { Modal } from '../components/ui/Modal';
import { StatusBadge } from '../components/ui/StatusBadge';

export function TransfersPage() {
  const { companies, activeCompany, hasPermission } = useAuth();
  const [rows, setRows] = useState<any[]>([]);
  const [materials, setMaterials] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);

  const [form, setForm] = useState({
    toCompanyId: '',
    toBranchId: '',
    transferType: 'STOCK',
    materialId: '',
    qty: 10,
    amount: 0,
    transferDate: todayISO(),
    remarks: '',
  });

  const load = () => {
    setLoading(true);
    api.get('/transfers').then((r) => setRows(r.data.data || [])).finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
    api.get('/masters/materials', { params: { limit: 100 } }).then((r) => setMaterials(r.data.data || []));
  }, []);

  const targetCompanies = companies.filter((c) => c.id !== activeCompany?.id);
  const selectedTarget = targetCompanies.find((c) => c.id === form.toCompanyId);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/transfers', {
        ...form,
        qty: form.transferType === 'STOCK' ? Number(form.qty) : null,
        materialId: form.transferType === 'STOCK' ? form.materialId : null,
        amount: Number(form.amount),
      });
      setModalOpen(false);
      load();
    } catch (err: any) {
      alert(err.response?.data?.error || 'Failed to initiate transfer');
    }
  };

  const handleApprove = async (id: string) => {
    try {
      await api.post(`/transfers/${id}/approve`);
      load();
    } catch (err: any) {
      alert(err.response?.data?.error || 'Failed to approve transfer');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Inter-Company Transfers</h1>
          <p className="text-xs text-slate-500">Stock &amp; fund transfers across RAISE 11 group companies with dual-company ledger posting</p>
        </div>
        {hasPermission('transfers:write') && (
          <button type="button" onClick={() => setModalOpen(true)} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-600 text-white text-xs font-semibold">
            <Plus className="w-4 h-4" /> Initiate Transfer
          </button>
        )}
      </div>

      <DataTable
        loading={loading}
        data={rows}
        columns={[
          { key: 'doc', header: 'Transfer No', render: (r: any) => <div><div className="font-mono text-xs font-bold">{r.docNumber}</div><div className="text-[11px] text-slate-500">{formatDateIN(r.transferDate)}</div></div> },
          { key: 'type', header: 'Type', render: (r: any) => r.transferType },
          { key: 'route', header: 'From → To', render: (r: any) => <div className="text-xs">{r.fromCompany?.code} ({r.fromBranch?.code}) → {r.toCompany?.code} ({r.toBranch?.code})</div> },
          { key: 'item', header: 'Material / Qty', render: (r: any) => r.material ? `${r.material.name} (${Number(r.qty)})` : 'Funds Transfer' },
          { key: 'amt', header: 'Amount', align: 'right', render: (r: any) => <span className="font-bold">{formatINR(r.amount)}</span> },
          { key: 'st', header: 'Status', render: (r: any) => <StatusBadge status={r.status} /> },
          {
            key: 'act',
            header: 'Action',
            align: 'right',
            render: (r: any) => r.status === 'PENDING_APPROVAL' && hasPermission('transfers:approve') ? (
              <button type="button" onClick={() => handleApprove(r.id)} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-xs font-semibold">
                <CheckCircle className="w-3.5 h-3.5" /> Approve
              </button>
            ) : null,
          },
        ]}
      />

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Initiate Inter-Company Transfer">
        <form onSubmit={handleCreate} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-slate-600">Destination Company *</label>
              <select required value={form.toCompanyId} onChange={(e) => {
                const c = targetCompanies.find((x) => x.id === e.target.value);
                setForm({ ...form, toCompanyId: e.target.value, toBranchId: c?.branches[0]?.id || '' });
              }} className="mt-1 w-full border rounded-lg px-3 py-2">
                <option value="">Select Company</option>
                {targetCompanies.map((c) => <option key={c.id} value={c.id}>{c.code} — {c.name}</option>)}
              </select>
            </div>
            <div>
              <label className="font-semibold text-slate-600">Destination Branch *</label>
              <select required value={form.toBranchId} onChange={(e) => setForm({ ...form, toBranchId: e.target.value })} className="mt-1 w-full border rounded-lg px-3 py-2">
                <option value="">Select Branch</option>
                {(selectedTarget?.branches || []).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-slate-600">Transfer Type</label>
              <select value={form.transferType} onChange={(e) => setForm({ ...form, transferType: e.target.value })} className="mt-1 w-full border rounded-lg px-3 py-2">
                <option value="STOCK">Stock Transfer</option>
                <option value="FUNDS">Funds Transfer</option>
              </select>
            </div>
            <div>
              <label className="font-semibold text-slate-600">Transfer Date *</label>
              <input type="date" required value={form.transferDate} onChange={(e) => setForm({ ...form, transferDate: e.target.value })} className="mt-1 w-full border rounded-lg px-3 py-2" />
            </div>
          </div>
          {form.transferType === 'STOCK' && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-semibold text-slate-600">Material *</label>
                <select required value={form.materialId} onChange={(e) => setForm({ ...form, materialId: e.target.value })} className="mt-1 w-full border rounded-lg px-3 py-2">
                  <option value="">Select Material</option>
                  {materials.map((m) => <option key={m.id} value={m.id}>{m.name} (Avail: {Number(m.currentStock)})</option>)}
                </select>
              </div>
              <div>
                <label className="font-semibold text-slate-600">Qty *</label>
                <input type="number" step="0.01" required value={form.qty} onChange={(e) => setForm({ ...form, qty: Number(e.target.value) })} className="mt-1 w-full border rounded-lg px-3 py-2" />
              </div>
            </div>
          )}
          <div>
            <label className="font-semibold text-slate-600">Value / Amount (INR) *</label>
            <input type="number" step="0.01" required value={form.amount} onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })} className="mt-1 w-full border rounded-lg px-3 py-2" />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-lg border font-semibold">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-amber-600 text-white font-semibold">Submit Transfer</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
