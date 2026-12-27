import {
  BudgetConfig,
  ConfigRow,
  DashboardMetricRow,
  FuturePhaseId,
  LongTermPlanSheetRow,
  PhaseBudgetRow,
  PhaseRow,
  SHEET_ID,
  SheetSnapshot,
  TransactionRow,
  TripBucketRow,
} from '../types/budget';
import { signOutGoogle } from './googleAuth';

const REQUIRED_CONFIG_KEYS: Array<keyof BudgetConfig> = [
  'checking_floor',
  'starting_checking_balance',
  'rent_monthly_current',
  'rent_end_date',
  'job_start_date',
  'irs_401k_limit_2027',
  'irs_ira_limit_2027',
  'gt_refund_spring_2027_est',
  'house_target_age',
  'house_down_payment_goal',
];

function parseNumber(val: unknown): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  if (val === null || val === undefined) return 0;
  const cleaned = String(val).replace(/[$,%\s,]/g, '').trim();
  if (!cleaned) return 0;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : 0;
}

function parseBoolean(val: unknown): boolean {
  if (typeof val === 'boolean') return val;
  const s = String(val ?? '').trim().toLowerCase();
  return s === 'true' || s === 'yes' || s === '1';
}

function parseString(val: unknown): string {
  if (val === null || val === undefined) return '';
  return String(val).trim();
}

function rowsToObjects(values: string[][]): Array<Record<string, string>> {
  if (values.length < 2) return [];
  const headers = values[0].map((h) => h.trim());
  return values.slice(1).map((row) => {
    const obj: Record<string, string> = {};
    headers.forEach((header, idx) => {
      obj[header] = row[idx] ?? '';
    });
    return obj;
  });
}

async function fetchTabRawValues(
  tabName: string,
  accessToken: string,
): Promise<string[][]> {
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}/values/${encodeURIComponent(
    tabName,
  )}?valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=FORMATTED_STRING`;

  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (res.status === 401) {
    signOutGoogle();
    throw new Error('Your Google session expired. Click "Connect Google Sheet" to sign in again.');
  }

  if (!res.ok) {
    const body = await res.text();
    throw new Error(
      `Sheets API error (${res.status}) reading "${tabName}". ${body.slice(0, 180)}`,
    );
  }

  const json = (await res.json()) as { values?: unknown[][] };
  return (json.values ?? []).map((row) =>
    row.map((cell) => (cell === null || cell === undefined ? '' : String(cell))),
  );
}

async function fetchTabValues(
  tabName: string,
  accessToken: string,
): Promise<Array<Record<string, string>>> {
  const raw = await fetchTabRawValues(tabName, accessToken);
  return rowsToObjects(raw);
}

async function batchUpdateRanges(
  accessToken: string,
  data: Array<{ range: string; values: unknown[][] }>,
): Promise<void> {
  if (!data.length) return;

  const url = `https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}/values:batchUpdate`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      valueInputOption: 'USER_ENTERED',
      data,
    }),
  });

  if (res.status === 401) {
    signOutGoogle();
    throw new Error('Your Google session expired. Sign in again to save changes.');
  }

  if (res.status === 403) {
    throw new Error(
      'Missing write permission. Click Sign Out and reconnect to approve Google Sheets edit access.',
    );
  }

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Sheets write failed (${res.status}): ${body.slice(0, 180)}`);
  }
}

function findRowNumber(
  rawValues: string[][],
  headerName: string,
  matchValue: string,
): number {
  if (rawValues.length < 2) return -1;
  const colIndex = rawValues[0].findIndex((h) => h.trim() === headerName);
  if (colIndex === -1) return -1;

  for (let i = 1; i < rawValues.length; i++) {
    if ((rawValues[i][colIndex] ?? '').trim() === matchValue.trim()) {
      return i + 1; // 1-based sheet row number
    }
  }
  return -1;
}

function colIndexToLetter(index: number): string {
  let result = '';
  let n = index;
  while (n >= 0) {
    result = String.fromCharCode((n % 26) + 65) + result;
    n = Math.floor(n / 26) - 1;
  }
  return result;
}

