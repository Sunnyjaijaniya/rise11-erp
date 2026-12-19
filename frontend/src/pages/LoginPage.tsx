import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('admin@rise11.in');
  const [password, setPassword] = useState('Admin@123');
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(email, password);
      navigate('/', { replace: true });
    } catch (err: any) {
      setError(err.response?.data?.error || 'Login failed. Check your credentials.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 flex flex-col lg:flex-row">
      {/* Left Hero Panel — Brand & Enterprise Capabilities */}
      <div className="relative lg:w-[54%] bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 text-white p-8 sm:p-12 lg:p-16 flex flex-col justify-between overflow-hidden border-b lg:border-b-0 lg:border-r border-slate-800/80">
        {/* Subtle Ambient Blue Glows */}
        <div className="absolute -top-24 -left-24 w-96 h-96 rounded-full bg-blue-500/15 blur-3xl pointer-events-none" />
        <div className="absolute -bottom-32 -right-24 w-96 h-96 rounded-full bg-indigo-600/15 blur-3xl pointer-events-none" />

        <div className="relative z-10 flex items-center justify-between">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-blue-500 via-blue-600 to-indigo-600 text-white font-black text-xl flex items-center justify-center shadow-lg shadow-blue-500/30">
              R11
            </div>
            <div>
              <div className="text-xl font-extrabold tracking-tight text-white">RAISE 11 ERP</div>
              <div className="text-xs font-medium text-blue-400">Construction Material Trading &amp; Logistics</div>
            </div>
          </div>
          <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-800/80 border border-slate-700 text-[11px] font-semibold text-slate-300">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            INR • Asia/Kolkata
          </span>
        </div>

        <div className="relative z-10 my-10 lg:my-0 space-y-6 max-w-xl">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/15 border border-blue-500/30 text-blue-300 text-xs font-semibold">
            <Building2 className="w-3.5 h-3.5" />
            Multi-Company Enterprise Operations Platform
          </div>
          <h1 className="text-3xl sm:text-4xl lg:text-[42px] font-extrabold tracking-tight leading-[1.15] text-white">
            Unified control over <span className="text-transparent bg-clip-text bg-gradient-to-r from-sky-300 via-blue-400 to-indigo-400">Crushers, Fleet &amp; Site Supply</span>.
          </h1>
          <p className="text-sm sm:text-base text-slate-400 leading-relaxed">
            Manage Company-Direct Crusher purchases, Transporter-Sourced deliveries, weighbridge GRNs, and real-time party receivables &amp; payables across all RAISE 11 group companies.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-2">
            {[
              { icon: Truck, title: 'Dual Procurement Flows', desc: 'Model A (Direct Crusher) & Model B (Transporter-Sourced)' },
              { icon: ShieldCheck, title: 'Strict Company Isolation', desc: 'Role-based permissions, FY numbering & audit trail' },
              { icon: CheckCircle2, title: 'Weighbridge & GRN', desc: 'Verified Material & Service GRNs with shortage control' },
              { icon: Building2, title: 'Inter-Company & Ledgers', desc: 'Dual-company transfers, aging & PDF/Excel exports' },
            ].map((f) => {
              const Icon = f.icon;
              return (
                <div key={f.title} className="rounded-xl bg-slate-900/70 border border-slate-800/90 p-3.5 backdrop-blur-sm">
                  <div className="flex items-center gap-2 text-xs font-bold text-white">
                    <Icon className="w-4 h-4 text-blue-400 shrink-0" />
                    {f.title}
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">{f.desc}</p>
                </div>
              );
            })}
          </div>
        </div>

        <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 pt-4 border-t border-slate-800/80">
          <span>© 2026 RAISE 11 Infrastructure &amp; Trading</span>
          <span>Production ERP v2.0</span>
        </div>
      </div>

      {/* Right Sign-In Panel */}
      <div className="flex-1 bg-slate-100 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md bg-white rounded-2xl shadow-xl shadow-slate-200/70 border border-slate-200/80 p-7 sm:p-8 space-y-6">
          <div>
            <h2 className="text-2xl font-extrabold text-slate-900 tracking-tight">Welcome back</h2>
            <p className="text-xs text-slate-500 mt-1">Sign in to access your authorized RAISE 11 company workspace</p>
          </div>

          {error && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 p-3.5 flex items-center gap-2.5 text-xs font-medium text-rose-700">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Work Email</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 bg-slate-50/50 text-sm text-slate-900 focus:bg-white focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500 outline-none transition-all"
                  placeholder="you@rise11.in"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Password</label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  type={showPass ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-slate-300 bg-slate-50/50 text-sm text-slate-900 focus:bg-white focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500 outline-none transition-all"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  className="absolute right-3 top-2.5 p-0.5 text-slate-400 hover:text-slate-600"
                >
                  {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-bold text-sm shadow-lg shadow-blue-600/25 transition-all flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <span>{submitting ? 'Signing in...' : 'Sign In to Workspace'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <div className="pt-4 border-t border-slate-200">
            <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-2.5">Quick Role Access</p>
            <div className="grid grid-cols-3 gap-2 text-xs">
              {[
                { label: 'Super Admin', email: 'admin@rise11.in', pass: 'Admin@123' },
                { label: 'Planner Sr.', email: 'ops@rise11.in', pass: 'Ops@123' },
                { label: 'Accounts Sr.', email: 'accounts@rise11.in', pass: 'Acc@123' },
              ].map((role) => (
                <button
                  key={role.email}
                  type="button"
                  onClick={() => { setEmail(role.email); setPassword(role.pass); }}
                  className={`px-2.5 py-2 rounded-xl border text-center font-semibold transition-all ${
                    email === role.email
                      ? 'border-blue-600 bg-blue-50 text-blue-800'
                      : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700'
                  }`}
                >
                  {role.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
