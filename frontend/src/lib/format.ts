export function formatINR(amount: number | string | null | undefined): string {
  const num = Number(amount || 0);
  return '₹' + num.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function formatDateIN(dateStr: string | Date | null | undefined): string {
  if (!dateStr) return '-';
  return new Date(dateStr).toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function todayISO(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

export function getStatusBadgeClass(status: string): string {
  const s = status?.toUpperCase() || '';
  if (['APPROVED', 'VERIFIED', 'COMPLETED', 'DELIVERED', 'RESOLVED', 'ACTIVE'].includes(s)) {
    return 'bg-emerald-100 text-emerald-800 border-emerald-200';
  }
  if (['PENDING_APPROVAL', 'UNVERIFIED', 'IN_TRANSIT', 'LOADING', 'PROMISED', 'OPEN', 'PARTIAL'].includes(s)) {
    return 'bg-amber-100 text-amber-800 border-amber-200';
  }
  if (['REJECTED', 'CANCELLED', 'DISPUTED', 'OVERDUE'].includes(s)) {
    return 'bg-rose-100 text-rose-800 border-rose-200';
  }
  if (['PLANNED', 'DRAFT', 'IN_PROGRESS', 'ADJUSTED'].includes(s)) {
    return 'bg-blue-100 text-blue-800 border-blue-200';
  }
  return 'bg-slate-100 text-slate-700 border-slate-200';
}
