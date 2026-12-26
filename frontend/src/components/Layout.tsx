import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  ArrowLeftRight,
  BarChart3,
  Bell,
  Building2,
  ClipboardCheck,
  Database,
  FileSpreadsheet,
  IndianRupee,
  LayoutDashboard,
  LogOut,
  Menu,
  ShieldCheck,
  ShoppingCart,
  Truck,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, perm: 'reports:read' },
  { to: '/masters', label: 'Masters & Units', icon: Database, perm: 'masters:read' },
  { to: '/purchase-orders', label: 'Purchase Orders', icon: ShoppingCart, perm: 'po:read' },
  { to: '/sales-orders', label: 'Sales Orders', icon: FileSpreadsheet, perm: 'so:read' },
  { to: '/logistics', label: 'Logistics & Fleet', icon: Truck, perm: 'logistics:read' },
  { to: '/grns', label: 'GRN & Weighbridge', icon: ClipboardCheck, perm: 'grn:read' },
  { to: '/accounting', label: 'Accounts & Follow-ups', icon: IndianRupee, perm: 'accounting:read' },
  { to: '/transfers', label: 'Inter-Company', icon: ArrowLeftRight, perm: 'transfers:read' },
  { to: '/reports', label: 'Reports & Exports', icon: BarChart3, perm: 'reports:read' },
  { to: '/admin', label: 'Admin & Audit', icon: ShieldCheck, perm: 'admin:manage' },
];

export function Layout() {
  const { user, companies, activeCompany, activeBranch, activeFy, switchCompany, selectBranch, selectFy, logout, hasPermission } = useAuth();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [notifOpen, setNotifOpen] = useState(false);

  useEffect(() => {
    if (!activeCompany) return;
    api.get('/reports/notifications').then((r) => setNotifications(r.data.data || [])).catch(() => {});
  }, [activeCompany?.id]);

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const markAllRead = async () => {
    await api.post('/reports/notifications/read-all');
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
  };

  const visibleNav = NAV_ITEMS.filter((item) => hasPermission(item.perm));

  const SidebarContent = () => (
    <div className="flex flex-col h-full bg-slate-950 text-slate-300 border-r border-slate-800/80">
      <div className="p-4 border-b border-slate-800/80 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-500 via-blue-600 to-indigo-600 text-white font-black text-base flex items-center justify-center shadow-lg shadow-blue-500/25">
            R11
          </div>
          <div>
            <div className="text-white font-bold text-sm tracking-tight">RAISE 11 ERP</div>
            <div className="text-[11px] text-blue-400 font-medium">Infra &amp; Logistics Suite</div>
          </div>
        </div>
        <button
          type="button"
          className="lg:hidden p-1 text-slate-400 hover:text-white"
          onClick={() => setMobileOpen(false)}
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
        {visibleNav.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2.5 rounded-xl text-[13px] font-medium transition-all ${
                  isActive
                    ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white font-semibold shadow-md shadow-blue-600/25'
                    : 'text-slate-400 hover:bg-slate-900 hover:text-white'
                }`
              }
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      <div className="p-3 border-t border-slate-800 text-xs">
        <div className="px-2 py-1.5 text-slate-400 truncate">
          <div className="font-semibold text-slate-200 truncate">{user?.name}</div>
          <div className="truncate">{user?.email}</div>
        </div>
        <button
          type="button"
          onClick={logout}
          className="mt-2 w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium transition-colors"
        >
          <LogOut className="w-4 h-4" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#f4f7fb]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen shadow-xl">
        <SidebarContent />
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 h-full shadow-2xl">
            <SidebarContent />
          </div>
          <div className="flex-1 bg-slate-950/60 backdrop-blur-sm" onClick={() => setMobileOpen(false)} />
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 bg-white/90 backdrop-blur-md border-b border-slate-200/80 px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 shadow-sm">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 bg-blue-50/60 border border-blue-200 rounded-lg px-2.5 py-1.5">
                <Building2 className="w-4 h-4 text-blue-600 shrink-0" />
                <select
                  value={activeCompany?.id || ''}
                  onChange={(e) => switchCompany(e.target.value)}
                  className="bg-transparent text-xs sm:text-sm font-semibold text-slate-800 focus:outline-none max-w-[180px] sm:max-w-xs"
                >
                  {companies.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code} — {c.name}
                    </option>
                  ))}
                </select>
              </div>

              {activeCompany && (
                <>
                  <select
                    value={activeBranch?.id || ''}
                    onChange={(e) => selectBranch(e.target.value)}
                    className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:outline-none"
                  >
                    {activeCompany.branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        Branch: {b.code}
                      </option>
                    ))}
                  </select>

                  <select
                    value={activeFy?.id || ''}
                    onChange={(e) => selectFy(e.target.value)}
                    className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:outline-none"
                  >
                    {activeCompany.financialYears.map((fy) => (
                      <option key={fy.id} value={fy.id}>
                        FY {fy.code}
                      </option>
                    ))}
                  </select>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 relative">
            <span className="hidden sm:inline-block text-xs font-medium px-2 py-1 rounded bg-amber-50 text-amber-800 border border-amber-200">
              INR • Asia/Kolkata
            </span>
            <button
              type="button"
              onClick={() => setNotifOpen((v) => !v)}
              className="relative p-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center">
                  {unreadCount}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="absolute right-0 top-11 w-80 bg-white rounded-xl shadow-xl border border-slate-200 z-40 overflow-hidden">
                <div className="px-4 py-2.5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
                  <span className="text-xs font-bold text-slate-800">Notifications</span>
                  <button
                    type="button"
                    onClick={markAllRead}
                    className="text-xs text-amber-600 hover:underline font-medium"
                  >
                    Mark all read
                  </button>
                </div>
                <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                  {notifications.length === 0 ? (
                    <div className="p-4 text-xs text-slate-500 text-center">No notifications</div>
                  ) : (
                    notifications.map((n) => (
                      <div key={n.id} className={`p-3 text-xs ${n.isRead ? 'bg-white' : 'bg-amber-50/50'}`}>
                        <div className="font-semibold text-slate-800">{n.title}</div>
                        <div className="text-slate-600 mt-0.5">{n.message}</div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        </header>

        <main key={location.pathname} className="flex-1 p-4 sm:p-6 max-w-[1600px] w-full mx-auto page-transition">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
