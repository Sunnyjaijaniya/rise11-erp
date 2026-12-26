import React, { useEffect, useState } from 'react';
import { FileText, Pencil, Plus, Search, Trash2, Upload } from 'lucide-react';
import { api } from '../lib/api';
import { formatINR } from '../lib/format';
import { useDebounce } from '../hooks/useDebounce';
import { convertImageToWebP } from '../lib/imageWebp';
import { useToast } from '../context/ToastContext';
import { DataTable } from '../components/ui/DataTable';
import { Modal } from '../components/ui/Modal';
import { StatusBadge } from '../components/ui/StatusBadge';

type MasterTab = 'materials' | 'units' | 'payment-terms' | 'vendors' | 'clients';

interface AltContact {
  name: string;
  phone: string;
  role: string;
}

interface DeliveryAddr {
  siteName: string;
  address: string;
  city: string;
}

export function MastersPage() {
  const { showToast } = useToast();
  const [tab, setTab] = useState<MasterTab>('materials');
  const [rows, setRows] = useState<any[]>([]);
  const [units, setUnits] = useState<any[]>([]);
  const [paymentTermsList, setPaymentTermsList] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 350);
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState({ total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [form, setForm] = useState<Record<string, any>>({});

  const loadData = () => {
    setLoading(true);
    setError(null);
    api
      .get(`/masters/${tab}`, { params: { page, limit: 15, search: debouncedSearch } })
      .then((res) => {
        setRows(res.data.data || []);
        setMeta(res.data.meta || { total: 0, totalPages: 1 });
      })
      .catch((err) => setError(err.response?.data?.error || 'Failed to load data'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadData();
  }, [tab, page, debouncedSearch]);

  useEffect(() => {
    api.get('/masters/units').then((r) => setUnits(r.data.data || [])).catch(() => {});
    api.get('/masters/payment-terms').then((r) => setPaymentTermsList(r.data.data || [])).catch(() => {});
  }, [tab]);

  const openCreate = () => {
    setEditingId(null);
    setForm({
      isActive: true,
      gstPercent: 5,
      tolerancePercent: 2,
      creditDays: 30,
      tdsPercent: 0,
      taxMode: 'GST',
      vendorType: 'CRUSHER',
      alternateContacts: [],
      deliveryAddresses: [],
    });
    setModalOpen(true);
  };

  const openEdit = (row: any) => {
    setEditingId(row.id);
    setForm({
      ...row,
      unitId: row.unitId || row.unit?.id || '',
      alternateContacts: Array.isArray(row.alternateContacts) ? row.alternateContacts : [],
      deliveryAddresses: Array.isArray(row.deliveryAddresses) ? row.deliveryAddresses : [],
    });
    setModalOpen(true);
  };

  const handleFileUpload = async (file: File) => {
    setUploading(true);
    try {
      const processed = await convertImageToWebP(file);
      const fd = new FormData();
      fd.append('file', processed);
      const res = await api.post('/masters/upload', fd);
      setForm((prev) => ({
        ...prev,
        attachmentName: res.data.data.originalName,
        attachmentUrl: res.data.data.url,
      }));
      showToast(processed !== file ? 'Image converted to WebP & uploaded' : 'Attachment uploaded');
    } catch (err: any) {
      showToast(err.response?.data?.error || 'Upload failed', 'error');
    } finally {
      setUploading(false);
    }
  };

  const addAltContact = () => {
    const cur: AltContact[] = Array.isArray(form.alternateContacts) ? form.alternateContacts : [];
    if (cur.length >= 5) {
      showToast('Maximum 5 alternate contacts allowed', 'error');
      return;
    }
    setForm({ ...form, alternateContacts: [...cur, { name: '', phone: '', role: '' }] });
  };

  const updateAltContact = (idx: number, patch: Partial<AltContact>) => {
    const cur: AltContact[] = [...(form.alternateContacts || [])];
    cur[idx] = { ...cur[idx], ...patch };
    setForm({ ...form, alternateContacts: cur });
  };

  const removeAltContact = (idx: number) => {
    const cur: AltContact[] = [...(form.alternateContacts || [])];
    setForm({ ...form, alternateContacts: cur.filter((_, i) => i !== idx) });
  };

  const addDeliveryAddr = () => {
    const cur: DeliveryAddr[] = Array.isArray(form.deliveryAddresses) ? form.deliveryAddresses : [];
    setForm({ ...form, deliveryAddresses: [...cur, { siteName: '', address: '', city: '' }] });
  };

  const updateDeliveryAddr = (idx: number, patch: Partial<DeliveryAddr>) => {
    const cur: DeliveryAddr[] = [...(form.deliveryAddresses || [])];
    cur[idx] = { ...cur[idx], ...patch };
    setForm({ ...form, deliveryAddresses: cur });
  };

  const removeDeliveryAddr = (idx: number) => {
    const cur: DeliveryAddr[] = [...(form.deliveryAddresses || [])];
    setForm({ ...form, deliveryAddresses: cur.filter((_, i) => i !== idx) });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload = { ...form };
      delete payload.id;
      delete payload.unit;
      delete payload.companyId;
      delete payload.createdAt;
      delete payload.updatedAt;

      if (editingId) {
        await api.patch(`/masters/${tab}/${editingId}`, payload);
        showToast('Record updated successfully');
      } else {
        await api.post(`/masters/${tab}`, payload);
        showToast('Record created successfully');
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
        <Pencil className="w-3.5 h-3.5 text-blue-600" />
        Edit
      </button>
    ),
  };

  const columnsByTab: Record<MasterTab, any[]> = {
    materials: [
      { key: 'code', header: 'Code', render: (r: any) => <span className="font-mono text-xs font-bold">{r.code}</span> },
      { key: 'name', header: 'Material & HSN', render: (r: any) => <div><div className="font-semibold text-slate-900">{r.name}</div><div className="text-xs text-slate-500">{r.category} • HSN {r.hsnCode || '-'}</div></div> },
      { key: 'unit', header: 'Unit', render: (r: any) => <span className="font-semibold">{r.unit?.code || '-'}</span> },
      { key: 'gst', header: 'GST / Tol %', align: 'right', render: (r: any) => `${Number(r.gstPercent)}% / ±${Number(r.tolerancePercent ?? 2)}%` },
      { key: 'att', header: 'Doc', render: (r: any) => r.attachmentUrl ? <a href={r.attachmentUrl} target="_blank" rel="noreferrer" className="text-blue-600 hover:underline text-xs inline-flex items-center gap-1"><FileText className="w-3.5 h-3.5" /> View</a> : '-' },
      { key: 'status', header: 'Status', render: (r: any) => <StatusBadge status={r.isActive === false ? 'INACTIVE' : 'ACTIVE'} /> },
      editActionCol,
    ],
    units: [
      { key: 'code', header: 'Unit Code', render: (r: any) => <span className="font-mono text-xs font-bold">{r.code}</span> },
      { key: 'name', header: 'Unit Name', render: (r: any) => <span className="font-semibold">{r.name}</span> },
      { key: 'conv', header: 'Conversion Factor', align: 'right', render: (r: any) => Number(r.conversionToBase || 1) },
      { key: 'status', header: 'Status', render: (r: any) => <StatusBadge status={r.isActive === false ? 'INACTIVE' : 'ACTIVE'} /> },
    ],
    'payment-terms': [
      { key: 'code', header: 'Code', render: (r: any) => <span className="font-mono text-xs font-bold">{r.code}</span> },
      { key: 'name', header: 'Payment Term', render: (r: any) => <div><div className="font-semibold text-slate-900">{r.name}</div><div className="text-xs text-slate-500">{r.description || '-'}</div></div> },
      { key: 'days', header: 'Credit Days', align: 'right', render: (r: any) => `${r.creditDays} days` },
      { key: 'status', header: 'Status', render: (r: any) => <StatusBadge status={r.isActive === false ? 'INACTIVE' : 'ACTIVE'} /> },
      editActionCol,
    ],
    vendors: [
      { key: 'code', header: 'Code', render: (r: any) => <span className="font-mono text-xs font-bold">{r.code}</span> },
      {
        key: 'name',
        header: 'Vendor / Category',
        render: (r: any) => (
          <div>
            <div className="font-semibold text-slate-900">{r.name}</div>
            <div className="flex items-center gap-1.5 text-xs text-slate-500 mt-0.5">
              <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 font-bold text-[10px]">{r.vendorType}</span>
              <span>{r.taxMode || 'GST'}</span>
              {Number(r.tdsPercent || 0) > 0 && <span>• TDS {Number(r.tdsPercent)}%</span>}
            </div>
          </div>
        ),
      },
      {
        key: 'contact',
        header: 'Contacts',
        render: (r: any) => (
          <div className="text-xs">
            <div>{r.phone || '-'}</div>
            <div className="text-slate-500">{(r.alternateContacts || []).length} alt contact(s)</div>
          </div>
        ),
      },
      { key: 'pt', header: 'Payment Term', render: (r: any) => <span className="text-xs font-medium">{r.paymentTerms || `${r.creditDays || 30} Days`}</span> },
      { key: 'att', header: 'Doc', render: (r: any) => r.attachmentUrl ? <a href={r.attachmentUrl} target="_blank" rel="noreferrer" className="text-blue-600 hover:underline text-xs inline-flex items-center gap-1"><FileText className="w-3.5 h-3.5" /> View</a> : '-' },
      { key: 'status', header: 'Status', render: (r: any) => <StatusBadge status={r.isActive === false ? 'INACTIVE' : 'ACTIVE'} /> },
      editActionCol,
    ],
    clients: [
      { key: 'code', header: 'Code', render: (r: any) => <span className="font-mono text-xs font-bold">{r.code}</span> },
      {
        key: 'name',
        header: 'Client & Delivery Sites',
        render: (r: any) => (
          <div>
            <div className="font-semibold text-slate-900">{r.name}</div>
            <div className="text-xs text-slate-500">
              {r.shippingAddress || r.billingAddress || '-'}
              {(r.deliveryAddresses || []).length > 0 && ` (+${r.deliveryAddresses.length} sites)`}
            </div>
          </div>
        ),
      },
      {
        key: 'phone',
        header: 'Contacts',
        render: (r: any) => (
          <div className="text-xs">
            <div>{r.phone || '-'}</div>
            <div className="text-slate-500">{(r.alternateContacts || []).length} alt contact(s)</div>
          </div>
        ),
      },
      { key: 'limit', header: 'Credit Limit', align: 'right', render: (r: any) => formatINR(r.creditLimit) },
      { key: 'att', header: 'Doc', render: (r: any) => r.attachmentUrl ? <a href={r.attachmentUrl} target="_blank" rel="noreferrer" className="text-blue-600 hover:underline text-xs inline-flex items-center gap-1"><FileText className="w-3.5 h-3.5" /> View</a> : '-' },
      { key: 'status', header: 'Status', render: (r: any) => <StatusBadge status={r.isActive === false ? 'INACTIVE' : 'ACTIVE'} /> },
      editActionCol,
    ],
  };

  const tabLabel = tab === 'payment-terms' ? 'Payment Term' : tab.slice(0, -1);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Master Data Management</h1>
          <p className="text-xs text-slate-500">Materials, Units, Payment Terms, Unified Vendors (Crusher / Transporter / FOR), and Multi-Site Clients</p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-sm"
        >
          <Plus className="w-4 h-4" />
          Add {tabLabel}
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5 bg-white p-1 rounded-xl border border-slate-200 shadow-sm">
          {[
            { id: 'materials', label: 'Materials' },
            { id: 'units', label: 'Units' },
            { id: 'payment-terms', label: 'Payment Terms' },
            { id: 'vendors', label: 'Vendors (Crusher / Transporter / FOR)' },
            { id: 'clients', label: 'Clients' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => { setTab(t.id as MasterTab); setPage(1); }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                tab === t.id ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {t.label}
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
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 bg-white text-xs focus:ring-2 focus:ring-blue-500 outline-none shadow-sm"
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
        title={`${editingId ? 'Edit' : 'Create'} ${tabLabel}`}
        maxWidth="max-w-3xl"
      >
        <form onSubmit={handleSave} className="space-y-4 text-xs">
          {/* MATERIAL FORM (No Purchase Rate, No Sale Rate, No Min Stock Alert) */}
          {tab === 'materials' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="font-semibold text-slate-600">Material Code *</label>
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
                  <label className="font-semibold text-slate-600">GST %</label>
                  <input type="number" step="0.5" value={form.gstPercent ?? 5} className="mt-1 w-full border rounded-lg px-3 py-2" onChange={(e) => setForm({ ...form, gstPercent: Number(e.target.value) })} />
                </div>
                <div>
                  <label className="font-semibold text-slate-600">Tolerance Limit (±%)</label>
                  <input type="number" step="0.1" value={form.tolerancePercent ?? 2} className="mt-1 w-full border rounded-lg px-3 py-2" onChange={(e) => setForm({ ...form, tolerancePercent: Number(e.target.value) })} />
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

          {/* PAYMENT TERMS MASTER */}
          {tab === 'payment-terms' && (
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="font-semibold text-slate-600">Term Code *</label>
                  <input required disabled={!!editingId} value={form.code || ''} placeholder="NET30" className="mt-1 w-full border rounded-lg px-3 py-2 disabled:bg-slate-100" onChange={(e) => setForm({ ...form, code: e.target.value })} />
                </div>
                <div>
                  <label className="font-semibold text-slate-600">Term Name *</label>
                  <input required value={form.name || ''} placeholder="Net 30 Days" className="mt-1 w-full border rounded-lg px-3 py-2" onChange={(e) => setForm({ ...form, name: e.target.value })} />
                </div>
                <div>
                  <label className="font-semibold text-slate-600">Credit Days</label>
                  <input type="number" value={form.creditDays ?? 0} className="mt-1 w-full border rounded-lg px-3 py-2" onChange={(e) => setForm({ ...form, creditDays: Number(e.target.value) })} />
                </div>
              </div>
              <div>
                <label className="font-semibold text-slate-600">How This Term Works (Description)</label>
                <input value={form.description || ''} placeholder="e.g., Payment due 30 days after verified GRN" className="mt-1 w-full border rounded-lg px-3 py-2" onChange={(e) => setForm({ ...form, description: e.target.value })} />
              </div>
            </div>
          )}

          {/* VENDOR (CRUSHER / TRANSPORTER / FOR) & CLIENT FORMS */}
          {(tab === 'vendors' || tab === 'clients') && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="font-semibold text-slate-600">Code *</label>
                  <input required disabled={!!editingId} value={form.code || ''} className="mt-1 w-full border rounded-lg px-3 py-2 disabled:bg-slate-100" onChange={(e) => setForm({ ...form, code: e.target.value })} />
                </div>
                {tab === 'vendors' ? (
                  <div>
                    <label className="font-semibold text-slate-600">Vendor Category *</label>
                    <select value={form.vendorType || 'CRUSHER'} className="mt-1 w-full border rounded-lg px-3 py-2 font-semibold bg-blue-50/40" onChange={(e) => setForm({ ...form, vendorType: e.target.value })}>
                      <option value="CRUSHER">Crusher (Direct Purchase)</option>
                      <option value="TRANSPORTER">Transporter (Logistics / Sourced)</option>
                      <option value="FOR">FOR (Delivered Supplier)</option>
                    </select>
                  </div>
                ) : (
                  <div>
                    <label className="font-semibold text-slate-600">Credit Limit (₹)</label>
                    <input type="number" value={form.creditLimit ?? 0} className="mt-1 w-full border rounded-lg px-3 py-2" onChange={(e) => setForm({ ...form, creditLimit: Number(e.target.value) })} />
                  </div>
                )}
                <div>
                  <label className="font-semibold text-slate-600">Primary Mobile</label>
                  <input value={form.phone || ''} className="mt-1 w-full border rounded-lg px-3 py-2" onChange={(e) => setForm({ ...form, phone: e.target.value })} />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-600">Business / Party Name *</label>
                  <input required value={form.name || ''} className="mt-1 w-full border rounded-lg px-3 py-2" onChange={(e) => setForm({ ...form, name: e.target.value })} />
                </div>
                <div>
                  <label className="font-semibold text-slate-600">Primary Contact Person</label>
                  <input value={form.contactPerson || ''} className="mt-1 w-full border rounded-lg px-3 py-2" onChange={(e) => setForm({ ...form, contactPerson: e.target.value })} />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="font-semibold text-slate-600">GSTIN</label>
                  <input value={form.gstin || ''} className="mt-1 w-full border rounded-lg px-3 py-2" onChange={(e) => setForm({ ...form, gstin: e.target.value })} />
                </div>
                <div>
                  <label className="font-semibold text-slate-600">PAN</label>
                  <input value={form.pan || ''} className="mt-1 w-full border rounded-lg px-3 py-2" onChange={(e) => setForm({ ...form, pan: e.target.value })} />
                </div>
                <div>
                  <label className="font-semibold text-slate-600">Payment Terms *</label>
                  <select value={form.paymentTerms || ''} className="mt-1 w-full border rounded-lg px-3 py-2" onChange={(e) => setForm({ ...form, paymentTerms: e.target.value })}>
                    <option value="">Select Payment Term</option>
                    {paymentTermsList.map((pt) => (
                      <option key={pt.id} value={pt.name}>{pt.name} ({pt.creditDays}d)</option>
                    ))}
                  </select>
                </div>
              </div>

              {tab === 'vendors' && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 p-3 rounded-xl border border-slate-200">
                  <div>
                    <label className="font-semibold text-slate-700">Tax Mode (RCM / GST)</label>
                    <select value={form.taxMode || 'GST'} className="mt-1 w-full border rounded-lg px-3 py-2 bg-white font-semibold" onChange={(e) => setForm({ ...form, taxMode: e.target.value })}>
                      <option value="GST">GST (Forward Charge)</option>
                      <option value="RCM">RCM (Reverse Charge)</option>
                    </select>
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700">TDS %</label>
                    <input type="number" step="0.1" value={form.tdsPercent ?? 0} className="mt-1 w-full border rounded-lg px-3 py-2 bg-white" onChange={(e) => setForm({ ...form, tdsPercent: Number(e.target.value) })} />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700">Status</label>
                    <select value={form.isActive === false ? 'false' : 'true'} className="mt-1 w-full border rounded-lg px-3 py-2 bg-white" onChange={(e) => setForm({ ...form, isActive: e.target.value === 'true' })}>
                      <option value="true">Active</option>
                      <option value="false">Inactive</option>
                    </select>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-600">{tab === 'clients' ? 'Billing Address' : 'Address'}</label>
                  <input value={(tab === 'clients' ? form.billingAddress : form.address) || ''} className="mt-1 w-full border rounded-lg px-3 py-2" onChange={(e) => setForm({ ...form, [tab === 'clients' ? 'billingAddress' : 'address']: e.target.value })} />
                </div>
                <div>
                  <label className="font-semibold text-slate-600">{tab === 'clients' ? 'Primary Delivery Site' : 'City / State'}</label>
                  <input value={(tab === 'clients' ? form.shippingAddress : form.city) || ''} className="mt-1 w-full border rounded-lg px-3 py-2" onChange={(e) => setForm({ ...form, [tab === 'clients' ? 'shippingAddress' : 'city']: e.target.value })} />
                </div>
              </div>

              {/* Alternate Contacts (up to 5) */}
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="bg-slate-50 px-3 py-2 border-b border-slate-200 flex items-center justify-between">
                  <span className="font-bold text-slate-800">Alternate Contacts ({(form.alternateContacts || []).length}/5)</span>
                  <button type="button" onClick={addAltContact} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 text-white font-semibold">
                    <Plus className="w-3 h-3" /> Add Contact
                  </button>
                </div>
                <div className="p-2.5 space-y-2">
                  {(form.alternateContacts || []).length === 0 ? (
                    <div className="text-[11px] text-slate-400 text-center py-1">No alternate contacts added</div>
                  ) : (
                    (form.alternateContacts || []).map((c: AltContact, idx: number) => (
                      <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                        <input placeholder="Contact Name" value={c.name} onChange={(e) => updateAltContact(idx, { name: e.target.value })} className="col-span-4 border rounded-lg px-2 py-1.5" />
                        <input placeholder="Mobile Number" value={c.phone} onChange={(e) => updateAltContact(idx, { phone: e.target.value })} className="col-span-4 border rounded-lg px-2 py-1.5" />
                        <input placeholder="Role / Dept" value={c.role} onChange={(e) => updateAltContact(idx, { role: e.target.value })} className="col-span-3 border rounded-lg px-2 py-1.5" />
                        <button type="button" onClick={() => removeAltContact(idx)} className="col-span-1 p-1 text-rose-600 hover:bg-rose-50 rounded">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Multi Delivery Addresses for Clients */}
              {tab === 'clients' && (
                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <div className="bg-slate-50 px-3 py-2 border-b border-slate-200 flex items-center justify-between">
                    <span className="font-bold text-slate-800">Multi Delivery Sites ({(form.deliveryAddresses || []).length})</span>
                    <button type="button" onClick={addDeliveryAddr} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-600 text-white font-semibold">
                      <Plus className="w-3 h-3" /> Add Delivery Site
                    </button>
                  </div>
                  <div className="p-2.5 space-y-2">
                    {(form.deliveryAddresses || []).length === 0 ? (
                      <div className="text-[11px] text-slate-400 text-center py-1">No extra delivery sites added</div>
                    ) : (
                      (form.deliveryAddresses || []).map((d: DeliveryAddr, idx: number) => (
                        <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                          <input placeholder="Site Name" value={d.siteName} onChange={(e) => updateDeliveryAddr(idx, { siteName: e.target.value })} className="col-span-3 border rounded-lg px-2 py-1.5" />
                          <input placeholder="Full Site Address" value={d.address} onChange={(e) => updateDeliveryAddr(idx, { address: e.target.value })} className="col-span-6 border rounded-lg px-2 py-1.5" />
                          <input placeholder="City" value={d.city} onChange={(e) => updateDeliveryAddr(idx, { city: e.target.value })} className="col-span-2 border rounded-lg px-2 py-1.5" />
                          <button type="button" onClick={() => removeDeliveryAddr(idx)} className="col-span-1 p-1 text-rose-600 hover:bg-rose-50 rounded">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </>
          )}

          {/* Attachment Upload (Auto WebP + Lazy Preview) */}
          {(tab === 'materials' || tab === 'vendors' || tab === 'clients') && (
            <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 p-3 rounded-xl border border-slate-200">
              <div className="flex items-center gap-3 text-xs">
                {form.attachmentUrl && /\.(webp|png|jpe?g)$/i.test(form.attachmentUrl) && (
                  <img
                    src={form.attachmentUrl}
                    alt="Attachment preview"
                    loading="lazy"
                    decoding="async"
                    className="w-10 h-10 rounded-lg object-cover border border-slate-200"
                  />
                )}
                <div>
                  <span className="font-bold text-slate-700">Master Attachment (Auto-WebP / PDF): </span>
                  <span className="text-slate-600">{form.attachmentName || 'No file attached'}</span>
                </div>
              </div>
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-slate-700 font-semibold cursor-pointer hover:bg-slate-100">
                <Upload className="w-3.5 h-3.5 text-blue-600" />
                {uploading ? 'Uploading...' : 'Upload File'}
                <input type="file" className="hidden" onChange={(e) => e.target.files?.[0] && handleFileUpload(e.target.files[0])} />
              </label>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 font-semibold">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 text-white font-semibold hover:bg-blue-700">
              {editingId ? 'Update Record' : 'Save Record'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
