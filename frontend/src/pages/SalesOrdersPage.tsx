import React, { useEffect, useState } from 'react';
import { CheckCircle, FileText, Plus, Search, Trash2, XCircle } from 'lucide-react';
import { api, getDownloadUrl } from '../lib/api';
import { formatDateIN, formatINR, todayISO } from '../lib/format';
import { useDebounce } from '../hooks/useDebounce';
import { useAuth } from '../context/AuthContext';
import { DataTable } from '../components/ui/DataTable';
import { Modal } from '../components/ui/Modal';
import { StatusBadge } from '../components/ui/StatusBadge';

interface SoLineItem {
  materialId: string;
  unitId: string;
  qty: number;
  rate: number;
  gstPercent: number;
}

export function SalesOrdersPage() {
  const { companies, activeCompany, hasPermission } = useAuth();
  const [rows, setRows] = useState<any[]>([]);
  const [clients, setClients] = useState<any[]>([]);
  const [materials, setMaterials] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 350);
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState({ total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const [companyId, setCompanyId] = useState(activeCompany?.id || '');
  const [clientId, setClientId] = useState('');
  const [siteAddress, setSiteAddress] = useState('');
  const [orderDate, setOrderDate] = useState(todayISO());
  const [expiryDate, setExpiryDate] = useState('');
  const [salesPerson, setSalesPerson] = useState('Amitabh Verma');
  const [paymentTerms, setPaymentTerms] = useState('30 Days Net');
  const [billingTerms, setBillingTerms] = useState('Tax Invoice on Delivery');
  const [remarks, setRemarks] = useState('');
  const [items, setItems] = useState<SoLineItem[]>([
    { materialId: '', unitId: '', qty: 100, rate: 0, gstPercent: 5 },
  ]);

  useEffect(() => {
    if (activeCompany?.id && !companyId) setCompanyId(activeCompany.id);
  }, [activeCompany?.id]);

  const load = () => {
    setLoading(true);
    api
      .get('/sales-orders', { params: { page, limit: 15, search: debouncedSearch } })
      .then((res) => {
        setRows(res.data.data || []);
        setMeta(res.data.meta || { total: 0, totalPages: 1 });
      })
      .catch((err) => setError(err.response?.data?.error || 'Failed to load Sales Orders'))
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, [page, debouncedSearch]);

  useEffect(() => {
    const headers = companyId ? { 'x-company-id': companyId } : undefined;
    api.get('/masters/clients', { params: { limit: 100 }, headers }).then((r) => setClients(r.data.data || []));
    api.get('/masters/materials', { params: { limit: 100 }, headers }).then((r) => setMaterials(r.data.data || []));
  }, [companyId]);

  const addItemRow = () => setItems((p) => [...p, { materialId: '', unitId: '', qty: 20, rate: 0, gstPercent: 5 }]);
  const removeItemRow = (idx: number) => items.length > 1 && setItems((p) => p.filter((_, i) => i !== idx));
  const updateItemRow = (idx: number, patch: Partial<SoLineItem>) =>
    setItems((p) => p.map((r, i) => (i === idx ? { ...r, ...patch } : r)));

  const grandTotal = items.reduce(
    (s, it) => s + Number(it.qty || 0) * Number(it.rate || 0) * (1 + Number(it.gstPercent || 0) / 100),
    0
  );

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post(
        '/sales-orders',
        {
          companyId,
          clientId,
          siteAddress,
          orderDate,
          expiryDate: expiryDate || null,
          salesPerson,
          paymentTerms,
          billingTerms,
          remarks,
          submitForApproval: true,
          items: items.map((it) => ({
            materialId: it.materialId,
            unitId: it.unitId,
            qty: Number(it.qty),
            rate: Number(it.rate),
            gstPercent: Number(it.gstPercent),
          })),
        },
        { headers: companyId ? { 'x-company-id': companyId } : undefined }
      );
      setModalOpen(false);
      setItems([{ materialId: '', unitId: '', qty: 100, rate: 0, gstPercent: 5 }]);
      load();
    } catch (err: any) {
      alert(err.response?.data?.error || 'Failed to create Sales Order');
    }
  };

  const handleApproval = async (id: string, action: 'APPROVE' | 'REJECT') => {
    await api.patch(`/sales-orders/${id}/approval`, { action });
    load();
  };

  const columns = [
    {
      key: 'doc',
      header: 'SO Number',
      render: (r: any) => (
        <div>
          <div className="font-mono text-xs font-bold text-slate-900">{r.docNumber}</div>
          <div className="text-[11px] text-slate-500">
            {formatDateIN(r.orderDate)} {r.expiryDate ? `• Exp: ${formatDateIN(r.expiryDate)}` : ''}
          </div>
        </div>
      ),
    },
    {
      key: 'client',
      header: 'Buyer / Sales Person',
      render: (r: any) => (
        <div>
          <div className="font-semibold text-slate-900">{r.client?.name}</div>
          <div className="text-xs text-slate-500 truncate max-w-xs">{r.salesPerson ? `${r.salesPerson} • ` : ''}{r.siteAddress}</div>
        </div>
      ),
    },
    {
      key: 'qty',
      header: 'Qty (Ord / Pend)',
      align: 'right' as const,
      render: (r: any) => {
        const ord = (r.items || []).reduce((s: number, it: any) => s + Number(it.qty || 0), 0);
        const del = (r.items || []).reduce((s: number, it: any) => s + Number(it.deliveredQty || 0), 0);
        const pend = Math.max(0, ord - del);
        return (
          <div className="text-xs">
            <span className="font-bold text-slate-900">{ord}</span>
            <span className="text-slate-400"> / </span>
            <span className={pend > 0 ? 'font-bold text-amber-700' : 'font-bold text-emerald-700'}>{pend} pend</span>
          </div>
        );
      },
    },
    {
      key: 'total',
      header: 'Total (INR)',
      align: 'right' as const,
      render: (r: any) => <span className="font-bold text-slate-900">{formatINR(r.totalAmount)}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (r: any) => (
        <div className="space-y-1">
          <StatusBadge status={r.isInactive ? 'SUPERSEDED' : r.approvalStatus} />
          {r.isInactive && r.supersededByDocNo && (
            <div className="text-[10px] text-rose-600 font-semibold">Replaced by {r.supersededByDocNo}</div>
          )}
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right' as const,
      render: (r: any) => (
        <div className="flex items-center justify-end gap-1.5">
          {r.approvalStatus === 'PENDING_APPROVAL' && hasPermission('so:approve') && (
            <>
              <button type="button" onClick={() => handleApproval(r.id, 'APPROVE')} className="p-1.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200">
                <CheckCircle className="w-4 h-4" />
              </button>
              <button type="button" onClick={() => handleApproval(r.id, 'REJECT')} className="p-1.5 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200">
                <XCircle className="w-4 h-4" />
              </button>
            </>
          )}
          <a
            href={getDownloadUrl(`/sales-orders/${r.id}/pdf`)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 text-xs font-semibold"
          >
            <FileText className="w-3.5 h-3.5 text-rose-600" />
            PDF
          </a>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Sales Orders</h1>
          <p className="text-xs text-slate-500">Multi-item buyer orders, company selection, site delivery &amp; PDF generation</p>
        </div>
        {hasPermission('so:create') && (
          <button
            type="button"
            onClick={() => {
              setCompanyId(activeCompany?.id || companies[0]?.id || '');
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold shadow-sm"
          >
            <Plus className="w-4 h-4" />
            New Sales Order
          </button>
        )}
      </div>

      <div className="flex justify-end">
        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search SO, client, site..." className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 bg-white text-xs outline-none shadow-sm" />
        </div>
      </div>

      <DataTable columns={columns} data={rows} loading={loading} error={error} page={page} totalPages={meta.totalPages} total={meta.total} onPageChange={setPage} />

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Create Multi-Item Sales Order" maxWidth="max-w-3xl">
        <form onSubmit={handleCreate} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-amber-50/60 p-3 rounded-xl border border-amber-200">
            <div>
              <label className="font-semibold text-slate-700">Company (Kis Company Se) *</label>
              <select
                required
                value={companyId}
                onChange={(e) => { setCompanyId(e.target.value); setClientId(''); }}
                className="mt-1 w-full border border-slate-300 rounded-lg px-3 py-2 bg-white font-semibold"
              >
                {companies.map((c) => <option key={c.id} value={c.id}>{c.code} — {c.name}</option>)}
              </select>
            </div>
            <div>
              <label className="font-semibold text-slate-700">Client / Buyer *</label>
              <select
                required
                value={clientId}
                onChange={(e) => {
                  const c = clients.find((x) => x.id === e.target.value);
                  setClientId(e.target.value);
                  setSiteAddress(c?.shippingAddress || c?.billingAddress || '');
                }}
                className="mt-1 w-full border border-slate-300 rounded-lg px-3 py-2 bg-white"
              >
                <option value="">Select Client</option>
                {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label className="font-semibold text-slate-700">Order Date *</label>
              <input type="date" required value={orderDate} onChange={(e) => setOrderDate(e.target.value)} className="mt-1 w-full border border-slate-300 rounded-lg px-3 py-2 bg-white" />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-1">
              <label className="font-semibold text-slate-600">Expiry Date</label>
              <input type="date" value={expiryDate} onChange={(e) => setExpiryDate(e.target.value)} className="mt-1 w-full border border-slate-300 rounded-lg px-3 py-2" />
            </div>
            <div className="sm:col-span-1">
              <label className="font-semibold text-slate-600">Sales Person</label>
              <input value={salesPerson} onChange={(e) => setSalesPerson(e.target.value)} className="mt-1 w-full border border-slate-300 rounded-lg px-3 py-2" />
            </div>
            <div className="sm:col-span-1">
              <label className="font-semibold text-slate-600">Delivery Site Address *</label>
              <input required value={siteAddress} onChange={(e) => setSiteAddress(e.target.value)} className="mt-1 w-full border border-slate-300 rounded-lg px-3 py-2" />
            </div>
          </div>

          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <div className="bg-slate-50 px-3 py-2 border-b border-slate-200 flex items-center justify-between">
              <span className="font-bold text-slate-800">Order Items ({items.length})</span>
              <button type="button" onClick={addItemRow} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 text-white font-semibold">
                <Plus className="w-3.5 h-3.5" /> Add Item
              </button>
            </div>
            <div className="p-3 space-y-2.5">
              {items.map((it, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-end bg-slate-50/70 p-2 rounded-lg border border-slate-200">
                  <div className="col-span-12 sm:col-span-4">
                    <label className="text-[11px] font-semibold text-slate-500">Material *</label>
                    <select
                      required
                      value={it.materialId}
                      onChange={(e) => {
                        const m = materials.find((x) => x.id === e.target.value);
                        updateItemRow(idx, {
                          materialId: e.target.value,
                          unitId: m?.unitId || '',
                          rate: Number(m?.defaultSaleRate || 0),
                          gstPercent: Number(m?.gstPercent || 5),
                        });
                      }}
                      className="mt-0.5 w-full border rounded-lg px-2 py-1.5 bg-white"
                    >
                      <option value="">Select Material</option>
                      {materials.map((m) => <option key={m.id} value={m.id}>{m.name} ({m.unit?.code})</option>)}
                    </select>
                  </div>
                  <div className="col-span-4 sm:col-span-2">
                    <label className="text-[11px] font-semibold text-slate-500">Qty *</label>
                    <input type="number" step="0.01" required value={it.qty} onChange={(e) => updateItemRow(idx, { qty: Number(e.target.value) })} className="mt-0.5 w-full border rounded-lg px-2 py-1.5 bg-white" />
                  </div>
                  <div className="col-span-4 sm:col-span-2">
                    <label className="text-[11px] font-semibold text-slate-500">Sale Rate *</label>
                    <input type="number" step="0.01" required value={it.rate} onChange={(e) => updateItemRow(idx, { rate: Number(e.target.value) })} className="mt-0.5 w-full border rounded-lg px-2 py-1.5 bg-white" />
                  </div>
                  <div className="col-span-3 sm:col-span-2">
                    <label className="text-[11px] font-semibold text-slate-500">GST %</label>
                    <input type="number" step="0.5" value={it.gstPercent} onChange={(e) => updateItemRow(idx, { gstPercent: Number(e.target.value) })} className="mt-0.5 w-full border rounded-lg px-2 py-1.5 bg-white" />
                  </div>
                  <div className="col-span-1 sm:col-span-2 flex items-center justify-between gap-1">
                    <span className="text-[11px] font-bold text-slate-800 truncate">{formatINR(it.qty * it.rate * (1 + it.gstPercent / 100))}</span>
                    {items.length > 1 && (
                      <button type="button" onClick={() => removeItemRow(idx)} className="p-1 text-rose-600 hover:bg-rose-50 rounded">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="font-semibold text-slate-600">Payment Terms</label>
              <input value={paymentTerms} onChange={(e) => setPaymentTerms(e.target.value)} className="mt-1 w-full border rounded-lg px-3 py-2" />
            </div>
            <div>
              <label className="font-semibold text-slate-600">Billing Terms</label>
              <input value={billingTerms} onChange={(e) => setBillingTerms(e.target.value)} className="mt-1 w-full border rounded-lg px-3 py-2" />
            </div>
            <div>
              <label className="font-semibold text-slate-600">Remarks</label>
              <input value={remarks} onChange={(e) => setRemarks(e.target.value)} className="mt-1 w-full border border-slate-300 rounded-lg px-3 py-2" />
            </div>
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-slate-200">
            <span className="text-sm font-extrabold text-slate-900">Grand Total: {formatINR(grandTotal)}</span>
            <div className="flex gap-2">
              <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-lg border border-slate-300 font-semibold">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-amber-600 text-white font-semibold hover:bg-amber-700">Create Sales Order</button>
            </div>
          </div>
        </form>
      </Modal>
    </div>
  );
}
