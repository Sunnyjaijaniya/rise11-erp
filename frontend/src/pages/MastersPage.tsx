import React, { useEffect, useState } from 'react';
import { Pencil, Plus, Search } from 'lucide-react';
import { api } from '../lib/api';
import { formatINR } from '../lib/format';
import { useToast } from '../context/ToastContext';
import { DataTable } from '../components/ui/DataTable';
import { Modal } from '../components/ui/Modal';
import { StatusBadge } from '../components/ui/StatusBadge';

type MasterTab = 'materials' | 'units' | 'vendors' | 'clients' | 'transporters' | 'vehicles';

export function MastersPage() {
  const { showToast } = useToast();
  const [tab, setTab] = useState<MasterTab>('materials');
  const [rows, setRows] = useState<any[]>([]);
  const [units, setUnits] = useState<any[]>([]);
  const [transporters, setTransporters] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState({ total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<Record<string, any>>({});

  const loadData = () => {
    setLoading(true);
    setError(null);
    api
      .get(`/masters/${tab}`, { params: { page, limit: 15, search } })
      .then((res) => {
        setRows(res.data.data || []);
        setMeta(res.data.meta || { total: 0, totalPages: 1 });
      })
      .catch((err) => setError(err.response?.data?.error || 'Failed to load data'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadData();
  }, [tab, page, search]);

  useEffect(() => {
    api.get('/masters/units').then((r) => setUnits(r.data.data || [])).catch(() => {});
    api.get('/masters/transporters', { params: { limit: 100 } }).then((r) => setTransporters(r.data.data || [])).catch(() => {});
  }, []);

  const openCreate = () => {
    setEditingId(null);
    setForm({ isActive: true, gstPercent: 5, creditDays: 30, tdsPercent: 1, vendorType: 'CRUSHER' });
    setModalOpen(true);
  };

  const openEdit = (row: any) => {
    setEditingId(row.id);
    setForm({
      ...row,
      unitId: row.unitId || row.unit?.id || '',
      transporterId: row.transporterId || row.transporter?.id || '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload = { ...form };
      delete payload.id;
      delete payload.unit;
      delete payload.transporter;
      delete payload.vehicles;
      delete payload.createdAt;
      delete payload.updatedAt;

      if (editingId) {
        await api.patch(`/masters/${tab}/${editingId}`, payload);
        showToast(`${tab.slice(0, -1)} updated successfully`);
      } else {
        await api.post(`/masters/${tab}`, payload);
        showToast(`${tab.slice(0, -1)} created successfully`);
      }
      setModalOpen(false);
      setForm({});
      setEditingId(null);
      loadData();
    } catch (err: any) {
      showToast(err.response?.data?.error || 'Failed to save record', 'error');
    }
  };

  const editActionCol = {
    key: 'actions',
    header: 'Edit',
    align: 'right' as const,
    render: (r: any) => (
      <button
        type="button"
        onClick={() => openEdit(r)}
        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 text-xs font-semibold"
      >
        <Pencil className="w-3.5 h-3.5 text-amber-600" />
        Edit
      </button>
    ),
  };

  const columnsByTab: Record<MasterTab, any[]> = {
    materials: [
      { key: 'code', header: 'Code', render: (r: any) => <span className="font-mono text-xs font-bold">{r.code}</span> },
      { key: 'name', header: 'Material & HSN', render: (r: any) => <div><div className="font-semibold text-slate-900">{r.name}</div><div className="text-xs text-slate-500">{r.category} • HSN {r.hsnCode || '-'}</div></div> },
      { key: 'stock', header: 'Current Stock', align: 'right', render: (r: any) => <span className={`font-bold ${Number(r.currentStock) <= Number(r.minStock) ? 'text-rose-600' : 'text-slate-900'}`}>{Number(r.currentStock)} {r.unit?.code}</span> },
      { key: 'prate', header: 'Purchase Rate', align: 'right', render: (r: any) => formatINR(r.defaultPurchaseRate) },
      { key: 'srate', header: 'Sale Rate', align: 'right', render: (r: any) => formatINR(r.defaultSaleRate) },
      { key: 'gst', header: 'GST / Tol %', align: 'right', render: (r: any) => `${Number(r.gstPercent)}% / ±${Number(r.tolerancePercent ?? 2)}%` },
      { key: 'status', header: 'Status', render: (r: any) => <StatusBadge status={r.isActive === false ? 'INACTIVE' : 'ACTIVE'} /> },
      editActionCol,
    ],
    units: [
      { key: 'code', header: 'Unit Code', render: (r: any) => <span className="font-mono text-xs font-bold">{r.code}</span> },
      { key: 'name', header: 'Unit Name', render: (r: any) => <span className="font-semibold">{r.name}</span> },
      { key: 'conv', header: 'Conversion Factor', align: 'right', render: (r: any) => Number(r.conversionToBase || 1) },
      { key: 'status', header: 'Status', render: (r: any) => <StatusBadge status={r.isActive === false ? 'INACTIVE' : 'ACTIVE'} /> },
    ],
    vendors: [
      { key: 'code', header: 'Code', render: (r: any) => <span className="font-mono text-xs font-bold">{r.code}</span> },
      { key: 'name', header: 'Vendor / Crusher', render: (r: any) => <div><div className="font-semibold text-slate-900">{r.name}</div><div className="text-xs text-slate-500">{r.vendorType} • {r.gstin || 'No GSTIN'}</div></div> },
      { key: 'contact', header: 'Contact & City', render: (r: any) => <div className="text-xs"><div>{r.phone || '-'}</div><div className="text-slate-500">{r.city || r.address || '-'}</div></div> },
      { key: 'credit', header: 'Credit Terms', align: 'right', render: (r: any) => `${r.creditDays || 30}d` },
      { key: 'status', header: 'Status', render: (r: any) => <StatusBadge status={r.isActive === false ? 'INACTIVE' : 'ACTIVE'} /> },
      editActionCol,
    ],
    clients: [
      { key: 'code', header: 'Code', render: (r: any) => <span className="font-mono text-xs font-bold">{r.code}</span> },
      { key: 'name', header: 'Client / Buyer', render: (r: any) => <div><div className="font-semibold text-slate-900">{r.name}</div><div className="text-xs text-slate-500">{r.shippingAddress || r.billingAddress || '-'}</div></div> },
      { key: 'phone', header: 'Contact & GSTIN', render: (r: any) => <div className="text-xs"><div>{r.phone || '-'}</div><div className="text-slate-500">{r.gstin || '-'}</div></div> },
      { key: 'limit', header: 'Credit Limit', align: 'right', render: (r: any) => formatINR(r.creditLimit) },
      { key: 'status', header: 'Status', render: (r: any) => <StatusBadge status={r.isActive === false ? 'INACTIVE' : 'ACTIVE'} /> },
      editActionCol,
    ],
    transporters: [
      { key: 'code', header: 'Code', render: (r: any) => <span className="font-mono text-xs font-bold">{r.code}</span> },
      { key: 'name', header: 'Transporter', render: (r: any) => <div><div className="font-semibold text-slate-900">{r.name}</div><div className="text-xs text-slate-500">{r.gstin || 'No GSTIN'}</div></div> },
      { key: 'phone', header: 'Phone', render: (r: any) => r.phone || '-' },
      { key: 'tds', header: 'TDS %', align: 'right', render: (r: any) => `${Number(r.tdsPercent)}%` },
      { key: 'status', header: 'Status', render: (r: any) => <StatusBadge status={r.isActive === false ? 'INACTIVE' : 'ACTIVE'} /> },
      editActionCol,
    ],
    vehicles: [
      { key: 'reg', header: 'Reg. No', render: (r: any) => <span className="font-mono text-xs font-bold">{r.registrationNo}</span> },
      { key: 'type', header: 'Type', render: (r: any) => r.vehicleType },
      { key: 'cap', header: 'Capacity (MT)', align: 'right', render: (r: any) => `${Number(r.capacityMt)} MT` },
      { key: 'trn', header: 'Transporter', render: (r: any) => r.transporter?.name || (r.isCompanyOwned ? 'Company Owned' : '-') },
      { key: 'drv', header: 'Driver', render: (r: any) => `${r.driverName || '-'} ${r.driverPhone ? `(${r.driverPhone})` : ''}` },
      { key: 'status', header: 'Status', render: (r: any) => <StatusBadge status={r.isActive === false ? 'INACTIVE' : 'ACTIVE'} /> },
      editActionCol,
    ],
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Master Data Management</h1>
          <p className="text-xs text-slate-500">Create, edit &amp; manage Materials, Units, Crushers/Vendors, Clients, Transporters &amp; Vehicles</p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold shadow-sm"
        >
          <Plus className="w-4 h-4" />
          Add {tab.slice(0, -1)}
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5 bg-white p-1 rounded-xl border border-slate-200 shadow-sm">
          {(['materials', 'units', 'vendors', 'clients', 'transporters', 'vehicles'] as MasterTab[]).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => { setTab(t); setPage(1); }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition-colors ${
                tab === t ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            placeholder={`Search ${tab}...`}
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 bg-white text-xs focus:ring-2 focus:ring-amber-500 outline-none shadow-sm"
          />
        </div>
      </div>

      <DataTable
        columns={columnsByTab[tab]}
        data={rows}
        loading={loading}
        error={error}
        page={page}
        totalPages={meta.totalPages}
        total={meta.total}
        onPageChange={setPage}
      />

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={`${editingId ? 'Edit' : 'Create'} ${tab.slice(0, -1)}`}
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSave} className="space-y-3 text-xs">
          {tab === 'materials' && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="font-semibold text-slate-600">Code *</label>
                  <input required disabled={!!editingId} value={form.code || ''} className="mt-1 w-full border rounded-lg px-3 py-2 disabled:bg-slate-100" onChange={(e) => setForm({ ...form, code: e.target.value })} />
                </div>
                <div>
                  <label className="font-semibold text-slate-600">Category *</label>
                  <input required value={form.category || ''} className="mt-1 w-full border rounded-lg px-3 py-2" placeholder="Aggregates / Sand / Cement" onChange={(e) => setForm({ ...form, category: e.target.value })} />
                </div>
                <div>
                  <label className="font-semibold text-slate-600">HSN Code</label>
                  <input value={form.hsnCode || ''} className="mt-1 w-full border rounded-lg px-3 py-2" onChange={(e) => setForm({ ...form, hsnCode: e.target.value })} />
                </div>
              </div>
              <div>
                <label className="font-semibold text-slate-600">Material Name *</label>
                <input required value={form.name || ''} className="mt-1 w-full border rounded-lg px-3 py-2" onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="font-semibold text-slate-600">Unit *</label>
                  <select required value={form.unitId || ''} className="mt-1 w-full border rounded-lg px-3 py-2" onChange={(e) => setForm({ ...form, unitId: e.target.value })}>
                    <option value="">Select</option>
                    {units.map((u) => <option key={u.id} value={u.id}>{u.code} - {u.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="font-semibold text-slate-600">Purchase Rate (₹)</label>
                  <input type="number" step="0.01" value={form.defaultPurchaseRate ?? ''} className="mt-1 w-full border rounded-lg px-3 py-2" onChange={(e) => setForm({ ...form, defaultPurchaseRate: Number(e.target.value) })} />
                </div>
                <div>
                  <label className="font-semibold text-slate-600">Sale Rate (₹)</label>
                  <input type="number" step="0.01" value={form.defaultSaleRate ?? ''} className="mt-1 w-full border rounded-lg px-3 py-2" onChange={(e) => setForm({ ...form, defaultSaleRate: Number(e.target.value) })} />
                </div>
                <div>
                  <label className="font-semibold text-slate-600">GST %</label>
                  <input type="number" step="0.5" value={form.gstPercent ?? 5} className="mt-1 w-full border rounded-lg px-3 py-2" onChange={(e) => setForm({ ...form, gstPercent: Number(e.target.value) })} />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="font-semibold text-slate-600">Tolerance Limit (±%)</label>
                  <input type="number" step="0.1" value={form.tolerancePercent ?? 2} className="mt-1 w-full border rounded-lg px-3 py-2" onChange={(e) => setForm({ ...form, tolerancePercent: Number(e.target.value) })} />
                </div>
                <div>
                  <label className="font-semibold text-slate-600">Min Stock Alert</label>
                  <input type="number" step="0.01" value={form.minStock ?? 0} className="mt-1 w-full border rounded-lg px-3 py-2" onChange={(e) => setForm({ ...form, minStock: Number(e.target.value) })} />
                </div>
                <div>
                  <label className="font-semibold text-slate-600">Status</label>
                  <select value={form.isActive === false ? 'false' : 'true'} className="mt-1 w-full border rounded-lg px-3 py-2" onChange={(e) => setForm({ ...form, isActive: e.target.value === 'true' })}>
                    <option value="true">Active</option>
                    <option value="false">Inactive</option>
                  </select>
                </div>
              </div>
            </>
          )}

          {tab === 'units' && (
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="font-semibold text-slate-600">Unit Code *</label>
                <input required value={form.code || ''} className="mt-1 w-full border rounded-lg px-3 py-2" placeholder="MT / BRASS" onChange={(e) => setForm({ ...form, code: e.target.value })} />
              </div>
              <div>
                <label className="font-semibold text-slate-600">Unit Name *</label>
                <input required value={form.name || ''} className="mt-1 w-full border rounded-lg px-3 py-2" placeholder="Metric Ton" onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </div>
              <div>
                <label className="font-semibold text-slate-600">Conversion Factor</label>
                <input type="number" step="0.0001" value={form.conversionToBase ?? 1} className="mt-1 w-full border rounded-lg px-3 py-2" onChange={(e) => setForm({ ...form, conversionToBase: Number(e.target.value) })} />
              </div>
            </div>
          )}

          {(tab === 'vendors' || tab === 'clients' || tab === 'transporters') && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="font-semibold text-slate-600">Code *</label>
                  <input required disabled={!!editingId} value={form.code || ''} className="mt-1 w-full border rounded-lg px-3 py-2 disabled:bg-slate-100" onChange={(e) => setForm({ ...form, code: e.target.value })} />
                </div>
                <div>
                  <label className="font-semibold text-slate-600">Mobile / Phone</label>
                  <input value={form.phone || ''} className="mt-1 w-full border rounded-lg px-3 py-2" onChange={(e) => setForm({ ...form, phone: e.target.value })} />
                </div>
                <div>
                  <label className="font-semibold text-slate-600">Contact Person</label>
                  <input value={form.contactPerson || ''} className="mt-1 w-full border rounded-lg px-3 py-2" onChange={(e) => setForm({ ...form, contactPerson: e.target.value })} />
                </div>
              </div>
              <div>
                <label className="font-semibold text-slate-600">Legal / Business Name *</label>
                <input required value={form.name || ''} className="mt-1 w-full border rounded-lg px-3 py-2" onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="font-semibold text-slate-600">GSTIN</label>
                  <input value={form.gstin || ''} className="mt-1 w-full border rounded-lg px-3 py-2" onChange={(e) => setForm({ ...form, gstin: e.target.value })} />
                </div>
                <div>
                  <label className="font-semibold text-slate-600">PAN</label>
                  <input value={form.pan || ''} className="mt-1 w-full border rounded-lg px-3 py-2" onChange={(e) => setForm({ ...form, pan: e.target.value })} />
                </div>
                <div>
                  <label className="font-semibold text-slate-600">Email</label>
                  <input type="email" value={form.email || ''} className="mt-1 w-full border rounded-lg px-3 py-2" onChange={(e) => setForm({ ...form, email: e.target.value })} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-600">{tab === 'clients' ? 'Billing Address' : 'Address'}</label>
                  <input value={(tab === 'clients' ? form.billingAddress : form.address) || ''} className="mt-1 w-full border rounded-lg px-3 py-2" onChange={(e) => setForm({ ...form, [tab === 'clients' ? 'billingAddress' : 'address']: e.target.value })} />
                </div>
                {tab === 'clients' ? (
                  <div>
                    <label className="font-semibold text-slate-600">Shipping / Site Address</label>
                    <input value={form.shippingAddress || ''} className="mt-1 w-full border rounded-lg px-3 py-2" onChange={(e) => setForm({ ...form, shippingAddress: e.target.value })} />
                  </div>
                ) : (
                  <div>
                    <label className="font-semibold text-slate-600">State / City</label>
                    <input value={form.city || form.state || ''} className="mt-1 w-full border rounded-lg px-3 py-2" onChange={(e) => setForm({ ...form, city: e.target.value })} />
                  </div>
                )}
              </div>
              <div className="grid grid-cols-3 gap-3">
                {tab === 'vendors' && (
                  <div>
                    <label className="font-semibold text-slate-600">Category</label>
                    <select value={form.vendorType || 'CRUSHER'} className="mt-1 w-full border rounded-lg px-3 py-2" onChange={(e) => setForm({ ...form, vendorType: e.target.value })}>
                      <option value="CRUSHER">Crusher</option>
                      <option value="SUPPLIER">Material Supplier</option>
                      <option value="TRANSPORTER">Transporter</option>
                      <option value="SERVICE_PROVIDER">Service Provider</option>
                    </select>
                  </div>
                )}
                {tab === 'clients' && (
                  <div>
                    <label className="font-semibold text-slate-600">Credit Limit (₹)</label>
                    <input type="number" value={form.creditLimit ?? 0} className="mt-1 w-full border rounded-lg px-3 py-2" onChange={(e) => setForm({ ...form, creditLimit: Number(e.target.value) })} />
                  </div>
                )}
                {tab === 'transporters' && (
                  <div>
                    <label className="font-semibold text-slate-600">TDS %</label>
                    <input type="number" step="0.1" value={form.tdsPercent ?? 1} className="mt-1 w-full border rounded-lg px-3 py-2" onChange={(e) => setForm({ ...form, tdsPercent: Number(e.target.value) })} />
                  </div>
                )}
                <div>
                  <label className="font-semibold text-slate-600">Payment Terms</label>
                  <input value={form.paymentTerms || ''} placeholder="30 Days Net" className="mt-1 w-full border rounded-lg px-3 py-2" onChange={(e) => setForm({ ...form, paymentTerms: e.target.value })} />
                </div>
                <div>
                  <label className="font-semibold text-slate-600">Status</label>
                  <select value={form.isActive === false ? 'false' : 'true'} className="mt-1 w-full border rounded-lg px-3 py-2" onChange={(e) => setForm({ ...form, isActive: e.target.value === 'true' })}>
                    <option value="true">Active</option>
                    <option value="false">Inactive</option>
                  </select>
                </div>
              </div>
            </>
          )}

          {tab === 'vehicles' && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-600">Registration No *</label>
                  <input required disabled={!!editingId} value={form.registrationNo || ''} className="mt-1 w-full border rounded-lg px-3 py-2 disabled:bg-slate-100" placeholder="MH-12-XX-0000" onChange={(e) => setForm({ ...form, registrationNo: e.target.value })} />
                </div>
                <div>
                  <label className="font-semibold text-slate-600">Vehicle Type *</label>
                  <input required value={form.vehicleType || ''} className="mt-1 w-full border rounded-lg px-3 py-2" placeholder="16T Hyva Tipper" onChange={(e) => setForm({ ...form, vehicleType: e.target.value })} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-600">Capacity (MT) *</label>
                  <input type="number" step="0.1" required value={form.capacityMt ?? ''} className="mt-1 w-full border rounded-lg px-3 py-2" onChange={(e) => setForm({ ...form, capacityMt: Number(e.target.value) })} />
                </div>
                <div>
                  <label className="font-semibold text-slate-600">Transporter</label>
                  <select value={form.transporterId || ''} className="mt-1 w-full border rounded-lg px-3 py-2" onChange={(e) => setForm({ ...form, transporterId: e.target.value || null })}>
                    <option value="">Company Owned</option>
                    {transporters.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="font-semibold text-slate-600">Driver Name</label>
                  <input value={form.driverName || ''} className="mt-1 w-full border rounded-lg px-3 py-2" onChange={(e) => setForm({ ...form, driverName: e.target.value })} />
                </div>
                <div>
                  <label className="font-semibold text-slate-600">Driver Phone</label>
                  <input value={form.driverPhone || ''} className="mt-1 w-full border rounded-lg px-3 py-2" onChange={(e) => setForm({ ...form, driverPhone: e.target.value })} />
                </div>
                <div>
                  <label className="font-semibold text-slate-600">Status</label>
                  <select value={form.isActive === false ? 'false' : 'true'} className="mt-1 w-full border rounded-lg px-3 py-2" onChange={(e) => setForm({ ...form, isActive: e.target.value === 'true' })}>
                    <option value="true">Active</option>
                    <option value="false">Inactive</option>
                  </select>
                </div>
              </div>
            </>
          )}

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 font-semibold">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-amber-600 text-white font-semibold hover:bg-amber-700">
              {editingId ? 'Update Record' : 'Save Record'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
