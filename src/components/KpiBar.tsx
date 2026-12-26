import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { clampPercent, formatCurrency } from '../lib/format';
import { BudgetConfig, LongTermPlanSummary } from '../types/budget';

interface KpiBarProps {
  config: BudgetConfig;
  summary: LongTermPlanSummary;
}

export function KpiBar({ config, summary }: KpiBarProps) {
  const pct401k = clampPercent(summary.contrib401k2027, config.irs_401k_limit_2027);
  const pctIra = clampPercent(summary.contribIra2027, config.irs_ira_limit_2027);
  const pctHouse = clampPercent(summary.houseFundDec2030, config.house_down_payment_goal);

  return (
    <section
      aria-label="Key Financial Metrics"
      className="grid grid-cols-1 divide-y divide-zinc-800 rounded-xl border border-zinc-800 bg-zinc-900/70 sm:grid-cols-2 lg:grid-cols-5 lg:divide-x lg:divide-y-0"
    >
      <div className="px-4 py-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
            Floor Status
          </span>
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
              summary.floorOk
                ? 'bg-emerald-500/10 text-emerald-400'
                : 'bg-rose-500/10 text-rose-400'
            }`}
          >
            {summary.floorOk ? (
              <CheckCircle2 className="h-3 w-3" />
            ) : (
              <AlertTriangle className="h-3 w-3" />
            )}
            {summary.floorOk ? 'OK' : 'BREACH'}
          </span>
        </div>
        <div
          className={`num mt-1.5 text-lg font-semibold ${
            summary.floorOk ? 'text-zinc-100' : 'text-rose-400'
          }`}
        >
          {formatCurrency(summary.lowestBalanceRow.ending_checking)}
        </div>
        <p className="mt-0.5 text-[11px] text-zinc-500">
          Low in {summary.lowestBalanceRow.label} · floor{' '}
          {formatCurrency(config.checking_floor)}
          {!summary.floorOk && (
            <span className="ml-1 text-rose-400">({summary.floorBreachCount} mo)</span>
          )}
        </p>
      </div>

      <div className="px-4 py-3.5">
        <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
          Dec 2027 Checking
        </span>
        <div
          className={`num mt-1.5 text-lg font-semibold ${
            summary.dec2027Row.ending_checking >= config.checking_floor
              ? 'text-zinc-100'
              : 'text-rose-400'
          }`}
        >
          {formatCurrency(summary.dec2027Row.ending_checking)}
        </div>
        <p className="mt-0.5 text-[11px] text-zinc-500">
          2027 trips: <span className="num">{formatCurrency(summary.totalActiveTripNet2027)}</span>
        </p>
      </div>

      <div className="px-4 py-3.5">
        <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
          Dec 2030 Checking
        </span>
        <div
          className={`num mt-1.5 text-lg font-semibold ${
            summary.dec2030Row.ending_checking >= config.checking_floor
              ? 'text-zinc-100'
              : 'text-rose-400'
          }`}
        >
          {formatCurrency(summary.dec2030Row.ending_checking)}
        </div>
        <p className="mt-0.5 text-[11px] text-zinc-500">
          Retirement:{' '}
          <span className="num">{formatCurrency(summary.dec2030Row.cum_retirement)}</span>
        </p>
      </div>

      <div className="px-4 py-3.5">
        <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
          2027 IRS Limits
        </span>
        <div className="mt-2 space-y-2">
          <div>
            <div className="flex justify-between text-[11px] text-zinc-400">
              <span>401(k)</span>
              <span className="num text-zinc-300">
                {formatCurrency(summary.contrib401k2027)} /{' '}
                {formatCurrency(config.irs_401k_limit_2027)}
              </span>
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-zinc-800">
              <div
                className="h-full rounded-full bg-emerald-500 transition-all"
                style={{ width: `${pct401k}%` }}
              />
            </div>
          </div>
          <div>
            <div className="flex justify-between text-[11px] text-zinc-400">
              <span>IRA</span>
              <span className="num text-zinc-300">
                {formatCurrency(summary.contribIra2027)} /{' '}
                {formatCurrency(config.irs_ira_limit_2027)}
              </span>
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-zinc-800">
              <div
                className="h-full rounded-full bg-emerald-500 transition-all"
                style={{ width: `${pctIra}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      <div className="px-4 py-3.5 sm:col-span-2 lg:col-span-1">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
            House at {config.house_target_age}
          </span>
          <span className="num text-[11px] font-medium text-emerald-400">
            {Math.round(pctHouse)}%
          </span>
        </div>
        <div className="num mt-1.5 text-lg font-semibold text-zinc-100">
          {formatCurrency(summary.houseFundDec2030)}
        </div>
        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-zinc-800">
          <div
            className="h-full rounded-full bg-emerald-500 transition-all"
            style={{ width: `${pctHouse}%` }}
          />
        </div>
        <p className="mt-1 text-[11px] text-zinc-500">
          Goal {formatCurrency(config.house_down_payment_goal)}
        </p>
      </div>
    </section>
  );
}