function buildConfig(rows: ConfigRow[]): {
  config: BudgetConfig;
  missingConfigKeys: string[];
} {
  const map = new Map<string, string | number>();
  for (const r of rows) {
    map.set(r.key, r.value);
  }

  const missingConfigKeys = REQUIRED_CONFIG_KEYS.filter((k) => !map.has(k));

  const config: BudgetConfig = {
    checking_floor: parseNumber(map.get('checking_floor')),
    starting_checking_balance: parseNumber(map.get('starting_checking_balance')),
    rent_monthly_current: parseNumber(map.get('rent_monthly_current')),
    rent_end_date: parseString(map.get('rent_end_date')),
    job_start_date: parseString(map.get('job_start_date')),
    irs_401k_limit_2027: parseNumber(map.get('irs_401k_limit_2027')),
    irs_ira_limit_2027: parseNumber(map.get('irs_ira_limit_2027')),
    gt_refund_spring_2027_est: parseNumber(map.get('gt_refund_spring_2027_est')),
    house_target_age: parseNumber(map.get('house_target_age')),
    house_down_payment_goal: parseNumber(map.get('house_down_payment_goal')),
  };

  return { config, missingConfigKeys };
}

/**
 * Authenticated loader from the Google Sheet
 * (2027 Budget & Trip Bucket Tracker (DB v1)).
 * Ignores `transactions` for v1. Never falls back to mock data.
 */
export async function loadSheetSnapshot(accessToken: string): Promise<SheetSnapshot> {
  const [
    rawConfig,
    rawPhases,
    rawPhaseBudgets,
    rawTrips,
    rawTransactions,
    rawLongTermPlan,
    rawDashboard,
  ] = await Promise.all([
    fetchTabValues('config', accessToken),
    fetchTabValues('phases', accessToken),
    fetchTabValues('phase_budgets', accessToken),
    fetchTabValues('trip_buckets', accessToken),
    fetchTabValues('transactions', accessToken),
    fetchTabValues('long_term_plan', accessToken),
    fetchTabValues('dashboard', accessToken),
  ]);

  const configRows: ConfigRow[] = rawConfig.map((r) => ({
    key: parseString(r.key),
    value: parseString(r.value),
    unit: parseString(r.unit),
    notes: parseString(r.notes),
  }));

  const { config, missingConfigKeys } = buildConfig(configRows);

  const phases: PhaseRow[] = rawPhases
    .filter((r) => r.phase_id)
    .map((r) => ({
      phase_id: parseString(r.phase_id) as FuturePhaseId,
      label: parseString(r.label) || parseString(r.phase_id),
      start_month: parseString(r.start_month),
      end_month: parseString(r.end_month),
      duration_months: parseNumber(r.duration_months),
      recurring_income: parseNumber(r.recurring_income),
      lump_sum_income: parseNumber(r.lump_sum_income),
      effective_monthly_income: parseNumber(r.effective_monthly_income),
      notes: parseString(r.notes),
    }));

  const phaseBudgets: PhaseBudgetRow[] = rawPhaseBudgets
    .filter((r) => r.phase_id && r.category)
    .map((r) => ({
      id: parseString(r.id) || `${parseString(r.phase_id)}_${parseString(r.category)}`,
      phase_id: parseString(r.phase_id) as FuturePhaseId,
      type: parseString(r.type) || 'expense',
      category: parseString(r.category),
      monthly_amount: parseNumber(r.monthly_amount),
      notes: parseString(r.notes),
    }));

  const tripBuckets: TripBucketRow[] = rawTrips
    .filter((r) => r.trip_id)
    .map((r) => ({
      trip_id: parseString(r.trip_id),
      trip_name: parseString(r.trip_name) || parseString(r.trip_id),
      is_active: parseBoolean(r.is_active),
      bucket_group: parseString(r.bucket_group) || 'future_backlog',
      start_date: parseString(r.start_date),
      end_date: parseString(r.end_date),
      nights: parseNumber(r.nights),
      flight_est: parseNumber(r.flight_est),
      lodging_per_night: parseNumber(r.lodging_per_night),
      daily_other_rate: parseNumber(r.daily_other_rate),
      other_fixed_costs: parseNumber(r.other_fixed_costs),
      gross_total: parseNumber(r.gross_total),
      offset_amount: parseNumber(r.offset_amount),
      net_cost: parseNumber(r.net_cost),
      actual_spent: parseNumber(r.actual_spent),
      confidence: parseString(r.confidence) || 'estimated',
    }));

  const sheetPlan: LongTermPlanSheetRow[] = rawLongTermPlan
    .filter((r) => r.month)
    .map((r) => ({
      month: parseString(r.month),
      phase: parseString(r.phase) as FuturePhaseId,
      recurring_income: parseNumber(r.recurring_income),
      one_off_income: parseNumber(r.one_off_income),
      base_living_exp: parseNumber(r.base_living_exp),
      active_trips_net: parseNumber(r.active_trips_net),
      contrib_401k: parseNumber(r.contrib_401k),
      contrib_ira: parseNumber(r.contrib_ira),
      contrib_house_fund: parseNumber(r.contrib_house_fund),
      giving: parseNumber(r.giving),
      net_cash_change: parseNumber(r.net_cash_change),
      ending_checking: parseNumber(r.ending_checking),
      checking_floor_ok: parseBoolean(r.checking_floor_ok),
      cum_retirement: parseNumber(r.cum_retirement),
      cum_house_fund: parseNumber(r.cum_house_fund),
    }));

  const transactions: TransactionRow[] = rawTransactions
    .filter((r) => r.tx_id || r.month)
    .map((r) => ({
      tx_id: parseString(r.tx_id),
      tx_date: parseString(r.tx_date),
      month: parseString(r.month),
      description: parseString(r.description),
      amount: parseNumber(r.amount),
      type: parseString(r.type) || 'expense',
      category: parseString(r.category) || 'Uncategorized',
      phase: (parseString(r.phase) || 'historical') as TransactionRow['phase'],
      trip_id: parseString(r.trip_id),
    }));

  const dashboardMetrics: DashboardMetricRow[] = rawDashboard
    .filter((r) => r.Metric)
    .map((r) => ({
      Metric: parseString(r.Metric),
      Value: parseString(r.Value),
      Notes: parseString(r.Notes),
    }));

  return {
    config,
    configRows,
    phases,
    phaseBudgets,
    tripBuckets,
    transactions,
    sheetPlan,
    dashboardMetrics,
    loadedAt: new Date().toISOString(),
    missingConfigKeys,
  };
}

