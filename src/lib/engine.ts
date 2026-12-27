import {
  BudgetConfig,
  FuturePhaseId,
  LongTermPlanSheetRow,
  LongTermPlanSummary,
  MonthlyPlanRow,
  PhaseBudgetRow,
  PhaseRow,
  TripBucketRow,
  TripComputed,
} from '../types/budget';

const MONTH_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

function parseLocalDate(isoDate: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!year || month < 1 || month > 12 || day < 1 || day > 31) return null;
  return new Date(year, month - 1, day);
}

export function isMonthInRange(
  month: string,
  startMonth: string,
  endMonth: string,
): boolean {
  if (!startMonth || !endMonth) return false;
  return month >= startMonth && month <= endMonth;
}

export function getMonthDiffInclusive(
  startMonth: string,
  endMonth: string,
): number {
  const [sy, sm] = startMonth.split('-').map(Number);
  const [ey, em] = endMonth.split('-').map(Number);
  if (!sy || !sm || !ey || !em) return 1;
  return Math.max(1, (ey - sy) * 12 + (em - sm) + 1);
}

export function getPhaseForMonth(year: number, monthIndex: number): FuturePhaseId {
  if (year === 2027) {
    if (monthIndex >= 1 && monthIndex <= 5) return 'spring_2027_school';
    if (monthIndex >= 6 && monthIndex <= 7) return 'transition_summer_2027';
    if (monthIndex === 9 || monthIndex === 10) return 'ft_nomad';
    return 'ft_with_parents'; // Aug (8), Nov (11), Dec (12)
  }
  return 'ft_post_grad';
}

/**
 * Resolves the active phase for a calendar month `YYYY-MM`.
 * Custom / narrower phases (e.g. `ft_nomad_2028` for `2028-09..2028-09`)
 * automatically override broader phases like `ft_post_grad` (`2028-01..2030-12`).
 */
export function resolvePhaseIdForMonth(
  month: string,
  year: number,
  monthIndex: number,
  phases: PhaseRow[],
): FuturePhaseId {
  // 1. Check custom phases first (most specific / shortest range wins; ties go to latest added)
  const customMatches = phases.filter(
    (p) => p.isCustom && isMonthInRange(month, p.start_month, p.end_month),
  );
  if (customMatches.length > 0) {
    customMatches.sort((a, b) => {
      const durA = getMonthDiffInclusive(a.start_month, a.end_month);
      const durB = getMonthDiffInclusive(b.start_month, b.end_month);
      return durA - durB;
    });
    return customMatches[0].phase_id;
  }

  // 2. Fallback to core schedule if that phase still exists
  const defaultId = getPhaseForMonth(year, monthIndex);
  if (phases.some((p) => p.phase_id === defaultId)) {
    return defaultId;
  }

  // 3. Any remaining matching phase by range
  const rangeMatch = phases.find((p) =>
    isMonthInRange(month, p.start_month, p.end_month),
  );
  return rangeMatch?.phase_id ?? phases[0]?.phase_id ?? defaultId;
}

export function getPhaseTotals(
  phaseBudgets: PhaseBudgetRow[],
  phaseId: FuturePhaseId,
): {
  expenses: number;
  contrib_401k: number;
  contrib_ira: number;
  contrib_house_fund: number;
  giving: number;
  other_savings: number;
  savings_total: number;
} {
  let expenses = 0;
  let contrib_401k = 0;
  let contrib_ira = 0;
  let contrib_house_fund = 0;
  let giving = 0;
  let other_savings = 0;

  for (const row of phaseBudgets) {
    if (row.phase_id !== phaseId) continue;
    const type = row.type.toLowerCase();
    const cat = row.category.toLowerCase();

    if (type === 'expense') {
      expenses += row.monthly_amount;
    } else if (type === 'giving' || cat.includes('giving') || cat.includes('charity')) {
      giving += row.monthly_amount;
    } else if (type === 'savings') {
      if (cat.includes('401')) contrib_401k += row.monthly_amount;
      else if (cat.includes('ira')) contrib_ira += row.monthly_amount;
      else if (cat.includes('house')) contrib_house_fund += row.monthly_amount;
      else other_savings += row.monthly_amount;
    } else {
      expenses += row.monthly_amount;
    }
  }

  const savings_total = contrib_401k + contrib_ira + contrib_house_fund + other_savings;
  return {
    expenses,
    contrib_401k,
    contrib_ira,
    contrib_house_fund,
    giving,
    other_savings,
    savings_total,
  };
}

