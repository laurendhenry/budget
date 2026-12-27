export const SHEET_ID = '1Jv7qEgXpvADpKGfoNb-SR72zXTMQg9N5zPqpCd4WsmU';
export const SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/edit`;

export type BudgetCategory =
  | 'Housing'
  | 'Groceries'
  | 'Eating Out'
  | 'Gas'
  | 'Travel'
  | 'Shopping'
  | 'Fun'
  | 'Health'
  | 'Academic'
  | 'Unplanned';

export type FuturePhaseId = string;

export type PhaseId = 'historical' | FuturePhaseId;

export interface ConfigRow {
  key: string;
  value: string | number;
  unit: string;
  notes: string;
}

export interface PhaseRow {
  phase_id: FuturePhaseId;
  label: string;
  start_month: string; // YYYY-MM
  end_month: string; // YYYY-MM
  duration_months: number;
  recurring_income: number;
  lump_sum_income: number;
  effective_monthly_income: number;
  notes: string;
  isCustom?: boolean;
}

export interface PhaseBudgetRow {
  id: string;
  phase_id: FuturePhaseId;
  type: 'expense' | 'savings' | 'giving' | string;
  category: string;
  monthly_amount: number;
  notes: string;
}

export interface TripBucketRow {
  trip_id: string;
  trip_name: string;
  is_active: boolean;
  bucket_group: string; // confirmed_2027 | optional_2027 | nomad_2027 | future_backlog
  start_date: string; // YYYY-MM-DD or ""
  end_date: string; // YYYY-MM-DD or ""
  nights: number;
  flight_est: number;
  lodging_per_night: number;
  daily_other_rate: number;
  other_fixed_costs: number;
  gross_total: number;
  offset_amount: number;
  net_cost: number;
  actual_spent: number;
  confidence: string; // placeholder | estimated | confirmed
}

export interface LongTermPlanSheetRow {
  month: string;
  phase: FuturePhaseId;
  recurring_income: number;
  one_off_income: number;
  base_living_exp: number;
  active_trips_net: number;
  contrib_401k: number;
  contrib_ira: number;
  contrib_house_fund: number;
  giving: number;
  net_cash_change: number;
  ending_checking: number;
  checking_floor_ok: boolean;
  cum_retirement: number;
  cum_house_fund: number;
}

export interface DashboardMetricRow {
  Metric: string;
  Value: string | number;
  Notes: string;
}

export interface TransactionRow {
  tx_id: string;
  tx_date: string;
  month: string;
  description: string;
  amount: number; // negative = expense, positive = income/reimbursement
  type: string;
  category: string;
  phase: PhaseId;
  trip_id: string;
}

export interface BudgetConfig {
  checking_floor: number;
  starting_checking_balance: number;
  rent_monthly_current: number;
  rent_end_date: string;
  job_start_date: string;
  irs_401k_limit_2027: number;
  irs_ira_limit_2027: number;
  gt_refund_spring_2027_est: number;
  house_target_age: number;
  house_down_payment_goal: number;
}

export interface SheetSnapshot {
  config: BudgetConfig;
  configRows: ConfigRow[];
  phases: PhaseRow[];
  phaseBudgets: PhaseBudgetRow[];
  tripBuckets: TripBucketRow[];
  transactions: TransactionRow[];
  sheetPlan: LongTermPlanSheetRow[];
  dashboardMetrics: DashboardMetricRow[];
  loadedAt: string;
  missingConfigKeys: string[];
}

export interface TripComputed {
  trip: TripBucketRow;
  lodging_total: number;
  daily_other_total: number;
  gross_total: number;
  net_cost: number;
  remaining_est: number;
  monthly_proration: Record<string, { nights: number; net_cost: number }>;
}

export interface MonthlyPlanRow {
  month: string;
  label: string;
  year: number;
  monthIndex: number;
  phaseId: FuturePhaseId;
  phaseLabel: string;
  recurring_income: number;
  one_off_income: number;
  total_income: number;
  base_living_exp: number;
  active_trips_net: number;
  active_trip_names: string[];
  contrib_401k: number;
  contrib_ira: number;
  contrib_house_fund: number;
  giving: number;
  net_cash_change: number;
  ending_checking: number;
  checking_floor: number;
  checking_floor_ok: boolean;
  cum_401k_2027: number;
  cum_ira_2027: number;
  cum_retirement: number;
  cum_house_fund: number;
}

export interface LongTermPlanSummary {
  rows: MonthlyPlanRow[];
  trips: TripComputed[];
  lowestBalanceRow: MonthlyPlanRow;
  floorBreachCount: number;
  floorOk: boolean;
  dec2027Row: MonthlyPlanRow;
  dec2030Row: MonthlyPlanRow;
  totalActiveTripNet2027: number;
  totalActiveTripNetAll: number;
  contrib401k2027: number;
  contribIra2027: number;
  houseFundDec2030: number;
}
