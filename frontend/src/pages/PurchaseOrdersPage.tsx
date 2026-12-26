import React, { useEffect, useState } from 'react';
import { CheckCircle, Download, Edit3, Eye, FileText, Plus, Search, Trash2, XCircle } from 'lucide-react';
import { api, getDownloadUrl } from '../lib/api';
import { formatDateIN, formatINR, todayISO } from '../lib/format';
import { useDebounce } from '../hooks/useDebounce';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { DataTable } from '../components/ui/DataTable';
import { Modal } from '../components/ui/Modal';
import { StatusBadge } from '../components/ui/StatusBadge';

interface PoLineItem {
  materialId: string;
  unitId: string;
  qty: number;
  rate: number;
  gstPercent: number;
}

export function PurchaseOrdersPage() {
  const { companies, activeCompany, hasPermission } = useAuth();
  const { showToast } = useToast();
  const [viewPo, setViewPo] = useState<any>(null);
  const [amendPo, setAmendPo] = useState<any>(null);
  const [amendRates, setAmendRates] = useState<number[]>([]);
  const [amendReason, setAmendReason] = useState('');
  const [rows, setRows] = useState<any[]>([]);
  const [vendors, setVendors] = useState<any[]>([]);
  const [transporters, setTransporters] = useState<any[]>([]);
  const [materials, setMaterials] = useState<any[]>([]);
  const [salesOrders, setSalesOrders] = useState<any[]>([]);
  const [modeFilter, setModeFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 350);
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState({ total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const [companyId, setCompanyId] = useState(activeCompany?.id || '');
  const [procurementMode, setProcurementMode] = useState('DIRECT_CRUSHER');
  const [vendorId, setVendorId] = useState('');
  const [transporterId, setTransporterId] = useState('');
  const [linkedSalesOrderId, setLinkedSalesOrderId] = useState('');
  const [orderDate, setOrderDate] = useState(todayISO());
  const [deliveryLocation, setDeliveryLocation] = useState('');
  const [vendorAddress, setVendorAddress] = useState('');
  const [paymentTerms, setPaymentTerms] = useState('30 Days Net');
  const [billingTerms, setBillingTerms] = useState('GST Extra as applicable');
  const [freightEstimate, setFreightEstimate] = useState(0);
  const [remarks, setRemarks] = useState('');
  const [items, setItems] = useState<PoLineItem[]>([
    { materialId: '', unitId: '', qty: 50, rate: 0, gstPercent: 5 },
  ]);

  useEffect(() => {
    if (activeCompany?.id && !companyId) setCompanyId(activeCompany.id);
  }, [activeCompany?.id]);

  const load = () => {
    setLoading(true);
    api
      .get('/purchase-orders', { params: { page, limit: 15, search: debouncedSearch, procurementMode: modeFilter } })
      .then((res) => {
        setRows(res.data.data || []);
        setMeta(res.data.meta || { total: 0, totalPages: 1 });
      })
      .catch((err) => setError(err.response?.data?.error || 'Failed to load Purchase Orders'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, [page, debouncedSearch, modeFilter]);

  useEffect(() => {
    const headers = companyId ? { 'x-company-id': companyId } : undefined;
    api.get('/masters/vendors', { params: { limit: 100 }, headers }).then((r) => setVendors(r.data.data || []));
    api.get('/masters/transporters', { params: { limit: 100 }, headers }).then((r) => setTransporters(r.data.data || []));
    api.get('/masters/materials', { params: { limit: 100 }, headers }).then((r) => setMaterials(r.data.data || []));
    api.get('/sales-orders', { params: { limit: 100 }, headers }).then((r) => setSalesOrders(r.data.data || []));
  }, [companyId]);

  const addItemRow = () => {
    setItems((prev) => [...prev, { materialId: '', unitId: '', qty: 10, rate: 0, gstPercent: 5 }]);
  };

  const removeItemRow = (idx: number) => {
    if (items.length <= 1) return;
    setItems((prev) => prev.filter((_, i) => i !== idx));
  };

  const updateItemRow = (idx: number, patch: Partial<PoLineItem>) => {
    setItems((prev) => prev.map((row, i) => (i === idx ? { ...row, ...patch } : row)));
  };

  const subtotal = items.reduce((s, it) => s + Number(it.qty || 0) * Number(it.rate || 0), 0);
  const gstTotal = items.reduce(
    (s, it) => s + (Number(it.qty || 0) * Number(it.rate || 0) * Number(it.gstPercent || 0)) / 100,
    0
  );
  const grandTotal = subtotal + gstTotal + Number(freightEstimate || 0);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post(
        '/purchase-orders',
        {
          companyId,
          procurementMode,
          vendorId,
          transporterId: transporterId || null,
          linkedSalesOrderId: linkedSalesOrderId || null,
          orderDate,
          vendorAddress,
          deliveryLocation,
          paymentTerms,
          billingTerms,
          freightEstimate: Number(freightEstimate),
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
      setItems([{ materialId: '', unitId: '', qty: 50, rate: 0, gstPercent: 5 }]);
      showToast('Purchase Order created and submitted for approval');
      load();
    } catch (err: any) {
      showToast(err.response?.data?.error || 'Failed to create PO', 'error');
    }
  };

  const handleApproval = async (id: string, action: 'APPROVE' | 'REJECT') => {
    const prevRows = rows;
    const nextStatus = action === 'APPROVE' ? 'APPROVED' : 'REJECTED';
    // Optimistic UI update
    setRows((cur) => cur.map((r) => (r.id === id ? { ...r, approvalStatus: nextStatus, status: nextStatus } : r)));
    try {
      await api.patch(`/purchase-orders/${id}/approval`, { action });
      showToast(`Purchase Order ${action === 'APPROVE' ? 'approved' : 'rejected'}`);
    } catch (err: any) {
      setRows(prevRows);
      showToast(err.response?.data?.error || 'Approval action failed', 'error');
    }
  };

  const handleAmendPrice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!amendPo) return;
    try {
      await api.patch(`/purchase-orders/${amendPo.id}/amend-price`, {
        rates: amendRates,
        reason: amendReason,
      });
      setAmendPo(null);
      showToast('Purchase price amended & team notified');
      load();
    } catch (err: any) {
      showToast(err.response?.data?.error || 'Failed to amend price', 'error');
    }
  };

  const columns = [
    {
      key: 'docNumber',
      header: 'PO Number',
      render: (r: any) => (
        <div>
          <div className="font-mono text-xs font-bold text-slate-900">{r.docNumber}</div>
          <div className="text-[11px] text-slate-500">{formatDateIN(r.orderDate)}</div>
        </div>
      ),
    },
    {
      key: 'mode',
      header: 'Workflow Mode',
      render: (r: any) => (
        <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
          {r.procurementMode === 'DIRECT_CRUSHER'
            ? 'Direct Crusher'
            : r.procurementMode === 'TRANSPORTER_SOURCED'
            ? 'Transporter-Sourced'
            : 'Other Supplier'}
        </span>
      ),
    },
    {
      key: 'vendor',
      header: 'Crusher / Vendor & Items',
      render: (r: any) => (
        <div>
          <div className="font-semibold text-slate-900">{r.vendor?.name}</div>
          <div className="text-xs text-slate-500">
            {(r.items || []).length} item(s)
            {r.transporter ? ` • Trn: ${r.transporter.name}` : ''}
          </div>
        </div>
      ),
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
          {!r.isInactive && hasPermission('po:approve') && (
            <button
              type="button"
              title="Amend Purchase Price"
              onClick={() => {
                setAmendPo(r);
                setAmendRates((r.items || []).map((it: any) => Number(it.rate)));
                setAmendReason('');
              }}
              className="p-1.5 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200"
            >
              <Edit3 className="w-3.5 h-3.5" />
            </button>
          )}
          {r.approvalStatus === 'PENDING_APPROVAL' && !r.isInactive && hasPermission('po:approve') && (
            <>
              <button
                type="button"
                title="Approve PO"
                onClick={() => handleApproval(r.id, 'APPROVE')}
                className="p-1.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200"
              >
                <CheckCircle className="w-4 h-4" />
              </button>
              <button
                type="button"
                title="Reject PO"
                onClick={() => handleApproval(r.id, 'REJECT')}
                className="p-1.5 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200"
              >
                <XCircle className="w-4 h-4" />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setViewPo(r)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 text-xs font-semibold"
            title="View PO Details"
          >
            <Eye className="w-3.5 h-3.5 text-slate-600" />
          </button>
          <a
            href={getDownloadUrl(`/purchase-orders/${r.id}/pdf`)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 text-xs font-semibold"
            title="View / Download PDF"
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
          <h1 className="text-xl font-bold text-slate-900">Purchase Orders</h1>
          <p className="text-xs text-slate-500">Multi-item POs, company selection, Direct Crusher &amp; Transporter-Sourced workflows</p>
        </div>
        {hasPermission('po:create') && (
          <div className="flex gap-2">
            <a
              href={getDownloadUrl('/purchase-orders/export/excel')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 shadow-sm"
            >
              <Download className="w-4 h-4" /> Excel
            </a>
            <button
              type="button"
              onClick={() => {
                setCompanyId(activeCompany?.id || companies[0]?.id || '');
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold shadow-sm"
            >
              <Plus className="w-4 h-4" />
              New Purchase Order
            </button>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <select
          value={modeFilter}
          onChange={(e) => { setModeFilter(e.target.value); setPage(1); }}
          className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium shadow-sm"
        >
          <option value="ALL">All Procurement Modes</option>
          <option value="DIRECT_CRUSHER">Direct Crusher Purchase</option>
          <option value="TRANSPORTER_SOURCED">Transporter-Sourced Purchase</option>
          <option value="FOR">FOR (Freight on Road)</option>
          <option value="OTHER_SUPPLIER">Other Supplier Purchase</option>
        </select>

        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            placeholder="Search PO or vendor..."
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 bg-white text-xs outline-none shadow-sm"
          />
        </div>
      </div>

      <DataTable
        columns={columns}
        data={rows}
        loading={loading}
        error={error}
        page={page}
        totalPages={meta.totalPages}
        total={meta.total}
        onPageChange={setPage}
      />

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Create Multi-Item Purchase Order" maxWidth="max-w-3xl">
        <form onSubmit={handleCreate} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-amber-50/60 p-3 rounded-xl border border-amber-200">
            <div>
              <label className="font-semibold text-slate-700">Company (Kis Company Se) *</label>
              <select
                required
                value={companyId}
                onChange={(e) => {
                  setCompanyId(e.target.value);
                  setVendorId('');
                  setTransporterId('');
                }}
                className="mt-1 w-full border border-slate-300 rounded-lg px-3 py-2 bg-white font-semibold"
              >
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>{c.code} — {c.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="font-semibold text-slate-700">Procurement Mode *</label>
              <select
                value={procurementMode}
                onChange={(e) => {
                  setProcurementMode(e.target.value);
                  setVendorId('');
                }}
                className="mt-1 w-full border border-slate-300 rounded-lg px-3 py-2 bg-white"
              >
                <option value="DIRECT_CRUSHER">Crusher (Direct Crusher Purchase)</option>
                <option value="TRANSPORTER_SOURCED">Transporter (Transporter-Sourced)</option>
                <option value="FOR">FOR (Freight on Road Supplier)</option>
              </select>
            </div>
            <div>
              <label className="font-semibold text-slate-700">PO Date *</label>
              <input
                type="date"
                required
                value={orderDate}
                onChange={(e) => setOrderDate(e.target.value)}
                className="mt-1 w-full border border-slate-300 rounded-lg px-3 py-2 bg-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="font-semibold text-slate-600">
                {procurementMode === 'DIRECT_CRUSHER' ? 'Crusher' : procurementMode === 'TRANSPORTER_SOURCED' ? 'Transporter' : 'FOR Supplier'} *
              </label>
              <select
                required
                value={vendorId}
                onChange={(e) => {
                  const v = vendors.find((x) => x.id === e.target.value);
                  setVendorId(e.target.value);
                  setVendorAddress(v?.address || '');
                  if (v?.paymentTerms) setPaymentTerms(v.paymentTerms);
                }}
                className="mt-1 w-full border border-slate-300 rounded-lg px-3 py-2"
              >
                <option value="">
                  Select {procurementMode === 'DIRECT_CRUSHER' ? 'Crusher' : procurementMode === 'TRANSPORTER_SOURCED' ? 'Transporter' : 'FOR'}
                </option>
                {vendors
                  .filter((v) =>
                    procurementMode === 'DIRECT_CRUSHER'
                      ? v.vendorType === 'CRUSHER'
                      : procurementMode === 'TRANSPORTER_SOURCED'
                      ? v.vendorType === 'TRANSPORTER'
                      : v.vendorType === 'FOR'
                  )
                  .map((v) => (
                    <option key={v.id} value={v.id}>{v.name} ({v.vendorType})</option>
                  ))}
              </select>
            </div>
            <div>
              <label className="font-semibold text-slate-600">
                Transporter {procurementMode === 'TRANSPORTER_SOURCED' ? '*' : '(Optional)'}
              </label>
              <select
                required={procurementMode === 'TRANSPORTER_SOURCED'}
                value={transporterId}
                onChange={(e) => setTransporterId(e.target.value)}
                className="mt-1 w-full border border-slate-300 rounded-lg px-3 py-2"
              >
                <option value="">Select Transporter</option>
                {transporters.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </div>
            <div>
              <label className="font-semibold text-slate-600">Linked Sales Order (Optional)</label>
              <select
                value={linkedSalesOrderId}
                onChange={(e) => setLinkedSalesOrderId(e.target.value)}
                className="mt-1 w-full border border-slate-300 rounded-lg px-3 py-2"
              >
                <option value="">None (Yard Stock)</option>
                {salesOrders.map((s) => <option key={s.id} value={s.id}>{s.docNumber} ({s.client?.name})</option>)}
              </select>
            </div>
          </div>

          {/* Multi-Item Builder */}
          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <div className="bg-slate-50 px-3 py-2 border-b border-slate-200 flex items-center justify-between">
              <span className="font-bold text-slate-800">Line Items ({items.length})</span>
              <button
                type="button"
                onClick={addItemRow}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 text-white font-semibold hover:bg-slate-800"
              >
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
                        const mat = materials.find((m) => m.id === e.target.value);
                        updateItemRow(idx, {
                          materialId: e.target.value,
                          unitId: mat?.unitId || '',
                          rate: Number(mat?.defaultPurchaseRate || 0),
                          gstPercent: Number(mat?.gstPercent || 5),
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
                    <input
                      type="number"
                      step="0.01"
                      required
                      value={it.qty}
                      onChange={(e) => updateItemRow(idx, { qty: Number(e.target.value) })}
                      className="mt-0.5 w-full border rounded-lg px-2 py-1.5 bg-white"
                    />
                  </div>
                  <div className="col-span-4 sm:col-span-2">
                    <label className="text-[11px] font-semibold text-slate-500">Rate (₹) *</label>
                    <input
                      type="number"
                      step="0.01"
                      required
                      value={it.rate}
                      onChange={(e) => updateItemRow(idx, { rate: Number(e.target.value) })}
                      className="mt-0.5 w-full border rounded-lg px-2 py-1.5 bg-white"
                    />
                  </div>
                  <div className="col-span-3 sm:col-span-2">
                    <label className="text-[11px] font-semibold text-slate-500">GST %</label>
                    <input
                      type="number"
                      step="0.5"
                      value={it.gstPercent}
                      onChange={(e) => updateItemRow(idx, { gstPercent: Number(e.target.value) })}
                      className="mt-0.5 w-full border rounded-lg px-2 py-1.5 bg-white"
                    />
                  </div>
                  <div className="col-span-1 sm:col-span-2 flex items-center justify-between gap-1">
                    <span className="text-[11px] font-bold text-slate-800 truncate">
                      {formatINR(it.qty * it.rate * (1 + it.gstPercent / 100))}
                    </span>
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-slate-600">Vendor / Crusher Address</label>
              <input value={vendorAddress} onChange={(e) => setVendorAddress(e.target.value)} placeholder="Crusher / Party Address" className="mt-1 w-full border rounded-lg px-3 py-2" />
            </div>
            <div>
              <label className="font-semibold text-slate-600">Delivery Location</label>
              <input value={deliveryLocation} onChange={(e) => setDeliveryLocation(e.target.value)} placeholder="Site / Yard" className="mt-1 w-full border rounded-lg px-3 py-2" />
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
              <label className="font-semibold text-slate-600">Freight Estimate (₹)</label>
              <input
                type="number"
                step="0.01"
                value={freightEstimate}
                onChange={(e) => setFreightEstimate(Number(e.target.value))}
                className="mt-1 w-full border rounded-lg px-3 py-2"
              />
            </div>
          </div>

          <div>
            <label className="font-semibold text-slate-600">Remarks</label>
            <input value={remarks} onChange={(e) => setRemarks(e.target.value)} className="mt-1 w-full border rounded-lg px-3 py-2" />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200">
            <div className="text-xs text-slate-600">
              Subtotal: <strong>{formatINR(subtotal)}</strong> • GST: <strong>{formatINR(gstTotal)}</strong> •{' '}
              <span className="text-sm font-extrabold text-slate-900">Grand Total: {formatINR(grandTotal)}</span>
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-lg border border-slate-300 font-semibold">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-amber-600 text-white font-semibold hover:bg-amber-700">Submit Purchase Order</button>
            </div>
          </div>
        </form>
      </Modal>

      <Modal open={!!viewPo} onClose={() => setViewPo(null)} title={`Purchase Order — ${viewPo?.docNumber || ''}`} maxWidth="max-w-2xl">
        {viewPo && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 bg-slate-50 p-3 rounded-xl border border-slate-200">
              <div><span className="text-slate-500">Vendor / Crusher:</span><div className="font-bold text-slate-900">{viewPo.vendor?.name}</div></div>
              <div><span className="text-slate-500">Mode:</span><div className="font-semibold">{viewPo.procurementMode}</div></div>
              <div><span className="text-slate-500">Status:</span><div className="mt-0.5"><StatusBadge status={viewPo.approvalStatus} /></div></div>
              <div><span className="text-slate-500">Order Date:</span><div className="font-semibold">{formatDateIN(viewPo.orderDate)}</div></div>
              <div><span className="text-slate-500">Transporter:</span><div className="font-semibold">{viewPo.transporter?.name || '-'}</div></div>
              <div><span className="text-slate-500">Freight Est.:</span><div className="font-semibold">{formatINR(viewPo.freightEstimate)}</div></div>
            </div>
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Material</th>
                    <th className="px-3 py-2 text-right">Qty</th>
                    <th className="px-3 py-2 text-right">Rate</th>
                    <th className="px-3 py-2 text-right">GST %</th>
                    <th className="px-3 py-2 text-right">Line Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(viewPo.items || []).map((it: any, idx: number) => (
                    <tr key={idx}>
                      <td className="px-3 py-2 font-medium">{it.material?.name} ({it.unit?.code})</td>
                      <td className="px-3 py-2 text-right">{Number(it.qty)}</td>
                      <td className="px-3 py-2 text-right">{formatINR(it.rate)}</td>
                      <td className="px-3 py-2 text-right">{Number(it.gstPercent)}%</td>
                      <td className="px-3 py-2 text-right font-bold">{formatINR(it.lineTotal)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex items-center justify-between pt-2 border-t">
              <div className="text-sm font-extrabold text-slate-900">Total: {formatINR(viewPo.totalAmount)}</div>
              <a href={getDownloadUrl(`/purchase-orders/${viewPo.id}/pdf`)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 text-white font-semibold">
                <FileText className="w-4 h-4" /> Open PDF
              </a>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={!!amendPo} onClose={() => setAmendPo(null)} title={`Amend Purchase Price — ${amendPo?.docNumber || ''}`}>
        {amendPo && (
          <form onSubmit={handleAmendPrice} className="space-y-3 text-xs">
            {(amendPo.items || []).map((it: any, idx: number) => (
              <div key={idx} className="grid grid-cols-2 gap-3 items-center bg-slate-50 p-2.5 rounded-lg border">
                <div className="font-semibold text-slate-800">{it.material?.name} ({Number(it.qty)} {it.unit?.code})</div>
                <div>
                  <label className="text-[11px] text-slate-500 font-semibold">New Rate (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={amendRates[idx] ?? 0}
                    onChange={(e) => {
                      const next = [...amendRates];
                      next[idx] = Number(e.target.value);
                      setAmendRates(next);
                    }}
                    className="mt-0.5 w-full border rounded-lg px-2.5 py-1.5 bg-white"
                  />
                </div>
              </div>
            ))}
            <div>
              <label className="font-semibold text-slate-600">Amendment Reason</label>
              <input required value={amendReason} onChange={(e) => setAmendReason(e.target.value)} placeholder="Market rate revision" className="mt-1 w-full border rounded-lg px-3 py-2" />
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t">
              <button type="button" onClick={() => setAmendPo(null)} className="px-4 py-2 rounded-lg border font-semibold">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 text-white font-semibold">Save Amended Price</button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