export function computeTrip(trip: TripBucketRow): TripComputed {
  const safeNights = Math.max(0, Math.round(trip.nights));
  const lodging_total = safeNights * trip.lodging_per_night;
  const daily_other_total = safeNights * trip.daily_other_rate;
  const gross_total =
    trip.flight_est + lodging_total + daily_other_total + trip.other_fixed_costs;
  const net_cost = gross_total - trip.offset_amount;
  const remaining_est = Math.max(0, net_cost - trip.actual_spent);

  const monthly_proration: Record<string, { nights: number; net_cost: number }> = {};

  if (trip.start_date && safeNights > 0) {
    const start = parseLocalDate(trip.start_date);
    if (start) {
      const nightsByMonth: Record<string, number> = {};
      for (let i = 0; i < safeNights; i++) {
        const d = new Date(
          start.getFullYear(),
          start.getMonth(),
          start.getDate() + i,
        );
        const key = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
        nightsByMonth[key] = (nightsByMonth[key] ?? 0) + 1;
      }

      for (const [monthKey, monthNights] of Object.entries(nightsByMonth)) {
        monthly_proration[monthKey] = {
          nights: monthNights,
          net_cost: net_cost * (monthNights / safeNights),
        };
      }
    }
  } else if (trip.start_date && safeNights === 0) {
    const start = parseLocalDate(trip.start_date);
    if (start) {
      const key = `${start.getFullYear()}-${pad2(start.getMonth() + 1)}`;
      monthly_proration[key] = { nights: 0, net_cost };
    }
  }

  return {
    trip,
    lodging_total,
    daily_other_total,
    gross_total,
    net_cost,
    remaining_est,
    monthly_proration,
  };
}

/**
 * Pure 48-month projection engine (2027-01 through 2030-12) driven directly
 * by the live Google Sheet schema + any local custom/nomad phase overrides.
 */
