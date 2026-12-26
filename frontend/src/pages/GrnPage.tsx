import React, { useEffect, useState } from 'react';
import { CheckCircle2, Download, Plus, Search } from 'lucide-react';
import { api, getDownloadUrl } from '../lib/api';
import { formatDateIN, formatINR, todayISO } from '../lib/format';
import { useDebounce } from '../hooks/useDebounce';
import { useAuth } from '../context/AuthContext';
import { DataTable } from '../components/ui/DataTable';
import { Modal } from '../components/ui/Modal';
import { StatusBadge } from '../components/ui/StatusBadge';

export function GrnPage() {
  const { hasPermission } = useAuth();
  const [rows, setRows] = useState<any[]>([]);
  const [vendors, setVendors] = useState<any[]>([]);
  const [transporters, setTransporters] = useState<any[]>([]);
  const [clients, setClients] = useState<any[]>([]);
  const [materials, setMaterials] = useState<any[]>([]);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 350);
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState({ total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);

  const [form, setForm] = useState({
    grnType: 'MATERIAL',
    procurementMode: 'DIRECT_CRUSHER',
    vendorId: '',
    transporterId: '',
    clientId: '',
    grnDate: todayISO(),
    challanNo: '',
    challanQty: 20,
    weighbridgeGross: 30,
    weighbridgeTare: 10.2,
    materialId: '',
    unitId: '',
    rate: 680,
    gstPercent: 5,
    freightAmount: 3500,
    deductionAmount: 0,
    deductionReason: '',
    clientBillAmount: 20000,
  });

  const load = () => {
    setLoading(true);
    api
      .get('/grns', { params: { page, limit: 15, search: debouncedSearch, verificationStatus: statusFilter, grnType: typeFilter } })
      .then((res) => {
        setRows(res.data.data || []);
        setMeta(res.data.meta || { total: 0, totalPages: 1 });
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, [page, debouncedSearch, statusFilter, typeFilter]);

  useEffect(() => {
    api.get('/masters/vendors', { params: { limit: 100 } }).then((r) => setVendors(r.data.data || []));
    api.get('/masters/transporters', { params: { limit: 100 } }).then((r) => setTransporters(r.data.data || []));
    api.get('/masters/clients', { params: { limit: 100 } }).then((r) => setClients(r.data.data || []));
    api.get('/masters/materials', { params: { limit: 100 } }).then((r) => setMaterials(r.data.data || []));
  }, []);

  const wbNet = Math.max(0, Number((form.weighbridgeGross - form.weighbridgeTare).toFixed(3)));

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/grns', {
        grnType: form.grnType,
        procurementMode: form.procurementMode,
        vendorId: form.vendorId || null,
        transporterId: form.transporterId || null,
        clientId: form.clientId || null,
        grnDate: form.grnDate,
        challanNo: form.challanNo,
        challanQty: Number(form.challanQty),
        weighbridgeGross: Number(form.weighbridgeGross),
        weighbridgeTare: Number(form.weighbridgeTare),
        freightAmount: Number(form.freightAmount),
        deductionAmount: Number(form.deductionAmount),
        deductionReason: form.deductionReason,
        clientBillAmount: Number(form.clientBillAmount),
        items: form.grnType === 'MATERIAL' && form.materialId
          ? [{
              materialId: form.materialId,
              unitId: form.unitId,
              orderedQty: Number(form.challanQty),
              challanQty: Number(form.challanQty),
              receivedQty: wbNet,
              rate: Number(form.rate),
              gstPercent: Number(form.gstPercent),
            }]
          : [],
      });
      setModalOpen(false);
      load();
    } catch (err: any) {
      alert(err.response?.data?.error || 'Failed to create GRN');
    }
  };

  const handleVerify = async (id: string) => {
    if (!confirm('Verify this GRN? This will atomically post to Stock Ledger, Party Payables/Receivables, and Reconciliations.')) return;
    try {
      await api.post(`/grns/${id}/verify`, {});
      load();
    } catch (err: any) {
      alert(err.response?.data?.error || 'Verification failed');
    }
  };

  const columns = [
    {
      key: 'doc',
      header: 'GRN No',
      render: (r: any) => (
        <div>
          <div className="font-mono text-xs font-bold text-slate-900">{r.docNumber}</div>
          <div className="text-[11px] text-slate-500">{formatDateIN(r.grnDate)} • {r.grnType}</div>
        </div>
      ),
    },
    {
      key: 'parties',
      header: 'Parties & Mode',
      render: (r: any) => (
        <div className="text-xs">
          <div className="font-semibold text-slate-800">{r.procurementMode === 'DIRECT_CRUSHER' ? 'Direct Crusher' : 'Transporter-Sourced'}</div>
          <div className="text-slate-500">
            {r.vendor?.name || r.transporter?.name || '-'} {r.client ? `→ ${r.client.name}` : ''}
          </div>
        </div>
      ),
    },
    {
      key: 'wb',
      header: 'Weighbridge (MT)',
      align: 'right' as const,
      render: (r: any) => (
        <div className="text-xs">
          <div className="font-bold">{Number(r.weighbridgeNet).toFixed(2)} Net</div>
          {Number(r.shortageQty) > 0 && <div className="text-rose-600">-{Number(r.shortageQty).toFixed(2)} Short</div>}
          {Number(r.excessQty) > 0 && <div className="text-emerald-600">+{Number(r.excessQty).toFixed(2)} Excess</div>}
        </div>
      ),
    },
    {
      key: 'pay',
      header: 'Net Payable',
      align: 'right' as const,
      render: (r: any) => <span className="font-bold text-xs">{formatINR(r.netPayableAmount)}</span>,
    },
    {
      key: 'status',
      header: 'Verification',
      render: (r: any) => <StatusBadge status={r.verificationStatus} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right' as const,
      render: (r: any) => (
        <div className="flex items-center justify-end gap-1.5">
          {r.verificationStatus === 'UNVERIFIED' && hasPermission('grn:verify') && (
            <button
              type="button"
              onClick={() => handleVerify(r.id)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
            >
              <CheckCircle2 className="w-3.5 h-3.5" /> Verify
            </button>
          )}
          <a href={getDownloadUrl(`/grns/${r.id}/pdf`)} target="_blank" rel="noreferrer" className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100">
            <Download className="w-4 h-4" />
          </a>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">GRN &amp; Weighbridge</h1>
          <p className="text-xs text-slate-500">Verified &amp; unverified material/service GRNs, shortages, deductions &amp; atomic ledger posting</p>
        </div>
        {hasPermission('grn:create') && (
          <button type="button" onClick={() => setModalOpen(true)} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold">
            <Plus className="w-4 h-4" /> Create GRN
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <select value={typeFilter} onChange={(e) => { setTypeFilter(e.target.value); setPage(1); }} className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium">
            <option value="ALL">All Types</option>
            <option value="MATERIAL">Material GRN</option>
            <option value="SERVICE">Service GRN</option>
          </select>
          <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }} className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium">
            <option value="ALL">All Verification</option>
            <option value="UNVERIFIED">Unverified</option>
            <option value="VERIFIED">Verified</option>
            <option value="DISPUTED">Disputed</option>
          </select>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search GRN, challan, party..." className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 bg-white text-xs outline-none" />
        </div>
      </div>

      <DataTable columns={columns} data={rows} loading={loading} page={page} totalPages={meta.totalPages} total={meta.total} onPageChange={setPage} />

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Create Unverified GRN">
        <form onSubmit={handleCreate} className="space-y-3 text-xs">
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="font-semibold text-slate-600">GRN Type</label>
              <select value={form.grnType} onChange={(e) => setForm({ ...form, grnType: e.target.value })} className="mt-1 w-full border rounded-lg px-3 py-2">
                <option value="MATERIAL">Material GRN</option>
                <option value="SERVICE">Service GRN</option>
              </select>
            </div>
            <div>
              <label className="font-semibold text-slate-600">Procurement Mode</label>
              <select value={form.procurementMode} onChange={(e) => setForm({ ...form, procurementMode: e.target.value })} className="mt-1 w-full border rounded-lg px-3 py-2">
                <option value="DIRECT_CRUSHER">Direct Crusher</option>
                <option value="TRANSPORTER_SOURCED">Transporter-Sourced</option>
              </select>
            </div>
            <div>
              <label className="font-semibold text-slate-600">GRN Date</label>
              <input type="date" required value={form.grnDate} onChange={(e) => setForm({ ...form, grnDate: e.target.value })} className="mt-1 w-full border rounded-lg px-3 py-2" />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="font-semibold text-slate-600">Crusher / Vendor</label>
              <select value={form.vendorId} onChange={(e) => setForm({ ...form, vendorId: e.target.value })} className="mt-1 w-full border rounded-lg px-3 py-2">
                <option value="">None</option>
                {vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
              </select>
            </div>
            <div>
              <label className="font-semibold text-slate-600">Transporter</label>
              <select value={form.transporterId} onChange={(e) => setForm({ ...form, transporterId: e.target.value })} className="mt-1 w-full border rounded-lg px-3 py-2">
                <option value="">None</option>
                {transporters.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </div>
            <div>
              <label className="font-semibold text-slate-600">Client (Direct Site)</label>
              <select value={form.clientId} onChange={(e) => setForm({ ...form, clientId: e.target.value })} className="mt-1 w-full border rounded-lg px-3 py-2">
                <option value="">Yard Stock</option>
                {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-4 gap-3 bg-slate-50 p-3 rounded-lg border border-slate-200">
            <div>
              <label className="font-semibold text-slate-600">Challan Qty</label>
              <input type="number" step="0.001" value={form.challanQty} onChange={(e) => setForm({ ...form, challanQty: Number(e.target.value) })} className="mt-1 w-full border rounded px-2 py-1.5 bg-white" />
            </div>
            <div>
              <label className="font-semibold text-slate-600">WB Gross</label>
              <input type="number" step="0.001" value={form.weighbridgeGross} onChange={(e) => setForm({ ...form, weighbridgeGross: Number(e.target.value) })} className="mt-1 w-full border rounded px-2 py-1.5 bg-white" />
            </div>
            <div>
              <label className="font-semibold text-slate-600">WB Tare</label>
              <input type="number" step="0.001" value={form.weighbridgeTare} onChange={(e) => setForm({ ...form, weighbridgeTare: Number(e.target.value) })} className="mt-1 w-full border rounded px-2 py-1.5 bg-white" />
            </div>
            <div>
              <label className="font-semibold text-slate-600">WB Net (Auto)</label>
              <div className="mt-1 px-2 py-1.5 bg-amber-50 border border-amber-200 rounded font-bold text-amber-900">{wbNet}</div>
            </div>
          </div>

          {form.grnType === 'MATERIAL' && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-semibold text-slate-600">Material *</label>
                <select required value={form.materialId} onChange={(e) => {
                  const m = materials.find((x) => x.id === e.target.value);
                  setForm({ ...form, materialId: e.target.value, unitId: m?.unitId || '', rate: Number(m?.defaultPurchaseRate || 0), gstPercent: Number(m?.gstPercent || 5) });
                }} className="mt-1 w-full border rounded-lg px-3 py-2">
                  <option value="">Select Material</option>
                  {materials.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                </select>
              </div>
              <div>
                <label className="font-semibold text-slate-600">Material Rate (INR)</label>
                <input type="number" step="0.01" value={form.rate} onChange={(e) => setForm({ ...form, rate: Number(e.target.value) })} className="mt-1 w-full border rounded-lg px-3 py-2" />
              </div>
            </div>
          )}

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="font-semibold text-slate-600">Freight (INR)</label>
              <input type="number" step="0.01" value={form.freightAmount} onChange={(e) => setForm({ ...form, freightAmount: Number(e.target.value) })} className="mt-1 w-full border rounded-lg px-3 py-2" />
            </div>
            <div>
              <label className="font-semibold text-slate-600">Deduction (INR)</label>
              <input type="number" step="0.01" value={form.deductionAmount} onChange={(e) => setForm({ ...form, deductionAmount: Number(e.target.value) })} className="mt-1 w-full border rounded-lg px-3 py-2" />
            </div>
            <div>
              <label className="font-semibold text-slate-600">Client Bill Amt (INR)</label>
              <input type="number" step="0.01" value={form.clientBillAmount} onChange={(e) => setForm({ ...form, clientBillAmount: Number(e.target.value) })} className="mt-1 w-full border rounded-lg px-3 py-2" />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-lg border font-semibold">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-amber-600 text-white font-semibold">Save Unverified GRN</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