/**
 * Targeted write: updates only `value` column for the matching key in `config`.
 */
export async function updateConfigCell(
  accessToken: string,
  key: keyof BudgetConfig,
  value: number | string,
): Promise<void> {
  const raw = await fetchTabRawValues('config', accessToken);
  const rowNum = findRowNumber(raw, 'key', key);
  const valueCol = raw[0]?.findIndex((h) => h.trim() === 'value') ?? -1;
  if (rowNum === -1 || valueCol === -1) {
    throw new Error(`Could not find config key "${key}" in sheet.`);
  }
  const range = `config!${colIndexToLetter(valueCol)}${rowNum}`;
  await batchUpdateRanges(accessToken, [{ range, values: [[value]] }]);
}

/**
 * Targeted write: updates only `monthly_amount` for the matching row in `phase_budgets`.
 */
export async function updatePhaseBudgetCell(
  accessToken: string,
  id: string,
  monthlyAmount: number,
): Promise<void> {
  const raw = await fetchTabRawValues('phase_budgets', accessToken);
  const rowNum = findRowNumber(raw, 'id', id);
  const amountCol = raw[0]?.findIndex((h) => h.trim() === 'monthly_amount') ?? -1;
  if (rowNum === -1 || amountCol === -1) {
    throw new Error(`Could not find phase_budgets row "${id}" in sheet.`);
  }
  const range = `phase_budgets!${colIndexToLetter(amountCol)}${rowNum}`;
  await batchUpdateRanges(accessToken, [{ range, values: [[monthlyAmount]] }]);
}

// Editable raw-input columns in `trip_buckets` (deliberately excludes `gross_total` and `net_cost` formulas)
const WRITABLE_TRIP_COLUMNS = new Set<keyof TripBucketRow>([
  'trip_name',
  'is_active',
  'bucket_group',
  'start_date',
  'end_date',
  'nights',
  'flight_est',
  'lodging_per_night',
  'daily_other_rate',
  'other_fixed_costs',
  'offset_amount',
  'actual_spent',
  'confidence',
]);

/**
 * Targeted write: updates only the patched raw-input cells for the matching `trip_id`.
 * Never overwrites formula columns (`gross_total`, `net_cost`).
 */