export function computeLongTermPlan(
  config: BudgetConfig,
  phases: PhaseRow[],
  phaseBudgets: PhaseBudgetRow[],
  tripBuckets: TripBucketRow[],
  sheetPlan: LongTermPlanSheetRow[] = [],
): LongTermPlanSummary {
  const phaseMap = new Map(phases.map((p) => [p.phase_id, p]));
  const sheetPlanMap = new Map(sheetPlan.map((r) => [r.month, r]));
  const trips = tripBuckets.map(computeTrip);

  const activeTripsByMonth: Record<string, { total: number; names: string[] }> = {};
  let totalActiveTripNet2027 = 0;
  let totalActiveTripNetAll = 0;

  for (const computed of trips) {
    if (!computed.trip.is_active) continue;
    totalActiveTripNetAll += computed.net_cost;
    if (computed.trip.bucket_group.includes('2027')) {
      totalActiveTripNet2027 += computed.net_cost;
    }

    for (const [monthKey, entry] of Object.entries(computed.monthly_proration)) {
      if (!activeTripsByMonth[monthKey]) {
        activeTripsByMonth[monthKey] = { total: 0, names: [] };
      }
      activeTripsByMonth[monthKey].total += entry.net_cost;
      activeTripsByMonth[monthKey].names.push(computed.trip.trip_name);
    }
  }

  const rows: MonthlyPlanRow[] = [];
  let runningChecking = config.starting_checking_balance;
  let cum401k2027 = 0;
  let cumIra2027 = 0;
  let cumRetirement = 0;
  let cumHouseFund = 0;
  let floorBreachCount = 0;

  for (let year = 2027; year <= 2030; year++) {
    for (let monthIndex = 1; monthIndex <= 12; monthIndex++) {
      const month = `${year}-${pad2(monthIndex)}`;
      const label = `${MONTH_SHORT[monthIndex - 1]} '${String(year).slice(2)}`;
      const phaseId = resolvePhaseIdForMonth(month, year, monthIndex, phases);
      const phase = phaseMap.get(phaseId);
      const phaseLabel = phase?.label ?? phaseId;
      const totals = getPhaseTotals(phaseBudgets, phaseId);

      // Real cash flow: $0 recurring through 2027-06, full FT recurring from 2027-07 onward
      // (avoids using the $2,400 editor average for transition_summer_2027)
      const isPreFt = year === 2027 && monthIndex <= 6 && !phase?.isCustom;
      const ftPhaseIncome =
        phaseMap.get('ft_with_parents')?.recurring_income ||
        phaseMap.get('ft_post_grad')?.recurring_income ||
        phase?.recurring_income ||
        0;
      const recurring_income = isPreFt
        ? 0
        : phaseId === 'transition_summer_2027'
          ? ftPhaseIncome
          : phase?.recurring_income ?? ftPhaseIncome;

      const sheetRow = sheetPlanMap.get(month);
      const one_off_income =
        phase?.isCustom && phase.lump_sum_income > 0 && month === phase.start_month
          ? phase.lump_sum_income
          : sheetRow !== undefined
            ? sheetRow.one_off_income
            : month === '2027-01'
              ? phase?.lump_sum_income || config.gt_refund_spring_2027_est
              : 0;
      const total_income = recurring_income + one_off_income;

      const tripEntry = activeTripsByMonth[month];
      const active_trips_net = tripEntry ? tripEntry.total : 0;
      const active_trip_names = tripEntry ? tripEntry.names : [];

      const contrib_401k = isPreFt ? 0 : totals.contrib_401k;
      const contrib_ira = isPreFt ? 0 : totals.contrib_ira;
      const contrib_house_fund = isPreFt ? 0 : totals.contrib_house_fund;
      const giving = totals.giving;

      const net_cash_change =
        total_income -
        totals.expenses -
        active_trips_net -
        contrib_401k -
        contrib_ira -
        contrib_house_fund -
        giving;

      runningChecking += net_cash_change;
      if (year === 2027) {
        cum401k2027 += contrib_401k;
        cumIra2027 += contrib_ira;
      }
      cumRetirement += contrib_401k + contrib_ira;
      cumHouseFund += contrib_house_fund;

      const checking_floor_ok = runningChecking >= config.checking_floor;
      if (!checking_floor_ok) floorBreachCount += 1;

      rows.push({
        month,
        label,
        year,
        monthIndex,
        phaseId,
        phaseLabel,
        recurring_income,
        one_off_income,
        total_income,
        base_living_exp: totals.expenses,
        active_trips_net,
        active_trip_names,
        contrib_401k,
        contrib_ira,
        contrib_house_fund,
        giving,
        net_cash_change,
        ending_checking: runningChecking,
        checking_floor: config.checking_floor,
        checking_floor_ok,
        cum_401k_2027: cum401k2027,
        cum_ira_2027: cumIra2027,
        cum_retirement: cumRetirement,
        cum_house_fund: cumHouseFund,
      });
    }
  }

  let lowestBalanceRow = rows[0];
  for (const row of rows) {
    if (row.ending_checking < lowestBalanceRow.ending_checking) {
      lowestBalanceRow = row;
    }
  }

  return {
    rows,
    trips,
    lowestBalanceRow,
    floorBreachCount,
    floorOk: floorBreachCount === 0,
    dec2027Row: rows[11],
    dec2030Row: rows[47],
    totalActiveTripNet2027,
    totalActiveTripNetAll,
    contrib401k2027: cum401k2027,
    contribIra2027: cumIra2027,
    houseFundDec2030: cumHouseFund,
  };
}
