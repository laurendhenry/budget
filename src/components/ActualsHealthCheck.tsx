import { useMemo, useState } from 'react';
import { clampPercent, formatCurrency, formatMonthShort } from '../lib/format';
import { getPhaseForMonth } from '../lib/engine';
import {
  FuturePhaseId,
  PhaseBudgetRow,
  PhaseRow,
  TransactionRow,
} from '../types/budget';

interface ActualsHealthCheckProps {
  transactions: TransactionRow[];
  phases: PhaseRow[];
  phaseBudgets: PhaseBudgetRow[];
}

export function ActualsHealthCheck({
  transactions,
  phases,
  phaseBudgets,
}: ActualsHealthCheckProps) {
  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    for (const tx of transactions) {
      if (tx.month && tx.amount < 0) set.add(tx.month);
    }
    return Array.from(set).sort().reverse(); // latest first
  }, [transactions]);

  const [selectedMonth, setSelectedMonth] = useState<string>('');
  const activeMonth =
    selectedMonth && availableMonths.includes(selectedMonth)
      ? selectedMonth
      : availableMonths[0] ?? '';

  const comparison = useMemo(() => {
    if (!activeMonth) return null;

    const [yStr, mStr] = activeMonth.split('-');
    const year = Number(yStr);
    const monthIndex = Number(mStr);
    const isHistorical = year < 2027;
    const phaseId: FuturePhaseId = isHistorical
      ? 'spring_2027_school'
      : getPhaseForMonth(year, monthIndex);
    const phaseLabel =
      phases.find((p) => p.phase_id === phaseId)?.label ?? phaseId;

    // Expense caps for this phase
    const caps = new Map<string, number>();
    for (const row of phaseBudgets) {
      if (row.phase_id === phaseId && row.type.toLowerCase() === 'expense') {
        caps.set(row.category, row.monthly_amount);
      }
    }

    // Actual expenses for this month (exclude trips from base living check? keep Travel visible)
    const actuals = new Map<string, number>();
    let txCount = 0;
    for (const tx of transactions) {
      if (tx.month !== activeMonth || tx.amount >= 0) continue;
      if (tx.trip_id) continue; // trip-tagged spend lives on Trip Buckets
      const cat = tx.category || 'Uncategorized';
      actuals.set(cat, (actuals.get(cat) ?? 0) + Math.abs(tx.amount));
      txCount += 1;
    }

    const categories = Array.from(
      new Set([...Array.from(caps.keys()), ...Array.from(actuals.keys())]),
    );

    const rows = categories
      .map((category) => {
        const cap = caps.get(category) ?? 0;
        const spent = actuals.get(category) ?? 0;
        const delta = spent - cap;
        return {
          category,
          cap,
          spent,
          delta,
          over: cap > 0 ? spent > cap : spent > 0,
        };
      })
      .filter((r) => r.cap > 0 || r.spent > 0)
      .sort((a, b) => b.spent - a.spent);

    const totalCap = rows.reduce((s, r) => s + r.cap, 0);
    const totalSpent = rows.reduce((s, r) => s + r.spent, 0);

    return {
      isHistorical,
      phaseLabel,
      txCount,
      rows,
      totalCap,
      totalSpent,
      totalDelta: totalSpent - totalCap,
    };
  }, [activeMonth, transactions, phases, phaseBudgets]);

  if (!availableMonths.length || !comparison) {
    return null;
  }

  return (
    <section className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-zinc-100">
            Spending vs. Budget
          </h2>
          <p className="text-xs text-zinc-500">
            {comparison.txCount} non-trip txns · compared to{' '}
            <span className="text-zinc-300">{comparison.phaseLabel}</span> caps
            {comparison.isHistorical ? ' (baseline)' : ''}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="text-right text-xs">
            <span className="num font-semibold text-zinc-100">
              {formatCurrency(comparison.totalSpent)}
            </span>{' '}
            <span className="text-zinc-500">
              / {formatCurrency(comparison.totalCap)}
            </span>
          </div>
          <select
            value={activeMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            aria-label="Select month for actual spending"
            className="num rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1 text-xs text-zinc-200 outline-none focus:border-emerald-500/70"
          >
            {availableMonths.slice(0, 18).map((m) => (
              <option key={m} value={m}>
                {formatMonthShort(m)}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
        {comparison.rows.map((row) => {
          const denom = Math.max(row.cap, row.spent, 1);
          const pct = clampPercent(row.spent, denom);
          return (
            <div key={row.category}>
              <div className="flex items-center justify-between text-xs">
                <span className="text-zinc-300">{row.category}</span>
                <span
                  className={`num ${
                    row.over ? 'text-rose-400' : 'text-zinc-400'
                  }`}
                >
                  {formatCurrency(row.spent)}
                  {row.cap > 0 ? ` / ${formatCurrency(row.cap)}` : ' (no cap)'}
                </span>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-zinc-800">
                <div
                  className={`h-full rounded-full transition-all ${
                    row.over ? 'bg-rose-500' : 'bg-emerald-500'
                  }`}
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
