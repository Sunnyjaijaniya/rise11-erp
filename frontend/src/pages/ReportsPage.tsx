import { useEffect, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api, getDownloadUrl } from '../lib/api';
import { formatDateIN, formatINR } from '../lib/format';
import { DataTable } from '../components/ui/DataTable';
import { StatusBadge } from '../components/ui/StatusBadge';

type ReportTab = 'purchase' | 'sales' | 'management' | 'stock';

export function ReportsPage() {
  const [tab, setTab] = useState<ReportTab>('purchase');
  const [analytics, setAnalytics] = useState<any>(null);
  const [balances, setBalances] = useState<{ receivables: any[]; payables: any[] }>({ receivables: [], payables: [] });
  const [stockLedger, setStockLedger] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      api.get('/reports/analytics'),
      api.get('/accounting/balances'),
      api.get('/reports/stock-ledger', { params: { limit: 30 } }),
    ])
      .then(([a, b, s]) => {
        setAnalytics(a.data.data);
        setBalances(b.data.data || { receivables: [], payables: [] });
        setStockLedger(s.data.data || []);
      })
      .finally(() => setLoading(false));
  }, []);

  const p = analytics?.purchase || {};
  const s = analytics?.sales || {};
  const m = analytics?.management || {};

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Analytics &amp; Management Reports</h1>
          <p className="text-xs text-slate-500">Purchase, Sales Order, Management, Ageing, Unverified GRN, In-Transit &amp; Qty Tolerance Reports</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50"
          >
            <Printer className="w-4 h-4" /> Print
          </button>
          <a href={getDownloadUrl('/reports/export/register.xlsx')} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 shadow-sm">
            <Download className="w-4 h-4" /> GRN Register (.xlsx)
          </a>
          <a href={getDownloadUrl('/reports/export/stock-ledger.xlsx')} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50">
            <Download className="w-4 h-4" /> Stock Ledger (.xlsx)
          </a>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5 bg-white p-1.5 rounded-2xl border border-slate-200 w-fit shadow-sm">
        {[
          { id: 'purchase', label: 'Purchase Reports' },
          { id: 'sales', label: 'Sales Order Reports' },
          { id: 'management', label: 'Management & Variation' },
          { id: 'stock', label: 'Stock Ledger' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as ReportTab)}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-all ${
              tab === t.id ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: PURCHASE REPORTS */}
      {tab === 'purchase' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
              <div className="text-[11px] font-bold uppercase text-slate-500">Active Purchase Orders</div>
              <div className="text-2xl font-extrabold text-blue-700 mt-1">{(p.activePos || []).length}</div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
              <div className="text-[11px] font-bold uppercase text-slate-500">Inactive / Superseded POs</div>
              <div className="text-2xl font-extrabold text-rose-600 mt-1">{(p.inactivePos || []).length}</div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
              <div className="text-[11px] font-bold uppercase text-slate-500">Top Vendor</div>
              <div className="text-sm font-extrabold text-slate-900 mt-1 truncate">{p.topVendors?.[0]?.name || '-'}</div>
              <div className="text-xs text-slate-500">{formatINR(p.topVendors?.[0]?.totalAmount || 0)}</div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
              <div className="text-[11px] font-bold uppercase text-slate-500">Top Item</div>
              <div className="text-sm font-extrabold text-slate-900 mt-1 truncate">{p.topItems?.[0]?.name || '-'}</div>
              <div className="text-xs text-slate-500">Avg: {formatINR(p.topItems?.[0]?.avgPurchasePrice || 0)}</div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div>
              <h2 className="text-sm font-bold text-slate-800 mb-2">Top Vendors</h2>
              <DataTable
                loading={loading}
                data={p.topVendors || []}
                columns={[
                  { key: 'name', header: 'Vendor / Crusher', render: (r: any) => <span className="font-semibold">{r.name}</span> },
                  { key: 'cnt', header: 'PO Count', align: 'right', render: (r: any) => r.count },
                  { key: 'val', header: 'Total PO Value', align: 'right', render: (r: any) => <span className="font-bold">{formatINR(r.totalAmount)}</span> },
                ]}
              />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-800 mb-2">Top Items &amp; Average Purchase Price</h2>
              <DataTable
                loading={loading}
                data={p.topItems || []}
                columns={[
                  { key: 'name', header: 'Material', render: (r: any) => <span className="font-semibold">{r.name}</span> },
                  { key: 'qty', header: 'Ordered Qty', align: 'right', render: (r: any) => `${r.qty} ${r.unit}` },
                  { key: 'avg', header: 'Avg Purchase Price', align: 'right', render: (r: any) => <span className="font-bold text-blue-700">{formatINR(r.avgPurchasePrice)}</span> },
                ]}
              />
            </div>
          </div>

          <div>
            <h2 className="text-sm font-bold text-slate-800 mb-2">PO Bill Rate Comparison &amp; Inactive POs</h2>
            <DataTable
              loading={loading}
              data={p.poBillRates || []}
              columns={[
                { key: 'grn', header: 'GRN No', render: (r: any) => <span className="font-mono text-xs font-bold">{r.grnNo}</span> },
                { key: 'v', header: 'Vendor', render: (r: any) => r.vendor },
                { key: 'm', header: 'Material', render: (r: any) => r.material },
                { key: 'po', header: 'PO Rate', align: 'right', render: (r: any) => formatINR(r.poRate) },
                { key: 'bill', header: 'Billed Rate', align: 'right', render: (r: any) => <span className="font-bold">{formatINR(r.billedRate)}</span> },
                { key: 'net', header: 'Net Payable', align: 'right', render: (r: any) => formatINR(r.netPayable) },
              ]}
            />
          </div>
        </div>
      )}

      {/* TAB 2: SALES ORDER REPORTS */}
      {tab === 'sales' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
              <div className="text-[11px] font-bold uppercase text-slate-500">Total Sales Orders</div>
              <div className="text-2xl font-extrabold text-slate-900 mt-1">{s.totalSalesOrders || 0}</div>
              <div className="text-xs text-emerald-700 font-semibold">{formatINR(s.totalSalesValue || 0)}</div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
              <div className="text-[11px] font-bold uppercase text-slate-500">Inactive / Expired SOs</div>
              <div className="text-2xl font-extrabold text-rose-600 mt-1">{(s.inactiveSos || []).length}</div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
              <div className="text-[11px] font-bold uppercase text-slate-500">Pending Sales Orders</div>
              <div className="text-2xl font-extrabold text-amber-600 mt-1">{(s.pendingSos || []).length}</div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
              <div className="text-[11px] font-bold uppercase text-slate-500">Order Capture vs PO Issued</div>
              <div className="text-xs font-bold text-slate-800 mt-1">SO: {formatINR(s.orderVsPo?.salesOrderValue || 0)}</div>
              <div className="text-xs font-bold text-blue-700">PO: {formatINR(s.orderVsPo?.purchaseOrderValue || 0)}</div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
              <h2 className="text-sm font-bold text-slate-800 mb-3">Sales Person-Wise Sales &amp; Orders</h2>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={s.salesPersonWise || []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="salesPerson" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(v: any) => formatINR(v)} />
                    <Legend />
                    <Bar dataKey="totalValue" name="Sales Value (₹)" fill="#2563eb" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div>
              <h2 className="text-sm font-bold text-slate-800 mb-2">Top Clients</h2>
              <DataTable
                loading={loading}
                data={s.topClients || []}
                columns={[
                  { key: 'name', header: 'Client / Buyer', render: (r: any) => <span className="font-semibold">{r.name}</span> },
                  { key: 'cnt', header: 'Orders', align: 'right', render: (r: any) => r.count },
                  { key: 'val', header: 'Total Sales Value', align: 'right', render: (r: any) => <span className="font-bold text-emerald-700">{formatINR(r.totalAmount)}</span> },
                ]}
              />
            </div>
          </div>

          <div>
            <h2 className="text-sm font-bold text-slate-800 mb-2">Unbilled Material (SO Generated, Buyer Not Lifting Material)</h2>
            <DataTable
              loading={loading}
              data={s.unbilledMaterialSos || []}
              columns={[
                { key: 'doc', header: 'SO Number', render: (r: any) => <span className="font-mono text-xs font-bold">{r.docNumber}</span> },
                { key: 'cl', header: 'Buyer', render: (r: any) => r.client },
                { key: 'ord', header: 'Ordered Qty', align: 'right', render: (r: any) => r.orderedQty },
                { key: 'del', header: 'Lifted / Delivered', align: 'right', render: (r: any) => r.deliveredQty },
                { key: 'unb', header: 'Unbilled / Unlifted', align: 'right', render: (r: any) => <span className="font-bold text-amber-700">{r.unbilledQty}</span> },
                { key: 'exp', header: 'Expiry Date', render: (r: any) => formatDateIN(r.expiryDate) },
              ]}
            />
          </div>
        </div>
      )}

      {/* TAB 3: MANAGEMENT REPORTS */}
      {tab === 'management' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
              <div className="text-[11px] font-bold uppercase text-slate-500">Total Receivable</div>
              <div className="text-2xl font-extrabold text-blue-700 mt-1">{formatINR(m.totalReceivable || 0)}</div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
              <div className="text-[11px] font-bold uppercase text-slate-500">Total Payable</div>
              <div className="text-2xl font-extrabold text-rose-600 mt-1">{formatINR(m.totalPayable || 0)}</div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
              <div className="text-[11px] font-bold uppercase text-slate-500">Total Received (Collections)</div>
              <div className="text-2xl font-extrabold text-emerald-700 mt-1">{formatINR(m.totalReceived || 0)}</div>
            </div>
          </div>

          {/* Qty Variation Report with Tolerance % */}
          <div>
            <h2 className="text-sm font-bold text-slate-800 mb-2">Qty Variation Report (Prescribed Material Tolerance Limit ±%)</h2>
            <DataTable
              loading={loading}
              data={m.qtyVariations || []}
              columns={[
                { key: 'grn', header: 'GRN No', render: (r: any) => <span className="font-mono text-xs font-bold">{r.grnNo}</span> },
                { key: 'mat', header: 'Material & Party', render: (r: any) => <div className="text-xs"><div className="font-semibold">{r.material}</div><div className="text-slate-500">{r.party}</div></div> },
                { key: 'ch', header: 'Bill / Challan Qty', align: 'right', render: (r: any) => r.challanQty },
                { key: 'wb', header: 'GRN Net Qty', align: 'right', render: (r: any) => r.weighbridgeNet },
                { key: 'tol', header: 'Allowed Limit', align: 'right', render: (r: any) => `±${r.allowedPercent}%` },
                { key: 'act', header: 'Actual Var %', align: 'right', render: (r: any) => <span className={`font-bold ${r.exceeded ? 'text-rose-600' : 'text-emerald-700'}`}>{r.actualPercent}%</span> },
                { key: 'st', header: 'Compliance', render: (r: any) => <StatusBadge status={r.exceeded ? 'DISPUTED' : 'VERIFIED'} /> },
              ]}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div>
              <h2 className="text-sm font-bold text-slate-800 mb-2">Unverified GRN Summary (Bill Not Received / Pending)</h2>
              <DataTable
                loading={loading}
                data={m.unverifiedGrnSummary || []}
                columns={[
                  { key: 'doc', header: 'GRN No', render: (r: any) => <span className="font-mono text-xs font-bold">{r.docNumber}</span> },
                  { key: 'p', header: 'Party', render: (r: any) => r.vendor?.name || r.transporter?.name || '-' },
                  { key: 'amt', header: 'Pending Bill Amt', align: 'right', render: (r: any) => <span className="font-bold text-amber-700">{formatINR(r.netPayableAmount)}</span> },
                ]}
              />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-800 mb-2">In-Transit Vehicle Summary</h2>
              <DataTable
                loading={loading}
                data={m.inTransitVehicles || []}
                columns={[
                  { key: 'doc', header: 'Dispatch No', render: (r: any) => <span className="font-mono text-xs font-bold">{r.docNumber}</span> },
                  { key: 'veh', header: 'Vehicle & Driver', render: (r: any) => <div className="text-xs"><div className="font-semibold">{r.vehicle?.registrationNo}</div><div className="text-slate-500">{r.driverName}</div></div> },
                  { key: 'wt', header: 'Loaded Wt', align: 'right', render: (r: any) => `${Number(r.loadedWeight)} MT` },
                  { key: 'st', header: 'Status', render: (r: any) => <StatusBadge status={r.status} /> },
                ]}
              />
            </div>
          </div>

          <div>
            <h2 className="text-sm font-bold text-slate-800 mb-2">Receivable Ageing Summary</h2>
            <DataTable
              loading={loading}
              data={balances.receivables}
              columns={[
                { key: 'name', header: 'Client', render: (r: any) => <span className="font-semibold">{r.name}</span> },
                { key: 'b0', header: '0-30d', align: 'right', render: (r: any) => formatINR(r.aging.b0_30) },
                { key: 'b31', header: '31-60d', align: 'right', render: (r: any) => formatINR(r.aging.b31_60) },
                { key: 'b61', header: '61-90d', align: 'right', render: (r: any) => formatINR(r.aging.b61_90) },
                { key: 'b90', header: '90+d', align: 'right', render: (r: any) => formatINR(r.aging.b90Plus) },
                { key: 'net', header: 'Net Receivable', align: 'right', render: (r: any) => <span className="font-bold text-blue-700">{formatINR(r.netBalance)}</span> },
              ]}
            />
          </div>
        </div>
      )}

      {/* TAB 4: STOCK LEDGER */}
      {tab === 'stock' && (
        <DataTable
          loading={loading}
          data={stockLedger}
          columns={[
            { key: 'dt', header: 'Date', render: (r: any) => formatDateIN(r.movementDate) },
            { key: 'mat', header: 'Material', render: (r: any) => `${r.material?.name} (${r.material?.unit?.code})` },
            { key: 'type', header: 'Movement', render: (r: any) => <span className="font-mono text-xs">{r.movementType}</span> },
            { key: 'ref', header: 'Ref Doc', render: (r: any) => r.referenceDocNo },
            { key: 'in', header: 'Qty In', align: 'right', render: (r: any) => Number(r.qtyIn) || '-' },
            { key: 'out', header: 'Qty Out', align: 'right', render: (r: any) => Number(r.qtyOut) || '-' },
            { key: 'bal', header: 'Balance', align: 'right', render: (r: any) => <span className="font-bold">{Number(r.balanceAfter)}</span> },
          ]}
        />
      )}
    </div>
  );
}
