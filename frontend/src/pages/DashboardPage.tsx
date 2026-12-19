import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Calendar,
  ClipboardCheck,
  IndianRupee,
  ShoppingCart,
  TrendingUp,
  Truck,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../lib/api';
import { formatDateIN, formatINR, todayISO } from '../lib/format';
import { StatusBadge } from '../components/ui/StatusBadge';

type DatePreset = 'FY' | 'TODAY' | 'WEEK' | 'MONTH' | 'CUSTOM';

export function DashboardPage() {
  const [data, setData] = useState<any>(null);
  const [consolidated, setConsolidated] = useState<any[]>([]);
  const [preset, setPreset] = useState<DatePreset>('FY');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const computeDates = (p: DatePreset) => {
    const today = todayISO();
    if (p === 'TODAY') return { fromDate: today, toDate: today };
    if (p === 'WEEK') {
      const d = new Date();
      d.setDate(d.getDate() - 7);
      return { fromDate: d.toISOString().slice(0, 10), toDate: today };
    }
    if (p === 'MONTH') {
      return { fromDate: `${today.slice(0, 7)}-01`, toDate: today };
    }
    if (p === 'CUSTOM') return { fromDate, toDate };
    return { fromDate: '', toDate: '' };
  };

  useEffect(() => {
    setLoading(true);
    const params = computeDates(preset);
    Promise.all([
      api.get('/reports/dashboard', { params }),
      api.get('/reports/consolidated'),
    ])
      .then(([dashRes, consRes]) => {
        setData(dashRes.data.data);
        setConsolidated(consRes.data.data || []);
      })
      .catch((err) => setError(err.response?.data?.error || 'Failed to load dashboard'))
      .finally(() => setLoading(false));
  }, [preset, fromDate, toDate]);

  if (loading) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="h-28 rounded-xl bg-white border border-slate-200 animate-pulse" />
        ))}
      </div>
    );
  }

  if (error) {
    return <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">{error}</div>;
  }

  const k = data?.kpis || {};

  const cards = [
    { label: 'Total Sales', value: formatINR(k.totalSales), sub: `${k.salesOrderCount} Sales Orders`, icon: TrendingUp, color: 'text-emerald-600 bg-emerald-50' },
    { label: 'Total Purchases', value: formatINR(k.totalPurchases), sub: `${k.purchaseOrderCount} Purchase Orders`, icon: ShoppingCart, color: 'text-blue-600 bg-blue-50' },
    { label: 'Receivables Outstanding', value: formatINR(k.receivablesOutstanding), sub: 'From Clients / Buyers', icon: IndianRupee, color: 'text-amber-600 bg-amber-50' },
    { label: 'Payables Outstanding', value: formatINR(k.payablesOutstanding), sub: 'To Crushers & Transporters', icon: IndianRupee, color: 'text-rose-600 bg-rose-50' },
  ];

  return (
    <div className="space-y-6">
      {/* Executive Welcome Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-slate-950 via-blue-950 to-slate-900 text-white p-5 sm:p-6 shadow-lg flex flex-wrap items-center justify-between gap-4 border border-blue-900/50">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-wider text-sky-400">Executive Control Tower</div>
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight mt-0.5">Operations &amp; Financial Overview</h1>
          <p className="text-xs text-slate-300 mt-1">Real-time procurement, fleet movement, GRN verification &amp; multi-company KPIs</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 bg-slate-900/90 border border-blue-800/60 rounded-xl px-3 py-2 text-xs">
          <Calendar className="w-4 h-4 text-sky-400" />
          <select
            value={preset}
            onChange={(e) => setPreset(e.target.value as DatePreset)}
            className="bg-transparent font-semibold text-white outline-none"
          >
            <option value="FY" className="text-slate-900">Financial Year</option>
            <option value="TODAY" className="text-slate-900">Today</option>
            <option value="WEEK" className="text-slate-900">Last 7 Days</option>
            <option value="MONTH" className="text-slate-900">This Month</option>
            <option value="CUSTOM" className="text-slate-900">Custom Range</option>
          </select>
          {preset === 'CUSTOM' && (
            <>
              <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="border border-slate-700 bg-slate-800 text-white rounded px-2 py-1" />
              <span>to</span>
              <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="border border-slate-700 bg-slate-800 text-white rounded px-2 py-1" />
            </>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <div key={c.label} className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-sm hover:shadow-md transition-shadow flex items-start justify-between">
              <div>
                <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">{c.label}</p>
                <p className="text-2xl font-extrabold text-slate-900 mt-1.5 tracking-tight">{c.value}</p>
                <p className="text-xs text-slate-500 mt-1 font-medium">{c.sub}</p>
              </div>
              <div className={`p-3 rounded-xl ${c.color}`}>
                <Icon className="w-5 h-5" />
              </div>
            </div>
          );
        })}
      </div>

      {/* Action Pills */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <Link to="/grns" className="bg-white border border-slate-200 rounded-xl p-3.5 hover:border-amber-400 transition-colors flex items-center gap-3">
          <ClipboardCheck className="w-5 h-5 text-amber-600 shrink-0" />
          <div>
            <div className="text-lg font-bold text-slate-900">{k.unverifiedGrns}</div>
            <div className="text-xs text-slate-500">Unverified GRNs</div>
          </div>
        </Link>
        <Link to="/grns" className="bg-white border border-slate-200 rounded-xl p-3.5 hover:border-amber-400 transition-colors flex items-center gap-3">
          <ClipboardCheck className="w-5 h-5 text-purple-600 shrink-0" />
          <div>
            <div className="text-lg font-bold text-slate-900">{k.unverifiedServiceGrns || 0}</div>
            <div className="text-xs text-slate-500">Service GRNs</div>
          </div>
        </Link>
        <Link to="/logistics" className="bg-white border border-slate-200 rounded-xl p-3.5 hover:border-amber-400 transition-colors flex items-center gap-3">
          <Truck className="w-5 h-5 text-blue-600 shrink-0" />
          <div>
            <div className="text-lg font-bold text-slate-900">{k.activeDispatches}</div>
            <div className="text-xs text-slate-500">Active Vehicles</div>
          </div>
        </Link>
        <Link to="/purchase-orders" className="bg-white border border-slate-200 rounded-xl p-3.5 hover:border-amber-400 transition-colors flex items-center gap-3">
          <ShoppingCart className="w-5 h-5 text-indigo-600 shrink-0" />
          <div>
            <div className="text-lg font-bold text-slate-900">{k.pendingApprovals}</div>
            <div className="text-xs text-slate-500">Pending Approvals</div>
          </div>
        </Link>
        <Link to="/masters" className="bg-white border border-slate-200 rounded-xl p-3.5 hover:border-amber-400 transition-colors flex items-center gap-3">
          <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0" />
          <div>
            <div className="text-lg font-bold text-slate-900">{k.lowStockCount}</div>
            <div className="text-xs text-slate-500">Low Stock Alerts</div>
          </div>
        </Link>
      </div>

      {/* Multi-Company Comparison Chart */}
      {consolidated.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
          <h2 className="font-bold text-sm text-slate-900 mb-3">Company-Wise Sales, Purchases &amp; Margin (INR)</h2>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={consolidated}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="code" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip formatter={(v: any) => formatINR(v)} />
                <Legend />
                <Bar dataKey="totalSales" name="Sales" fill="#16a34a" radius={[4, 4, 0, 0]} />
                <Bar dataKey="totalPurchases" name="Purchases" fill="#2563eb" radius={[4, 4, 0, 0]} />
                <Bar dataKey="grossMargin" name="Margin" fill="#d97706" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
            <h2 className="font-bold text-sm text-slate-900">Recent Vehicle Dispatches</h2>
            <Link to="/logistics" className="text-xs font-semibold text-amber-600 hover:underline">View Board</Link>
          </div>
          <div className="divide-y divide-slate-100">
            {(data?.recentDispatches || []).length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">No dispatches recorded yet.</div>
            ) : (
              data.recentDispatches.map((d: any) => (
                <div key={d.id} className="px-4 py-3 flex items-center justify-between gap-3 text-xs">
                  <div>
                    <div className="font-semibold text-slate-900">{d.docNumber} • {d.vehicle?.registrationNo}</div>
                    <div className="text-slate-500">{d.driverName} • {formatDateIN(d.dispatchDate)}</div>
                  </div>
                  <StatusBadge status={d.status} />
                </div>
              ))
            )}
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
            <h2 className="font-bold text-sm text-slate-900">Low Stock Watchlist</h2>
            <Link to="/masters" className="text-xs font-semibold text-amber-600 hover:underline">Manage Stock</Link>
          </div>
          <div className="divide-y divide-slate-100">
            {(data?.lowStockMaterials || []).length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">All materials are above minimum stock levels.</div>
            ) : (
              data.lowStockMaterials.map((m: any) => (
                <div key={m.id} className="px-4 py-3 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-semibold text-slate-900">{m.name}</div>
                    <div className="text-slate-500">Min: {Number(m.minStock)} {m.unit?.code}</div>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-rose-100 text-rose-800 font-bold">
                    {Number(m.currentStock)} {m.unit?.code}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
