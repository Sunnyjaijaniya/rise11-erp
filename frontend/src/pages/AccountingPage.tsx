import React, { useEffect, useState } from 'react';
import { Download, FileText, Lock, Plus, Unlock } from 'lucide-react';
import { api, getDownloadUrl } from '../lib/api';
import { formatDateIN, formatINR, todayISO } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { DataTable } from '../components/ui/DataTable';
import { Modal } from '../components/ui/Modal';
import { StatusBadge } from '../components/ui/StatusBadge';

export function AccountingPage() {
  const { hasPermission } = useAuth();
  const { showToast } = useToast();
  const [tab, setTab] = useState<'balances' | 'ledger' | 'vendor-payments' | 'payments' | 'followups' | 'reconciliations'>('balances');
  const [balances, setBalances] = useState<{ receivables: any[]; payables: any[] }>({ receivables: [], payables: [] });
  const [ledgerRows, setLedgerRows] = useState<any[]>([]);
  const [ledgerPartyType, setLedgerPartyType] = useState<string>('ALL');
  const [ledgerPartyId, setLedgerPartyId] = useState<string>('ALL');
  const [grns, setGrns] = useState<any[]>([]);
  const [grnFilter, setGrnFilter] = useState<'VERIFIED' | 'UNVERIFIED'>('VERIFIED');
  const [payments, setPayments] = useState<any[]>([]);
  const [followUps, setFollowUps] = useState<any[]>([]);
  const [recons, setRecons] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const [payModal, setPayModal] = useState(false);
  const [fifoModal, setFifoModal] = useState(false);
  const [fuModal, setFuModal] = useState(false);

  const [fuForm, setFuForm] = useState({
    partyType: 'CLIENT',
    partyId: '',
    followUpDate: todayISO(),
    nextFollowUpDate: todayISO(),
    promisedAmount: 0,
    contactPerson: '',
    remarks: '',
    status: 'OPEN',
  });

  const [payForm, setPayForm] = useState({
    paymentType: 'RECEIPT',
    partyType: 'CLIENT',
    partyId: '',
    paymentMode: 'NEFT',
    paymentDate: todayISO(),
    amount: 0,
    tdsAmount: 0,
    referenceNo: '',
    remarks: '',
  });

  const [fifoForm, setFifoForm] = useState({
    partyType: 'VENDOR',
    partyId: '',
    paymentMode: 'NEFT',
    paymentDate: todayISO(),
    amount: 0,
    tdsAmount: 0,
    referenceNo: '',
    remarks: 'FIFO Bill Settlement',
  });

  const load = () => {
    setLoading(true);
    Promise.all([
      api.get('/accounting/balances'),
      api.get('/accounting/ledger', { params: { partyType: ledgerPartyType, partyId: ledgerPartyId } }),
      api.get('/grns', { params: { limit: 100 } }),
      api.get('/accounting/payments'),
      api.get('/accounting/follow-ups'),
      api.get('/accounting/reconciliations'),
    ])
      .then(([b, l, g, p, f, r]) => {
        setBalances(b.data.data || { receivables: [], payables: [] });
        setLedgerRows(l.data.data || []);
        setGrns(g.data.data || []);
        setPayments(p.data.data || []);
        setFollowUps(f.data.data || []);
        setRecons(r.data.data || []);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, [ledgerPartyType, ledgerPartyId]);

  const recordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/accounting/payments', {
        ...payForm,
        amount: Number(payForm.amount),
        tdsAmount: Number(payForm.tdsAmount),
      });
      setPayModal(false);
      showToast('Payment / Receipt posted');
      load();
    } catch (err: any) {
      showToast(err.response?.data?.error || 'Failed to record payment', 'error');
    }
  };

  const recordFifoPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await api.post('/accounting/payments/fifo', {
        ...fifoForm,
        amount: Number(fifoForm.amount),
        tdsAmount: Number(fifoForm.tdsAmount),
      });
      setFifoModal(false);
      const allocs = res.data.data?.fifoAllocations || [];
      showToast(`FIFO Payment posted (${allocs.length} oldest verified GRNs settled)`);
      load();
    } catch (err: any) {
      showToast(err.response?.data?.error || 'FIFO payment failed', 'error');
    }
  };

  const toggleHoldGrn = async (grn: any) => {
    const nextHold = !grn.isPaymentHeld;
    try {
      await api.post(`/accounting/grns/${grn.id}/hold`, {
        hold: nextHold,
        heldAmount: Number(grn.netPayableAmount),
        reason: nextHold ? 'Held for rate/bill verification' : 'Released',
      });
      showToast(nextHold ? `Payment held for ${grn.docNumber}` : `Hold released for ${grn.docNumber}`);
      load();
    } catch (err: any) {
      showToast(err.response?.data?.error || 'Action failed', 'error');
    }
  };

  const createFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/accounting/follow-ups', { ...fuForm, promisedAmount: Number(fuForm.promisedAmount) });
      setFuModal(false);
      showToast('Follow-up saved');
      load();
    } catch (err: any) {
      showToast(err.response?.data?.error || 'Failed to save follow-up', 'error');
    }
  };

  const updateFollowUpStatus = async (id: string, status: string) => {
    await api.patch(`/accounting/follow-ups/${id}`, { status });
    showToast('Follow-up status updated');
    load();
  };

  const resolveRecon = async (id: string) => {
    await api.patch(`/accounting/reconciliations/${id}/resolve`, { resolutionNotes: 'Verified & settled by Accounts' });
    showToast('Reconciliation resolved');
    load();
  };

  const partyOptions = payForm.partyType === 'CLIENT'
    ? balances.receivables
    : balances.payables.filter((p) => p.partyType === payForm.partyType);

  const vendorPayableParties = balances.payables.filter((p) => p.partyType === fifoForm.partyType);
  const filteredGrns = grns.filter((g) => g.verificationStatus === grnFilter);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Accounts, Debtor Ageing &amp; FIFO Vendor Payments</h1>
          <p className="text-xs text-slate-500">Receivable ageing, Verified/Unverified GRN payment queue, FIFO settlement, Hold control &amp; Payment Advice</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a href={getDownloadUrl('/accounting/export/ledger.xlsx')} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50">
            <Download className="w-4 h-4" /> Ledger Excel
          </a>
          <button type="button" onClick={() => setFuModal(true)} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold">
            <Plus className="w-4 h-4" /> Add Follow-Up
          </button>
          <button type="button" onClick={() => setFifoModal(true)} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold">
            <Plus className="w-4 h-4" /> FIFO Vendor Pay
          </button>
          <button type="button" onClick={() => setPayModal(true)} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold">
            <Plus className="w-4 h-4" /> Receipt / Pay
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5 bg-white p-1 rounded-xl border border-slate-200 w-fit shadow-sm">
        {[
          { id: 'balances', label: 'Payable & Receivable' },
          { id: 'ledger', label: 'Party Ledger & PDF' },
          { id: 'vendor-payments', label: 'Vendor GRN Pay (FIFO / Hold)' },
          { id: 'payments', label: 'Payments & Advice' },
          { id: 'followups', label: 'Follow-Ups' },
          { id: 'reconciliations', label: 'Reconciliations' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as any)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${tab === t.id ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'balances' && (
        <div className="space-y-6">
          <div>
            <h2 className="text-sm font-bold text-slate-800 mb-2">Receivables — Debtor Ageing (Clients / Buyers)</h2>
            <DataTable
              loading={loading}
              data={balances.receivables}
              columns={[
                { key: 'name', header: 'Client', render: (r: any) => <div><div className="font-semibold">{r.name}</div><div className="text-xs text-slate-500">{r.code}</div></div> },
                { key: 'deb', header: 'Billed (Dr)', align: 'right', render: (r: any) => formatINR(r.totalDebit) },
                { key: 'crd', header: 'Collected (Cr)', align: 'right', render: (r: any) => formatINR(r.totalCredit) },
                { key: 'b0', header: '0-30 Days', align: 'right', render: (r: any) => formatINR(r.aging.b0_30) },
                { key: 'b31', header: '31-60 Days', align: 'right', render: (r: any) => formatINR(r.aging.b31_60) },
                { key: 'b61', header: '61-90 Days', align: 'right', render: (r: any) => formatINR(r.aging.b61_90) },
                { key: 'b90', header: '90+ Days', align: 'right', render: (r: any) => <span className={r.aging.b90Plus > 0 ? 'text-rose-600 font-bold' : ''}>{formatINR(r.aging.b90Plus)}</span> },
                { key: 'net', header: 'Total Receivable', align: 'right', render: (r: any) => <span className="font-bold text-blue-700">{formatINR(r.netBalance)}</span> },
              ]}
            />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-800 mb-2">Payables — Kisko Kitni Payment De Di &amp; Kitni Deni Baki Hai</h2>
            <DataTable
              loading={loading}
              data={balances.payables}
              columns={[
                { key: 'name', header: 'Vendor / Transporter', render: (r: any) => <div><div className="font-semibold">{r.name}</div><div className="text-xs text-slate-500">{r.partyType} • {r.code}</div></div> },
                { key: 'crd', header: 'Total Payable (Cr)', align: 'right', render: (r: any) => formatINR(r.totalCredit) },
                { key: 'deb', header: 'Paid So Far (Dr)', align: 'right', render: (r: any) => <span className="text-emerald-700 font-semibold">{formatINR(r.totalDebit)}</span> },
                { key: 'net', header: 'Balance Deni Baki Hai', align: 'right', render: (r: any) => <span className="font-bold text-rose-700">{formatINR(r.netBalance)}</span> },
              ]}
            />
          </div>
        </div>
      )}

      {tab === 'ledger' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-3 rounded-xl border border-slate-200">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <select value={ledgerPartyType} onChange={(e) => { setLedgerPartyType(e.target.value); setLedgerPartyId('ALL'); }} className="border rounded-lg px-3 py-1.5 font-semibold">
                <option value="ALL">All Party Types</option>
                <option value="CLIENT">Clients (Receivable)</option>
                <option value="VENDOR">Vendors / Crushers</option>
                <option value="TRANSPORTER">Transporters</option>
              </select>
              <select value={ledgerPartyId} onChange={(e) => setLedgerPartyId(e.target.value)} className="border rounded-lg px-3 py-1.5 font-semibold">
                <option value="ALL">All Parties</option>
                {[...balances.receivables, ...balances.payables]
                  .filter((p) => ledgerPartyType === 'ALL' || p.partyType === ledgerPartyType)
                  .map((p) => <option key={p.partyId} value={p.partyId}>{p.name} ({p.partyType})</option>)}
              </select>
            </div>
            <a
              href={getDownloadUrl(`/accounting/ledger/pdf?partyType=${ledgerPartyType}&partyId=${ledgerPartyId}`)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-blue-600"
            >
              <FileText className="w-3.5 h-3.5" /> Ledger PDF
            </a>
          </div>

          <DataTable
            loading={loading}
            data={ledgerRows}
            columns={[
              { key: 'dt', header: 'Date', render: (r: any) => formatDateIN(r.entryDate) },
              { key: 'pt', header: 'Party Type', render: (r: any) => r.partyType },
              { key: 'doc', header: 'Ref / Voucher', render: (r: any) => <span className="font-mono text-xs font-bold">{r.referenceDocNo}</span> },
              { key: 'desc', header: 'Particulars', render: (r: any) => r.description },
              { key: 'dr', header: 'Debit (₹)', align: 'right', render: (r: any) => r.direction === 'DEBIT' ? formatINR(r.amount) : '-' },
              { key: 'cr', header: 'Credit (₹)', align: 'right', render: (r: any) => r.direction === 'CREDIT' ? formatINR(r.amount) : '-' },
            ]}
          />
        </div>
      )}

      {tab === 'vendor-payments' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex gap-1.5 bg-white p-1 rounded-xl border border-slate-200">
              <button type="button" onClick={() => setGrnFilter('VERIFIED')} className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${grnFilter === 'VERIFIED' ? 'bg-emerald-600 text-white' : 'text-slate-600'}`}>
                Verified GRNs (Ready for FIFO Pay)
              </button>
              <button type="button" onClick={() => setGrnFilter('UNVERIFIED')} className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${grnFilter === 'UNVERIFIED' ? 'bg-amber-600 text-white' : 'text-slate-600'}`}>
                Unverified GRNs (Bill Check Pending)
              </button>
            </div>
          </div>

          <DataTable
            loading={loading}
            data={filteredGrns}
            columns={[
              { key: 'doc', header: 'GRN No & Date', render: (r: any) => <div><div className="font-mono text-xs font-bold">{r.docNumber}</div><div className="text-[11px] text-slate-500">{formatDateIN(r.grnDate)}</div></div> },
              { key: 'party', header: 'Crusher / Vendor / Transporter', render: (r: any) => <div className="text-xs"><div className="font-semibold">{r.vendor?.name || r.crusherName || r.transporter?.name || '-'}</div><div className="text-slate-500">{r.procurementMode}</div></div> },
              { key: 'pay', header: 'Net Payable', align: 'right', render: (r: any) => formatINR(r.netPayableAmount) },
              { key: 'paid', header: 'Paid (FIFO)', align: 'right', render: (r: any) => formatINR(r.paidAmount || 0) },
              { key: 'bal', header: 'Balance Due', align: 'right', render: (r: any) => <span className="font-bold text-slate-900">{formatINR(Math.max(0, Number(r.netPayableAmount) - Number(r.paidAmount || 0)))}</span> },
              { key: 'st', header: 'Payment State', render: (r: any) => r.isPaymentHeld ? <StatusBadge status="ON_HOLD" /> : <StatusBadge status={r.verificationStatus} /> },
              {
                key: 'act',
                header: 'Hold Control',
                align: 'right',
                render: (r: any) => r.verificationStatus === 'VERIFIED' && hasPermission('accounting:approve') ? (
                  <button
                    type="button"
                    onClick={() => toggleHoldGrn(r)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold border ${
                      r.isPaymentHeld
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                        : 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'
                    }`}
                  >
                    {r.isPaymentHeld ? <><Unlock className="w-3.5 h-3.5" /> Release Hold</> : <><Lock className="w-3.5 h-3.5" /> Hold Payment</>}
                  </button>
                ) : (
                  <span className="text-[11px] text-slate-400">{r.verificationStatus === 'UNVERIFIED' ? 'Verify GRN first' : 'Restricted'}</span>
                ),
              },
            ]}
          />
        </div>
      )}

      {tab === 'payments' && (
        <DataTable
          loading={loading}
          data={payments}
          columns={[
            { key: 'doc', header: 'Voucher No', render: (r: any) => <div><div className="font-mono text-xs font-bold">{r.docNumber}</div><div className="text-[11px] text-slate-500">{formatDateIN(r.paymentDate)}</div></div> },
            { key: 'type', header: 'Type', render: (r: any) => <div className="flex items-center gap-1"><StatusBadge status={r.paymentType} />{r.isFifo && <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 text-[10px] font-bold">FIFO</span>}</div> },
            { key: 'party', header: 'Party', render: (r: any) => <div className="text-xs"><div className="font-semibold">{r.partyName || r.partyId}</div><div className="text-slate-500">{r.partyType}</div></div> },
            { key: 'mode', header: 'Mode & Ref', render: (r: any) => `${r.paymentMode} ${r.referenceNo ? `(${r.referenceNo})` : ''}` },
            { key: 'amt', header: 'Amount', align: 'right', render: (r: any) => <span className="font-bold">{formatINR(r.amount)}</span> },
            {
              key: 'adv',
              header: 'Payment Advice',
              align: 'right',
              render: (r: any) => (
                <a
                  href={getDownloadUrl(`/accounting/payments/${r.id}/advice.pdf`)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 text-xs font-semibold"
                >
                  <FileText className="w-3.5 h-3.5 text-rose-600" /> Advice PDF
                </a>
              ),
            },
          ]}
        />
      )}

      {tab === 'followups' && (
        <DataTable
          loading={loading}
          data={followUps}
          columns={[
            { key: 'date', header: 'Follow-Up Date', render: (r: any) => formatDateIN(r.followUpDate) },
            { key: 'next', header: 'Next Due', render: (r: any) => formatDateIN(r.nextFollowUpDate) },
            { key: 'cp', header: 'Contact & Remarks', render: (r: any) => <div><div className="font-semibold text-xs">{r.contactPerson || r.partyType}</div><div className="text-xs text-slate-500">{r.remarks}</div></div> },
            { key: 'prom', header: 'Promised', align: 'right', render: (r: any) => formatINR(r.promisedAmount) },
            {
              key: 'st',
              header: 'Status',
              render: (r: any) => (
                <select value={r.status} onChange={(e) => updateFollowUpStatus(r.id, e.target.value)} className="border rounded px-2 py-1 text-xs bg-white font-semibold">
                  <option value="OPEN">OPEN</option>
                  <option value="PROMISED">PROMISED</option>
                  <option value="COMPLETED">COMPLETED</option>
                  <option value="OVERDUE">OVERDUE</option>
                </select>
              ),
            },
          ]}
        />
      )}

      {tab === 'reconciliations' && (
        <DataTable
          loading={loading}
          data={recons}
          columns={[
            { key: 'grn', header: 'GRN No', render: (r: any) => <span className="font-mono text-xs font-bold">{r.grn?.docNumber}</span> },
            { key: 'ch', header: 'Challan Qty', align: 'right', render: (r: any) => Number(r.challanQty).toFixed(3) },
            { key: 'wb', header: 'Weighbridge Qty', align: 'right', render: (r: any) => Number(r.weighbridgeQty).toFixed(3) },
            { key: 'var', header: 'Variance', align: 'right', render: (r: any) => Number(r.varianceQty).toFixed(3) },
            { key: 'ded', header: 'Deduction', align: 'right', render: (r: any) => formatINR(r.deductionAmount) },
            { key: 'st', header: 'Status', render: (r: any) => <StatusBadge status={r.status} /> },
            {
              key: 'act',
              header: 'Action',
              align: 'right',
              render: (r: any) => r.status !== 'RESOLVED' ? (
                <button type="button" onClick={() => resolveRecon(r.id)} className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-xs font-semibold">
                  Resolve
                </button>
              ) : null,
            },
          ]}
        />
      )}

      {/* FIFO VENDOR PAYMENT MODAL */}
      <Modal open={fifoModal} onClose={() => setFifoModal(false)} title="FIFO Vendor / Transporter Payment (Oldest Verified GRNs First)">
        <form onSubmit={recordFifoPayment} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-slate-600">Party Type</label>
              <select value={fifoForm.partyType} onChange={(e) => setFifoForm({ ...fifoForm, partyType: e.target.value, partyId: '' })} className="mt-1 w-full border rounded-lg px-3 py-2">
                <option value="VENDOR">Vendor / Crusher</option>
                <option value="TRANSPORTER">Transporter</option>
              </select>
            </div>
            <div>
              <label className="font-semibold text-slate-600">Select Party *</label>
              <select required value={fifoForm.partyId} onChange={(e) => setFifoForm({ ...fifoForm, partyId: e.target.value })} className="mt-1 w-full border rounded-lg px-3 py-2">
                <option value="">Choose Party</option>
                {vendorPayableParties.map((p) => <option key={p.partyId} value={p.partyId}>{p.name} (Payable: {formatINR(p.netBalance)})</option>)}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="font-semibold text-slate-600">Mode</label>
              <select value={fifoForm.paymentMode} onChange={(e) => setFifoForm({ ...fifoForm, paymentMode: e.target.value })} className="mt-1 w-full border rounded-lg px-3 py-2">
                <option value="NEFT">NEFT</option>
                <option value="RTGS">RTGS</option>
                <option value="UPI">UPI</option>
                <option value="CHEQUE">Cheque</option>
              </select>
            </div>
            <div>
              <label className="font-semibold text-slate-600">Amount (₹) *</label>
              <input type="number" step="0.01" required value={fifoForm.amount} onChange={(e) => setFifoForm({ ...fifoForm, amount: Number(e.target.value) })} className="mt-1 w-full border rounded-lg px-3 py-2" />
            </div>
            <div>
              <label className="font-semibold text-slate-600">UTR / Ref No</label>
              <input value={fifoForm.referenceNo} onChange={(e) => setFifoForm({ ...fifoForm, referenceNo: e.target.value })} className="mt-1 w-full border rounded-lg px-3 py-2" />
            </div>
          </div>
          <p className="text-[11px] text-blue-700 bg-blue-50 p-2.5 rounded-lg border border-blue-200">
            Note: Only <strong>VERIFIED</strong> and <strong>un-held</strong> GRNs are settled in FIFO (oldest first) order, and a Payment Advice PDF is automatically generated.
          </p>
          <div className="flex justify-end gap-2 pt-3 border-t">
            <button type="button" onClick={() => setFifoModal(false)} className="px-4 py-2 rounded-lg border font-semibold">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 text-white font-semibold">Pay &amp; Generate Advice</button>
          </div>
        </form>
      </Modal>

      <Modal open={fuModal} onClose={() => setFuModal(false)} title="Add Payment Follow-Up">
        <form onSubmit={createFollowUp} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-slate-600">Party Type</label>
              <select value={fuForm.partyType} onChange={(e) => setFuForm({ ...fuForm, partyType: e.target.value, partyId: '' })} className="mt-1 w-full border rounded-lg px-3 py-2">
                <option value="CLIENT">Client</option>
                <option value="VENDOR">Vendor</option>
                <option value="TRANSPORTER">Transporter</option>
              </select>
            </div>
            <div>
              <label className="font-semibold text-slate-600">Contact Person *</label>
              <input required value={fuForm.contactPerson} onChange={(e) => setFuForm({ ...fuForm, contactPerson: e.target.value })} className="mt-1 w-full border rounded-lg px-3 py-2" />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="font-semibold text-slate-600">Follow-up Date</label>
              <input type="date" value={fuForm.followUpDate} onChange={(e) => setFuForm({ ...fuForm, followUpDate: e.target.value })} className="mt-1 w-full border rounded-lg px-3 py-2" />
            </div>
            <div>
              <label className="font-semibold text-slate-600">Next Due Date</label>
              <input type="date" value={fuForm.nextFollowUpDate} onChange={(e) => setFuForm({ ...fuForm, nextFollowUpDate: e.target.value })} className="mt-1 w-full border rounded-lg px-3 py-2" />
            </div>
            <div>
              <label className="font-semibold text-slate-600">Promised Amt (₹)</label>
              <input type="number" value={fuForm.promisedAmount} onChange={(e) => setFuForm({ ...fuForm, promisedAmount: Number(e.target.value) })} className="mt-1 w-full border rounded-lg px-3 py-2" />
            </div>
          </div>
          <div>
            <label className="font-semibold text-slate-600">Remarks *</label>
            <input required value={fuForm.remarks} onChange={(e) => setFuForm({ ...fuForm, remarks: e.target.value })} className="mt-1 w-full border rounded-lg px-3 py-2" />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t">
            <button type="button" onClick={() => setFuModal(false)} className="px-4 py-2 rounded-lg border font-semibold">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-slate-900 text-white font-semibold">Save Follow-Up</button>
          </div>
        </form>
      </Modal>

      <Modal open={payModal} onClose={() => setPayModal(false)} title="Record Payment / Receipt">
        <form onSubmit={recordPayment} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-slate-600">Voucher Type</label>
              <select value={payForm.paymentType} onChange={(e) => setPayForm({ ...payForm, paymentType: e.target.value, partyType: e.target.value === 'RECEIPT' ? 'CLIENT' : 'VENDOR', partyId: '' })} className="mt-1 w-full border rounded-lg px-3 py-2">
                <option value="RECEIPT">Receipt (From Client)</option>
                <option value="PAYMENT">Payment (To Vendor/Transporter)</option>
              </select>
            </div>
            <div>
              <label className="font-semibold text-slate-600">Party Type</label>
              <select value={payForm.partyType} onChange={(e) => setPayForm({ ...payForm, partyType: e.target.value, partyId: '' })} className="mt-1 w-full border rounded-lg px-3 py-2">
                <option value="CLIENT">Client</option>
                <option value="VENDOR">Vendor / Crusher</option>
                <option value="TRANSPORTER">Transporter</option>
              </select>
            </div>
          </div>
          <div>
            <label className="font-semibold text-slate-600">Select Party *</label>
            <select required value={payForm.partyId} onChange={(e) => setPayForm({ ...payForm, partyId: e.target.value })} className="mt-1 w-full border rounded-lg px-3 py-2">
              <option value="">Choose Party</option>
              {partyOptions.map((p) => <option key={p.partyId} value={p.partyId}>{p.name} (Bal: {formatINR(p.netBalance)})</option>)}
            </select>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="font-semibold text-slate-600">Mode</label>
              <select value={payForm.paymentMode} onChange={(e) => setPayForm({ ...payForm, paymentMode: e.target.value })} className="mt-1 w-full border rounded-lg px-3 py-2">
                <option value="NEFT">NEFT</option>
                <option value="RTGS">RTGS</option>
                <option value="UPI">UPI</option>
                <option value="CHEQUE">Cheque</option>
                <option value="CASH">Cash</option>
              </select>
            </div>
            <div>
              <label className="font-semibold text-slate-600">Amount (INR) *</label>
              <input type="number" step="0.01" required value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: Number(e.target.value) })} className="mt-1 w-full border rounded-lg px-3 py-2" />
            </div>
            <div>
              <label className="font-semibold text-slate-600">UTR / Ref No</label>
              <input value={payForm.referenceNo} onChange={(e) => setPayForm({ ...payForm, referenceNo: e.target.value })} className="mt-1 w-full border rounded-lg px-3 py-2" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t">
            <button type="button" onClick={() => setPayModal(false)} className="px-4 py-2 rounded-lg border font-semibold">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 text-white font-semibold">Post Entry</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
