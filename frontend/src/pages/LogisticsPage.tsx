import React, { useEffect, useState } from 'react';
import { CheckCircle2, ClipboardCheck, Clock, Plus, Upload } from 'lucide-react';
import { api } from '../lib/api';
import { formatDateIN, formatINR, todayISO } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { DataTable } from '../components/ui/DataTable';
import { Modal } from '../components/ui/Modal';
import { StatusBadge } from '../components/ui/StatusBadge';

export function LogisticsPage() {
  const { companies, activeCompany } = useAuth();
  const { showToast } = useToast();
  const [tab, setTab] = useState<'plans' | 'dispatches' | 'board'>('board');
  const [dash, setDash] = useState<any>({});
  const [plans, setPlans] = useState<any[]>([]);
  const [dispatches, setDispatches] = useState<any[]>([]);
  const [pos, setPos] = useState<any[]>([]);
  const [sos, setSos] = useState<any[]>([]);
  const [vendors, setVendors] = useState<any[]>([]);
  const [materials, setMaterials] = useState<any[]>([]);
  const [transporters, setTransporters] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [planModal, setPlanModal] = useState(false);
  const [dispModal, setDispModal] = useState(false);
  const [trackDispatch, setTrackDispatch] = useState<any>(null);
  const [grnModalDispatch, setGrnModalDispatch] = useState<any>(null);
  const [grnForm, setGrnForm] = useState({
    companyId: activeCompany?.id || '',
    vendorId: '',
    materialId: '',
    unitId: '',
    challanQty: 18,
    weighbridgeGross: 28,
    weighbridgeTare: 10,
    rate: 680,
    freightAmount: 3240,
  });

  const [planForm, setPlanForm] = useState({
    procurementMode: 'DIRECT_CRUSHER',
    purchaseOrderId: '',
    salesOrderId: '',
    transporterId: '',
    sourceLocation: '',
    destinationLocation: '',
    plannedDate: todayISO(),
    plannedQty: 50,
    freightRatePerMt: 180,
  });

  const [dispForm, setDispForm] = useState({
    logisticsPlanId: '',
    transporterId: '',
    vehicleNo: '',
    vehicleType: '16T Hyva Tipper',
    driverName: '',
    driverPhone: '',
    lrNumber: '',
    ewayBillNo: '',
    dispatchDate: todayISO(),
    loadedWeight: 18,
    freightRate: 180,
  });

  const load = () => {
    setLoading(true);
    Promise.all([
      api.get('/logistics/dashboard'),
      api.get('/logistics/plans', { params: { limit: 50 } }),
      api.get('/logistics/dispatches', { params: { limit: 50 } }),
    ])
      .then(([dDash, pRes, dRes]) => {
        setDash(dDash.data.data || {});
        setPlans(pRes.data.data || []);
        setDispatches(dRes.data.data || []);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
    api.get('/purchase-orders', { params: { limit: 50 } }).then((r) => setPos(r.data.data || []));
    api.get('/sales-orders', { params: { limit: 50 } }).then((r) => setSos(r.data.data || []));
    api.get('/masters/vendors', { params: { limit: 100 } }).then((r) => setVendors(r.data.data || []));
    api.get('/masters/materials', { params: { limit: 100 } }).then((r) => setMaterials(r.data.data || []));
    api.get('/masters/transporters', { params: { limit: 100 } }).then((r) => setTransporters(r.data.data || []));
  }, []);

  const createPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/logistics/plans', {
        ...planForm,
        purchaseOrderId: planForm.purchaseOrderId || null,
        salesOrderId: planForm.salesOrderId || null,
        transporterId: planForm.transporterId || null,
        plannedQty: Number(planForm.plannedQty),
        freightRatePerMt: Number(planForm.freightRatePerMt),
      });
      setPlanModal(false);
      load();
    } catch (err: any) {
      alert(err.response?.data?.error || 'Failed to create plan');
    }
  };

  const createDispatch = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/logistics/dispatches', {
        ...dispForm,
        transporterId: dispForm.transporterId || null,
        loadedWeight: Number(dispForm.loadedWeight),
        freightRate: Number(dispForm.freightRate),
      });
      setDispModal(false);
      load();
    } catch (err: any) {
      alert(err.response?.data?.error || 'Failed to create dispatch');
    }
  };

  const updateDispatchStatus = async (id: string, status: string) => {
    const prev = dispatches;
    setDispatches((cur) => cur.map((d) => (d.id === id ? { ...d, status } : d)));
    try {
      await api.patch(`/logistics/dispatches/${id}`, { status });
      showToast(`Trip status updated to ${status}`);
      load();
    } catch (err: any) {
      setDispatches(prev);
      showToast(err.response?.data?.error || 'Failed to update status', 'error');
    }
  };

  const uploadStageDoc = async (id: string, docType: 'LOADING_DOC' | 'DELIVERY_DOC', file: File) => {
    await api.post(`/logistics/dispatches/${id}/upload-doc`, { docType, fileName: file.name });
    showToast(`${docType === 'LOADING_DOC' ? 'Loading' : 'Delivery'} document uploaded`);
    load();
  };

  const createGrnFromTrip = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!grnModalDispatch) return;
    try {
      const wbNet = Math.max(0, grnForm.weighbridgeGross - grnForm.weighbridgeTare);
      await api.post(
        '/grns',
        {
          grnType: 'MATERIAL',
          procurementMode: 'DIRECT_CRUSHER',
          dispatchId: grnModalDispatch.id,
          vendorId: grnForm.vendorId || null,
          transporterId: grnModalDispatch.transporter?.id || null,
          grnDate: todayISO(),
          challanQty: Number(grnForm.challanQty),
          weighbridgeGross: Number(grnForm.weighbridgeGross),
          weighbridgeTare: Number(grnForm.weighbridgeTare),
          freightAmount: Number(grnForm.freightAmount),
          items: grnForm.materialId
            ? [{ materialId: grnForm.materialId, unitId: grnForm.unitId, orderedQty: grnForm.challanQty, challanQty: grnForm.challanQty, receivedQty: wbNet, rate: grnForm.rate, gstPercent: 5 }]
            : [],
        },
        { headers: grnForm.companyId ? { 'x-company-id': grnForm.companyId } : undefined }
      );
      setGrnModalDispatch(null);
      showToast('Unverified GRN created from trip & sent to Accounts queue');
      load();
    } catch (err: any) {
      showToast(err.response?.data?.error || 'Failed to create GRN', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Logistics Planner &amp; Vehicle Planning</h1>
          <p className="text-xs text-slate-500">Route planning, external transporter hiring, vehicle assignment &amp; weighbridge slips</p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => setPlanModal(true)} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold">
            <Plus className="w-4 h-4" /> New Logistics Plan
          </button>
          <button type="button" onClick={() => setDispModal(true)} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-amber-600 text-white text-xs font-semibold">
            <Plus className="w-4 h-4" /> Assign Vehicle
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 text-xs">
        {[
          { label: 'Awaiting Plan', val: dash.ordersAwaitingPlanning || 0, cls: 'text-amber-700 bg-amber-50' },
          { label: 'Vehicle Req.', val: dash.vehicleRequired || 0, cls: 'text-rose-700 bg-rose-50' },
          { label: 'Assigned', val: dash.vehicleAssigned || 0, cls: 'text-blue-700 bg-blue-50' },
          { label: 'At Crusher/Load', val: dash.loadingPending || 0, cls: 'text-indigo-700 bg-indigo-50' },
          { label: 'In Transit', val: dash.inTransit || 0, cls: 'text-cyan-700 bg-cyan-50' },
          { label: 'Delivered', val: dash.delivered || 0, cls: 'text-emerald-700 bg-emerald-50' },
          { label: 'GRN Verify Pend.', val: (dash.unverifiedMaterialGrns || 0) + (dash.unverifiedServiceGrns || 0), cls: 'text-purple-700 bg-purple-50' },
        ].map((s) => (
          <div key={s.label} className={`rounded-xl border border-slate-200 p-3 ${s.cls}`}>
            <div className="text-lg font-extrabold">{s.val}</div>
            <div className="font-semibold opacity-80">{s.label}</div>
          </div>
        ))}
      </div>

      <div className="flex gap-1.5 bg-white p-1 rounded-xl border border-slate-200 w-fit">
        <button type="button" onClick={() => setTab('board')} className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${tab === 'board' ? 'bg-slate-900 text-white' : 'text-slate-600'}`}>
          Planner Board
        </button>
        <button type="button" onClick={() => setTab('plans')} className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${tab === 'plans' ? 'bg-slate-900 text-white' : 'text-slate-600'}`}>
          Logistics Plans ({plans.length})
        </button>
        <button type="button" onClick={() => setTab('dispatches')} className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${tab === 'dispatches' ? 'bg-slate-900 text-white' : 'text-slate-600'}`}>
          Vehicle Dispatches ({dispatches.length})
        </button>
      </div>

      {tab === 'board' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { title: 'Planned / Assigned', statuses: ['PENDING', 'PLANNED', 'ASSIGNED'] },
            { title: 'At Crusher / Loading', statuses: ['AT_CRUSHER', 'LOADING', 'LOADED'] },
            { title: 'In Transit', statuses: ['IN_TRANSIT', 'REACHED_DESTINATION'] },
            { title: 'Delivered / Completed', statuses: ['DELIVERED', 'COMPLETED'] },
          ].map((col) => {
            const cards = dispatches.filter((d) => col.statuses.includes(d.status));
            return (
              <div key={col.title} className="bg-white rounded-xl border border-slate-200 p-3 space-y-2.5">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <span className="text-xs font-bold text-slate-800">{col.title}</span>
                  <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">{cards.length}</span>
                </div>
                {cards.length === 0 ? (
                  <p className="text-xs text-slate-400 py-4 text-center">No trips</p>
                ) : (
                  cards.map((d) => (
                    <div key={d.id} className="rounded-lg border border-slate-200 p-2.5 bg-slate-50/70 space-y-1 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-mono font-bold text-slate-900">{d.docNumber}</span>
                        <StatusBadge status={d.cycleCompleted || d.status === 'COMPLETED' ? 'COMPLETED' : d.status} />
                      </div>
                      <div className="font-semibold text-slate-800">{d.vehicle?.registrationNo} • {d.driverName}</div>
                      <div className="text-slate-500">{Number(d.loadedWeight)} MT • {formatINR(d.freightAmount)}</div>
                      <div className="flex flex-wrap gap-1 pt-1">
                        {d.loadingDocName && <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 text-[10px] font-semibold">Load Doc ✓</span>}
                        {d.deliveryDocName && <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 text-[10px] font-semibold">Deliv Doc ✓</span>}
                      </div>
                    </div>
                  ))
                )}
              </div>
            );
          })}
        </div>
      ) : tab === 'plans' ? (
        <DataTable
          loading={loading}
          data={plans}
          columns={[
            { key: 'doc', header: 'Plan No', render: (r: any) => <div><div className="font-mono text-xs font-bold">{r.docNumber}</div><div className="text-[11px] text-slate-500">{formatDateIN(r.plannedDate)}</div></div> },
            { key: 'mode', header: 'Mode', render: (r: any) => <span className="text-xs font-medium">{r.procurementMode}</span> },
            { key: 'route', header: 'Route', render: (r: any) => <div className="text-xs"><div className="font-medium">{r.sourceLocation}</div><div className="text-slate-500">→ {r.destinationLocation}</div></div> },
            { key: 'qty', header: 'Planned Qty', align: 'right', render: (r: any) => `${Number(r.plannedQty)} MT` },
            { key: 'freight', header: 'Est. Freight', align: 'right', render: (r: any) => formatINR(r.estimatedFreight) },
            { key: 'trn', header: 'Transporter', render: (r: any) => r.transporter?.name || '-' },
          ]}
        />
      ) : (
        <DataTable
          loading={loading}
          data={dispatches}
          columns={[
            { key: 'doc', header: 'Dispatch No', render: (r: any) => <div><div className="font-mono text-xs font-bold">{r.docNumber}</div><div className="text-[11px] text-slate-500">{formatDateIN(r.dispatchDate)}</div></div> },
            { key: 'veh', header: 'Vehicle & Driver', render: (r: any) => <div><div className="font-mono font-bold text-xs">{r.vehicleNo || r.vehicle?.registrationNo}</div><div className="text-xs text-slate-500">{r.driverName} {r.driverPhone ? `(${r.driverPhone})` : ''}</div></div> },
            { key: 'lr', header: 'LR / E-Way Bill', render: (r: any) => <div className="text-xs">{r.lrNumber || '-'}<div className="text-slate-400">{r.ewayBillNo || ''}</div></div> },
            { key: 'wt', header: 'Loaded Wt', align: 'right', render: (r: any) => `${Number(r.loadedWeight)} MT` },
            { key: 'fr', header: 'Freight', align: 'right', render: (r: any) => formatINR(r.freightAmount) },
            { key: 'st', header: 'Cycle Status', render: (r: any) => (
              <div className="space-y-1">
                <StatusBadge status={r.status} />
                {(r.cycleCompleted || r.status === 'DELIVERED' || r.status === 'COMPLETED') && (
                  <div className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700"><CheckCircle2 className="w-3 h-3" /> Completed Cycle</div>
                )}
              </div>
            ) },
            {
              key: 'act',
              header: 'Docs & GRN',
              align: 'right',
              render: (r: any) => (
                <div className="flex flex-wrap items-center justify-end gap-1.5">
                  <select
                    value={r.status}
                    onChange={(e) => updateDispatchStatus(r.id, e.target.value)}
                    className="border rounded px-2 py-1 text-xs bg-white"
                  >
                    <option value="PENDING">PENDING</option>
                    <option value="PLANNED">PLANNED</option>
                    <option value="ASSIGNED">ASSIGNED</option>
                    <option value="AT_CRUSHER">AT CRUSHER</option>
                    <option value="LOADING">LOADING</option>
                    <option value="LOADED">LOADED</option>
                    <option value="IN_TRANSIT">IN TRANSIT</option>
                    <option value="REACHED_DESTINATION">REACHED DEST.</option>
                    <option value="DELIVERED">DELIVERED</option>
                    <option value="COMPLETED">COMPLETED</option>
                  </select>
                  <label className="px-2 py-1 rounded border border-blue-200 bg-blue-50 text-blue-700 text-[11px] font-semibold cursor-pointer hover:bg-blue-100 inline-flex items-center gap-1" title="Upload Loading Doc (Crusher Pickup)">
                    <Upload className="w-3 h-3" /> Load
                    <input type="file" className="hidden" onChange={(e) => e.target.files?.[0] && uploadStageDoc(r.id, 'LOADING_DOC', e.target.files[0])} />
                  </label>
                  <label className="px-2 py-1 rounded border border-emerald-200 bg-emerald-50 text-emerald-700 text-[11px] font-semibold cursor-pointer hover:bg-emerald-100 inline-flex items-center gap-1" title="Upload Delivery Doc (Buyer Site)">
                    <Upload className="w-3 h-3" /> Deliv
                    <input type="file" className="hidden" onChange={(e) => e.target.files?.[0] && uploadStageDoc(r.id, 'DELIVERY_DOC', e.target.files[0])} />
                  </label>
                  <button
                    type="button"
                    onClick={() => setTrackDispatch(r)}
                    className="px-2 py-1 rounded border border-slate-300 bg-white text-slate-700 text-[11px] font-semibold hover:bg-slate-100 inline-flex items-center gap-1"
                    title="View Trip Timeline"
                  >
                    <Clock className="w-3 h-3 text-blue-600" /> Track
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setGrnForm({
                        companyId: activeCompany?.id || '',
                        vendorId: vendors[0]?.id || '',
                        materialId: materials[0]?.id || '',
                        unitId: materials[0]?.unitId || '',
                        challanQty: Number(r.loadedWeight || 18),
                        weighbridgeGross: Number(r.loadedWeight || 18) + 10,
                        weighbridgeTare: 10,
                        rate: Number(materials[0]?.defaultPurchaseRate || 680),
                        freightAmount: Number(r.freightAmount || 0),
                      });
                      setGrnModalDispatch(r);
                    }}
                    className="px-2 py-1 rounded bg-slate-900 text-white text-[11px] font-semibold hover:bg-blue-600 inline-flex items-center gap-1"
                  >
                    <ClipboardCheck className="w-3 h-3" /> GRN
                  </button>
                </div>
              ),
            },
          ]}
        />
      )}

      <Modal open={planModal} onClose={() => setPlanModal(false)} title="Create Logistics Plan">
        <form onSubmit={createPlan} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-slate-600">Workflow Mode *</label>
              <select value={planForm.procurementMode} onChange={(e) => setPlanForm({ ...planForm, procurementMode: e.target.value })} className="mt-1 w-full border rounded-lg px-3 py-2">
                <option value="DIRECT_CRUSHER">Direct Crusher</option>
                <option value="TRANSPORTER_SOURCED">Transporter-Sourced</option>
              </select>
            </div>
            <div>
              <label className="font-semibold text-slate-600">Planned Date *</label>
              <input type="date" required value={planForm.plannedDate} onChange={(e) => setPlanForm({ ...planForm, plannedDate: e.target.value })} className="mt-1 w-full border rounded-lg px-3 py-2" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-slate-600">Link Purchase Order</label>
              <select value={planForm.purchaseOrderId} onChange={(e) => setPlanForm({ ...planForm, purchaseOrderId: e.target.value })} className="mt-1 w-full border rounded-lg px-3 py-2">
                <option value="">None</option>
                {pos.map((p) => <option key={p.id} value={p.id}>{p.docNumber} ({p.vendor?.name})</option>)}
              </select>
            </div>
            <div>
              <label className="font-semibold text-slate-600">Link Sales Order</label>
              <select value={planForm.salesOrderId} onChange={(e) => setPlanForm({ ...planForm, salesOrderId: e.target.value })} className="mt-1 w-full border rounded-lg px-3 py-2">
                <option value="">None</option>
                {sos.map((s) => <option key={s.id} value={s.id}>{s.docNumber} ({s.client?.name})</option>)}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-slate-600">Source (Crusher / Yard) *</label>
              <input required value={planForm.sourceLocation} onChange={(e) => setPlanForm({ ...planForm, sourceLocation: e.target.value })} className="mt-1 w-full border rounded-lg px-3 py-2" />
            </div>
            <div>
              <label className="font-semibold text-slate-600">Destination (Buyer Site) *</label>
              <input required value={planForm.destinationLocation} onChange={(e) => setPlanForm({ ...planForm, destinationLocation: e.target.value })} className="mt-1 w-full border rounded-lg px-3 py-2" />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="font-semibold text-slate-600">Transporter</label>
              <select value={planForm.transporterId} onChange={(e) => setPlanForm({ ...planForm, transporterId: e.target.value })} className="mt-1 w-full border rounded-lg px-3 py-2">
                <option value="">Select</option>
                {transporters.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </div>
            <div>
              <label className="font-semibold text-slate-600">Planned Qty (MT) *</label>
              <input type="number" step="0.01" required value={planForm.plannedQty} onChange={(e) => setPlanForm({ ...planForm, plannedQty: Number(e.target.value) })} className="mt-1 w-full border rounded-lg px-3 py-2" />
            </div>
            <div>
              <label className="font-semibold text-slate-600">Freight / MT (INR)</label>
              <input type="number" step="0.01" value={planForm.freightRatePerMt} onChange={(e) => setPlanForm({ ...planForm, freightRatePerMt: Number(e.target.value) })} className="mt-1 w-full border rounded-lg px-3 py-2" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t">
            <button type="button" onClick={() => setPlanModal(false)} className="px-4 py-2 rounded-lg border font-semibold">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-slate-900 text-white font-semibold">Save Plan</button>
          </div>
        </form>
      </Modal>

      <Modal open={dispModal} onClose={() => setDispModal(false)} title="Plan Vehicle & Driver (Manual Entry)">
        <form onSubmit={createDispatch} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-slate-600">Logistics Plan *</label>
              <select required value={dispForm.logisticsPlanId} onChange={(e) => setDispForm({ ...dispForm, logisticsPlanId: e.target.value })} className="mt-1 w-full border rounded-lg px-3 py-2">
                <option value="">Select Plan</option>
                {plans.map((p) => <option key={p.id} value={p.id}>{p.docNumber} ({p.sourceLocation} → {p.destinationLocation})</option>)}
              </select>
            </div>
            <div>
              <label className="font-semibold text-slate-600">Transporter (Optional)</label>
              <select value={dispForm.transporterId} onChange={(e) => setDispForm({ ...dispForm, transporterId: e.target.value })} className="mt-1 w-full border rounded-lg px-3 py-2">
                <option value="">Select Transporter</option>
                {transporters.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-slate-600">Vehicle Number (Manual) *</label>
              <input required value={dispForm.vehicleNo} onChange={(e) => setDispForm({ ...dispForm, vehicleNo: e.target.value.toUpperCase() })} placeholder="MH-12-TR-4490" className="mt-1 w-full border rounded-lg px-3 py-2 font-mono font-bold uppercase" />
            </div>
            <div>
              <label className="font-semibold text-slate-600">Vehicle Type</label>
              <input value={dispForm.vehicleType} onChange={(e) => setDispForm({ ...dispForm, vehicleType: e.target.value })} placeholder="16T Hyva / 12-Wheeler" className="mt-1 w-full border rounded-lg px-3 py-2" />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="font-semibold text-slate-600">Driver Name (Manual) *</label>
              <input required value={dispForm.driverName} onChange={(e) => setDispForm({ ...dispForm, driverName: e.target.value })} className="mt-1 w-full border rounded-lg px-3 py-2" />
            </div>
            <div>
              <label className="font-semibold text-slate-600">Driver Mobile</label>
              <input value={dispForm.driverPhone} onChange={(e) => setDispForm({ ...dispForm, driverPhone: e.target.value })} className="mt-1 w-full border rounded-lg px-3 py-2" />
            </div>
            <div>
              <label className="font-semibold text-slate-600">Dispatch Date *</label>
              <input type="date" required value={dispForm.dispatchDate} onChange={(e) => setDispForm({ ...dispForm, dispatchDate: e.target.value })} className="mt-1 w-full border rounded-lg px-3 py-2" />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="font-semibold text-slate-600">Loaded Wt (MT)</label>
              <input type="number" step="0.01" value={dispForm.loadedWeight} onChange={(e) => setDispForm({ ...dispForm, loadedWeight: Number(e.target.value) })} className="mt-1 w-full border rounded-lg px-3 py-2" />
            </div>
            <div>
              <label className="font-semibold text-slate-600">Freight Rate (INR)</label>
              <input type="number" step="0.01" value={dispForm.freightRate} onChange={(e) => setDispForm({ ...dispForm, freightRate: Number(e.target.value) })} className="mt-1 w-full border rounded-lg px-3 py-2" />
            </div>
            <div>
              <label className="font-semibold text-slate-600">LR Number</label>
              <input value={dispForm.lrNumber} onChange={(e) => setDispForm({ ...dispForm, lrNumber: e.target.value })} className="mt-1 w-full border rounded-lg px-3 py-2" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t">
            <button type="button" onClick={() => setDispModal(false)} className="px-4 py-2 rounded-lg border font-semibold">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-amber-600 text-white font-semibold">Dispatch Vehicle</button>
          </div>
        </form>
      </Modal>

      <Modal open={!!grnModalDispatch} onClose={() => setGrnModalDispatch(null)} title={`Create GRN for Vehicle ${grnModalDispatch?.vehicle?.registrationNo || ''}`}>
        {grnModalDispatch && (
          <form onSubmit={createGrnFromTrip} className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3 bg-blue-50/70 p-3 rounded-xl border border-blue-200">
              <div>
                <label className="font-semibold text-slate-700">Purchase Company *</label>
                <select value={grnForm.companyId} onChange={(e) => setGrnForm({ ...grnForm, companyId: e.target.value })} className="mt-1 w-full border rounded-lg px-2.5 py-1.5 bg-white">
                  {companies.map((c) => <option key={c.id} value={c.id}>{c.code} — {c.name}</option>)}
                </select>
              </div>
              <div>
                <label className="font-semibold text-slate-700">Purchase Party (Crusher/Vendor) *</label>
                <select required value={grnForm.vendorId} onChange={(e) => setGrnForm({ ...grnForm, vendorId: e.target.value })} className="mt-1 w-full border rounded-lg px-2.5 py-1.5 bg-white">
                  {vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-semibold text-slate-600">Item / Material *</label>
                <select required value={grnForm.materialId} onChange={(e) => {
                  const m = materials.find((x) => x.id === e.target.value);
                  setGrnForm({ ...grnForm, materialId: e.target.value, unitId: m?.unitId || '', rate: Number(m?.defaultPurchaseRate || 0) });
                }} className="mt-1 w-full border rounded-lg px-3 py-2">
                  {materials.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                </select>
              </div>
              <div>
                <label className="font-semibold text-slate-600">Vehicle No</label>
                <input disabled value={grnModalDispatch.vehicle?.registrationNo || ''} className="mt-1 w-full border rounded-lg px-3 py-2 bg-slate-100 font-mono font-bold" />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="font-semibold text-slate-600">Challan Qty</label>
                <input type="number" step="0.01" value={grnForm.challanQty} onChange={(e) => setGrnForm({ ...grnForm, challanQty: Number(e.target.value) })} className="mt-1 w-full border rounded-lg px-3 py-2" />
              </div>
              <div>
                <label className="font-semibold text-slate-600">WB Gross</label>
                <input type="number" step="0.01" value={grnForm.weighbridgeGross} onChange={(e) => setGrnForm({ ...grnForm, weighbridgeGross: Number(e.target.value) })} className="mt-1 w-full border rounded-lg px-3 py-2" />
              </div>
              <div>
                <label className="font-semibold text-slate-600">WB Tare</label>
                <input type="number" step="0.01" value={grnForm.weighbridgeTare} onChange={(e) => setGrnForm({ ...grnForm, weighbridgeTare: Number(e.target.value) })} className="mt-1 w-full border rounded-lg px-3 py-2" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t">
              <button type="button" onClick={() => setGrnModalDispatch(null)} className="px-4 py-2 rounded-lg border font-semibold">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 text-white font-semibold">Create Unverified GRN</button>
            </div>
          </form>
        )}
      </Modal>

      <Modal open={!!trackDispatch} onClose={() => setTrackDispatch(null)} title={`Trip Tracking — ${trackDispatch?.docNumber || ''}`}>
        {trackDispatch && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 bg-slate-50 p-3 rounded-xl border border-slate-200">
              <div><span className="text-slate-500">Vehicle No:</span><div className="font-mono font-bold text-slate-900">{trackDispatch.vehicleNo || trackDispatch.vehicle?.registrationNo}</div></div>
              <div><span className="text-slate-500">Driver:</span><div className="font-semibold">{trackDispatch.driverName}</div></div>
              <div><span className="text-slate-500">Current State:</span><div className="mt-0.5"><StatusBadge status={trackDispatch.status} /></div></div>
              <div><span className="text-slate-500">Loading Doc:</span><div className="font-semibold text-blue-700">{trackDispatch.loadingDocName || 'Pending'}</div></div>
              <div><span className="text-slate-500">Buyer Receiving Doc:</span><div className={`font-semibold ${trackDispatch.deliveryDocName ? 'text-emerald-700' : 'text-amber-700'}`}>{trackDispatch.deliveryDocName || 'Not Uploaded (In Transit)'}</div></div>
            </div>

            <div className="space-y-3 pl-3 border-l-2 border-blue-200">
              {(trackDispatch.trackingHistory || []).map((ev: any, idx: number) => (
                <div key={idx} className="relative pl-4">
                  <div className="w-2.5 h-2.5 rounded-full bg-blue-600 absolute -left-[21px] top-1 ring-4 ring-white" />
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900">{ev.status}</span>
                    <span className="text-[11px] text-slate-500">{new Date(ev.at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}</span>
                  </div>
                  <div className="text-slate-600 mt-0.5">{ev.note}</div>
                </div>
              ))}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