export async function updateTripBucketCells(
  accessToken: string,
  tripId: string,
  patch: Partial<TripBucketRow>,
): Promise<void> {
  const raw = await fetchTabRawValues('trip_buckets', accessToken);
  const rowNum = findRowNumber(raw, 'trip_id', tripId);
  if (rowNum === -1) {
    throw new Error(`Could not find trip "${tripId}" in trip_buckets.`);
  }

  const headers = raw[0].map((h) => h.trim());
  const updates: Array<{ range: string; values: unknown[][] }> = [];

  for (const [key, value] of Object.entries(patch)) {
    if (!WRITABLE_TRIP_COLUMNS.has(key as keyof TripBucketRow)) continue;
    const colIdx = headers.indexOf(key);
    if (colIdx === -1) continue;
    const range = `trip_buckets!${colIndexToLetter(colIdx)}${rowNum}`;
    updates.push({ range, values: [[value]] });
  }

  await batchUpdateRanges(accessToken, updates);
}

async function clearRanges(accessToken: string, ranges: string[]): Promise<void> {
  if (!ranges.length) return;
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}/values:batchClear`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ ranges }),
  });

  if (res.status === 401) {
    signOutGoogle();
    throw new Error('Your Google session expired. Sign in again to save changes.');
  }
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Sheets clear failed (${res.status}): ${body.slice(0, 180)}`);
  }
}

/**
 * Explicit confirmed save for `phases` and `phase_budgets` tabs.
 * Maps every row by the Sheet's existing header row so column order is always preserved.
 */
export async function savePhasesToSheet(
  accessToken: string,
  phases: PhaseRow[],
  phaseBudgets: PhaseBudgetRow[],
): Promise<void> {
  const [rawPhases, rawBudgets] = await Promise.all([
    fetchTabRawValues('phases', accessToken),
    fetchTabRawValues('phase_budgets', accessToken),
  ]);

  const phaseHeaders = (rawPhases[0] ?? [
    'phase_id',
    'label',
    'start_month',
    'end_month',
    'duration_months',
    'recurring_income',
    'lump_sum_income',
    'effective_monthly_income',
    'notes',
  ]).map((h) => h.trim());

  const budgetHeaders = (rawBudgets[0] ?? [
    'id',
    'phase_id',
    'type',
    'category',
    'monthly_amount',
    'notes',
  ]).map((h) => h.trim());

  const phaseRowsValues = phases.map((p) => {
    const record: Record<string, unknown> = {
      phase_id: p.phase_id,
      label: p.label,
      start_month: p.start_month,
      end_month: p.end_month,
      duration_months: p.duration_months,
      recurring_income: p.recurring_income,
      lump_sum_income: p.lump_sum_income,
      effective_monthly_income: p.effective_monthly_income,
      notes: p.notes ?? '',
    };
    return phaseHeaders.map((h) => record[h] ?? '');
  });

  const budgetRowsValues = phaseBudgets.map((b) => {
    const record: Record<string, unknown> = {
      id: b.id,
      phase_id: b.phase_id,
      type: b.type,
      category: b.category,
      monthly_amount: b.monthly_amount,
      notes: b.notes ?? '',
    };
    return budgetHeaders.map((h) => record[h] ?? '');
  });

  const rangesToClear: string[] = [];
  if (rawPhases.length > 1) {
    rangesToClear.push(
      `phases!A2:${colIndexToLetter(phaseHeaders.length - 1)}${rawPhases.length}`,
    );
  }
  if (rawBudgets.length > 1) {
    rangesToClear.push(
      `phase_budgets!A2:${colIndexToLetter(budgetHeaders.length - 1)}${rawBudgets.length}`,
    );
  }
  await clearRanges(accessToken, rangesToClear);

  const updates: Array<{ range: string; values: unknown[][] }> = [];
  if (phaseRowsValues.length > 0) {
    updates.push({
      range: `phases!A2:${colIndexToLetter(phaseHeaders.length - 1)}${phaseRowsValues.length + 1}`,
      values: phaseRowsValues,
    });
  }
  if (budgetRowsValues.length > 0) {
    updates.push({
      range: `phase_budgets!A2:${colIndexToLetter(budgetHeaders.length - 1)}${budgetRowsValues.length + 1}`,
      values: budgetRowsValues,
    });
  }
  await batchUpdateRanges(accessToken, updates);
}
