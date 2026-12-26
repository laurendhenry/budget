export function formatCurrency(
  value: number,
  options?: { signed?: boolean; decimals?: number },
): string {
  const decimals = options?.decimals ?? 0;
  const abs = Math.abs(value);
  const formatted = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(abs);

  if (value < 0) return `-${formatted}`;
  if (options?.signed && value > 0) return `+${formatted}`;
  return formatted;
}

export function formatShortCurrency(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1000) {
    const k = abs / 1000;
    return `${sign}$${k >= 10 ? k.toFixed(0) : k.toFixed(1)}k`;
  }
  return `${sign}$${Math.round(abs)}`;
}

export function formatDateRange(
  start: string | null,
  end: string | null,
): string {
  if (!start) return 'Unscheduled';
  const fmt = (iso: string) => {
    const parts = iso.split('-').map(Number);
    if (parts.length !== 3) return iso;
    const d = new Date(parts[0], parts[1] - 1, parts[2]);
    return d.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  };
  if (!end || end === start) return fmt(start);
  const startParts = start.split('-').map(Number);
  const endParts = end.split('-').map(Number);
  const s = new Date(startParts[0], startParts[1] - 1, startParts[2]);
  const e = new Date(endParts[0], endParts[1] - 1, endParts[2]);
  if (s.getFullYear() === e.getFullYear()) {
    const sStr = s.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
    });
    const eStr = e.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
    return `${sStr} – ${eStr}`;
  }
  return `${fmt(start)} – ${fmt(end)}`;
}

export function formatMonthShort(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return monthKey;
  const d = new Date(y, m - 1, 1);
  return d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
}

export function clampPercent(value: number, max: number): number {
  if (max <= 0) return 0;
  return Math.max(0, Math.min(100, (value / max) * 100));
}
