function formatBdtNumber(minor: number): string {
  const taka = minor / 100;
  return taka.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/** Formats integer minor units (poisha) with the taka symbol ৳. */
export function formatTaka(minor: number): string {
  const sign = minor < 0 ? '-' : '';
  return `${sign}৳${formatBdtNumber(Math.abs(minor))}`;
}

/** Formats integer minor units (poisha) with BDT code. */
export function formatBdt(minor: number): string {
  const sign = minor < 0 ? '-' : '';
  return `${sign}BDT ${formatBdtNumber(Math.abs(minor))}`;
}

/** Parses a taka string ("1250", "1250.50") into integer poisha, or null. */
export function parseTaka(input: string): number | null {
  const cleaned = input.replace(/,/g, '').trim();
  if (!cleaned) return null;
  const value = Number.parseFloat(cleaned);
  if (!Number.isFinite(value) || value < 0) return null;
  return Math.round(value * 100);
}

/** Parses a signed taka string (can be negative for adjustments). */
export function parseSignedTaka(input: string): number | null {
  const cleaned = input.replace(/,/g, '').trim();
  if (!cleaned) return null;
  const value = Number.parseFloat(cleaned);
  if (!Number.isFinite(value)) return null;
  return Math.round(value * 100);
}

export function formatDate(value?: string | null): string {
  if (!value) return '—';
  return new Date(value).toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateTime(value?: string | null): string {
  if (!value) return '—';
  return new Date(value).toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
