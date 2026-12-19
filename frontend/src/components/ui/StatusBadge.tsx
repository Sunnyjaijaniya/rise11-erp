import { getStatusBadgeClass } from '../../lib/format';

export function StatusBadge({ status }: { status: string }) {
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border whitespace-nowrap ${getStatusBadgeClass(
        status
      )}`}
    >
      {status.replace(/_/g, ' ')}
    </span>
  );
}
