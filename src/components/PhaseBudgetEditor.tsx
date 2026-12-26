import { useMemo, useState } from 'react';
import { getPhaseTotals } from '../lib/engine';
import { formatCurrency } from '../lib/format';
import {
  FuturePhaseId,
  MonthlyPlanRow,
  PhaseBudgetRow,
  PhaseRow,
} from '../types/budget';

interface PhaseBudgetEditorProps {
  phases: PhaseRow[];
  phaseBudgets: PhaseBudgetRow[];
  planRows: MonthlyPlanRow[];
  onUpdateRow: (id: string, monthlyAmount: number) => void;
}

export function PhaseBudgetEditor({
  phases,
  phaseBudgets,
  planRows,
  onUpdateRow,
}: PhaseBudgetEditorProps) {
  const [view, setView] = useState<'matrix' | 'single'>('matrix');
  const [selectedPhaseId, setSelectedPhaseId] = useState<FuturePhaseId>(
    phases[0]?.phase_id ?? 'spring_2027_school',
  );

  const activePhase = phases.find((p) => p.phase_id === selectedPhaseId) ?? phases[0];

  const { expenseCategories, savingsCategories } = useMemo(() => {
    const exp: string[] = [];
    const sav: string[] = [];
    for (const r of phaseBudgets) {
      const t = r.type.toLowerCase();
      if (t === 'savings' || t === 'giving') {
        if (!sav.includes(r.category)) sav.push(r.category);
      } else {
        if (!exp.includes(r.category)) exp.push(r.category);
      }
    }
    return { expenseCategories: exp, savingsCategories: sav };
  }, [phaseBudgets]);

  // Average monthly active trip cost per phase (read-only overlay)
  const tripOverlayAvgByPhase = useMemo(() => {
    const map = new Map<FuturePhaseId, number>();
    for (const phase of phases) {
      const matching = planRows.filter((r) => r.phaseId === phase.phase_id);
      const totalTrips = matching.reduce((s, r) => s + r.active_trips_net, 0);
      const months = matching.length || phase.duration_months || 1;
      map.set(phase.phase_id, totalTrips / months);
    }
    return map;
  }, [phases, planRows]);

  const findRow = (phaseId: FuturePhaseId, category: string) =>
    phaseBudgets.find((r) => r.phase_id === phaseId && r.category === category);

  const handleInput = (phaseId: FuturePhaseId, category: string, raw: string) => {
    const row = findRow(phaseId, category);
    if (!row) return;
    const parsed = Number(raw);
    onUpdateRow(row.id, Number.isFinite(parsed) ? Math.max(0, parsed) : 0);
  };

  const getUnassigned = (phase: PhaseRow) => {
    const t = getPhaseTotals(phaseBudgets, phase.phase_id);
    return phase.effective_monthly_income - t.expenses - t.savings_total - t.giving;
  };

  const getTripOverlayAvg = (phase: PhaseRow) =>
    tripOverlayAvgByPhase.get(phase.phase_id) ?? 0;

  if (!phases.length) {
    return (
      <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-5 text-xs text-zinc-400">
        No phases loaded from the Google Sheet.
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-zinc-100">
            Zero-Based Phase Budget
          </h2>
          <p className="text-xs text-zinc-500">
            Effective monthly income minus living, savings &amp; giving. Active trips stay as a read-only overlay below.
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-zinc-800 bg-zinc-950 p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setView('matrix')}
            className={`rounded-md px-2.5 py-1 font-medium transition ${
              view === 'matrix'
                ? 'bg-zinc-800 text-zinc-100'
                : 'text-zinc-500 hover:text-zinc-300'
            }`}
          >
            All Phases
          </button>
          <button
            type="button"
            onClick={() => setView('single')}
            className={`rounded-md px-2.5 py-1 font-medium transition ${
              view === 'single'
                ? 'bg-zinc-800 text-zinc-100'
                : 'text-zinc-500 hover:text-zinc-300'
            }`}
          >
            Single Phase
          </button>
        </div>
      </div>

      {view === 'matrix' ? (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-xs">
            <thead>
              <tr className="border-b border-zinc-800 text-zinc-400">
                <th className="pb-2.5 pr-4 font-semibold">Line Item</th>
                {phases.map((phase) => (
                  <th key={phase.phase_id} className="px-2 pb-2.5 text-right font-medium">
                    <div className="text-zinc-200">{phase.label}</div>
                    <div className="text-[10px] font-normal text-zinc-500">
                      {phase.start_month} → {phase.end_month}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>

            <tbody className="divide-y divide-zinc-800/70">
              {/* Income Row */}
              <tr className="bg-zinc-950/50 font-medium">
                <td className="py-2 pr-4 text-zinc-200">Effective Income / mo</td>
                {phases.map((phase) => (
                  <td
                    key={phase.phase_id}
                    className="num px-2 py-2 text-right text-emerald-400"
                    title={
                      phase.lump_sum_income > 0
                        ? `Includes ${formatCurrency(phase.lump_sum_income)} lump sum over ${phase.duration_months} mo`
                        : undefined
                    }
                  >
                    {formatCurrency(phase.effective_monthly_income)}
                    {phase.lump_sum_income > 0 && (
                      <div className="text-[10px] font-normal text-zinc-500">
                        incl. lump sum
                      </div>
                    )}
                    {phase.phase_id === 'transition_summer_2027' && (
                      <div className="text-[10px] font-normal text-zinc-500">
                        $0 Jun / $4.8k Jul
                      </div>
                    )}
                  </td>
                ))}
              </tr>

              {/* Living Expense Rows */}
              {expenseCategories.map((category) => (
                <tr key={`exp-${category}`} className="hover:bg-zinc-800/30">
                  <td className="py-1.5 pr-4 text-zinc-300">{category}</td>
                  {phases.map((phase) => {
                    const row = findRow(phase.phase_id, category);
                    return (
                      <td key={phase.phase_id} className="px-1.5 py-1.5 text-right">
                        <input
                          type="number"
                          min={0}
                          step={10}
                          disabled={!row}
                          aria-label={`${phase.label} ${category}`}
                          value={row?.monthly_amount ?? 0}
                          onChange={(e) =>
                            handleInput(phase.phase_id, category, e.target.value)
                          }
                          className="num w-24 rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1 text-right text-xs text-zinc-100 outline-none focus:border-emerald-500/70 disabled:opacity-40"
                        />
                      </td>
                    );
                  })}
                </tr>
              ))}

              {/* Living Subtotal */}
              <tr className="bg-zinc-950/30 font-medium">
                <td className="py-2 pr-4 text-zinc-400">Living Subtotal</td>
                {phases.map((phase) => (
                  <td key={phase.phase_id} className="num px-2 py-2 text-right text-zinc-300">
                    {formatCurrency(getPhaseTotals(phaseBudgets, phase.phase_id).expenses)}
                  </td>
                ))}
              </tr>

              {/* Savings & Giving Rows */}
              {savingsCategories.map((category) => (
                <tr key={`sav-${category}`} className="hover:bg-zinc-800/30">
                  <td className="py-1.5 pr-4 text-zinc-300">{category}</td>
                  {phases.map((phase) => {
                    const row = findRow(phase.phase_id, category);
                    return (
                      <td key={phase.phase_id} className="px-1.5 py-1.5 text-right">
                        <input
                          type="number"
                          min={0}
                          step={25}
                          disabled={!row}
                          aria-label={`${phase.label} ${category}`}
                          value={row?.monthly_amount ?? 0}
                          onChange={(e) =>
                            handleInput(phase.phase_id, category, e.target.value)
                          }
                          className="num w-24 rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1 text-right text-xs text-zinc-100 outline-none focus:border-emerald-500/70 disabled:opacity-40"
                        />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>

            <tfoot>
              {/* Unassigned / Leftover */}
              <tr className="border-t border-zinc-800 font-medium">
                <td className="pt-3 pb-1.5 pr-4 text-zinc-200">
                  Unassigned / Leftover
                </td>
                {phases.map((phase) => {
                  const unassigned = getUnassigned(phase);
                  return (
                    <td
                      key={phase.phase_id}
                      className={`num px-2 pt-3 pb-1.5 text-right text-xs ${
                        unassigned >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {formatCurrency(unassigned, { signed: true })}
                    </td>
                  );
                })}
              </tr>

              {/* Read-only Active Trips Overlay */}
              <tr className="text-zinc-500">
                <td className="py-1.5 pr-4 text-[11px]">
                  Active Trips Overlay (avg/mo)
                </td>
                {phases.map((phase) => {
                  const avgTrip = getTripOverlayAvg(phase);
                  return (
                    <td
                      key={phase.phase_id}
                      className="num px-2 py-1.5 text-right text-[11px]"
                    >
                      {avgTrip > 0 ? `-${formatCurrency(avgTrip)}` : '$0'}
                    </td>
                  );
                })}
              </tr>

              {/* Net Phase Cash Flow */}
              <tr className="border-t border-zinc-800/80 font-semibold">
                <td className="pt-2.5 pr-4 text-zinc-100">Net Phase Cash Flow</td>
                {phases.map((phase) => {
                  const netFlow = getUnassigned(phase) - getTripOverlayAvg(phase);
                  return (
                    <td
                      key={phase.phase_id}
                      className={`num px-2 pt-2.5 text-right text-sm ${
                        netFlow >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {formatCurrency(netFlow, { signed: true })}
                    </td>
                  );
                })}
              </tr>
            </tfoot>
          </table>
        </div>
      ) : (
        <div className="mt-4 space-y-4">
          <div className="flex flex-wrap gap-2">
            {phases.map((phase) => {
              const selected = phase.phase_id === activePhase.phase_id;
              const unassigned = getUnassigned(phase);
              return (
                <button
                  key={phase.phase_id}
                  type="button"
                  onClick={() => setSelectedPhaseId(phase.phase_id)}
                  className={`rounded-lg border px-3 py-1.5 text-left text-xs transition ${
                    selected
                      ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-300'
                      : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <div className="font-medium">{phase.label}</div>
                  <div
                    className={`num text-[10px] ${
                      unassigned >= 0 ? 'opacity-80' : 'text-rose-400'
                    }`}
                  >
                    {formatCurrency(unassigned, { signed: true })} left
                  </div>
                </button>
              );
            })}
          </div>

          {activePhase && (
            <>
              <div className="grid grid-cols-1 gap-2 rounded-lg border border-zinc-800 bg-zinc-950/60 p-3 text-xs sm:grid-cols-3">
                <div>
                  <span className="text-[11px] text-zinc-500">Unassigned / Leftover</span>
                  <p
                    className={`num text-sm font-semibold ${
                      getUnassigned(activePhase) >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {formatCurrency(getUnassigned(activePhase), { signed: true })}/mo
                  </p>
                </div>
                <div>
                  <span className="text-[11px] text-zinc-500">Active Trips Overlay (avg)</span>
                  <p className="num text-sm text-zinc-300">
                    -{formatCurrency(getTripOverlayAvg(activePhase))}/mo
                  </p>
                </div>
                <div>
                  <span className="text-[11px] text-zinc-500">Net Phase Cash Flow</span>
                  <p
                    className={`num text-sm font-semibold ${
                      getUnassigned(activePhase) - getTripOverlayAvg(activePhase) >= 0
                        ? 'text-emerald-400'
                        : 'text-rose-400'
                    }`}
                  >
                    {formatCurrency(
                      getUnassigned(activePhase) - getTripOverlayAvg(activePhase),
                      { signed: true },
                    )}
                    /mo
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                {[...expenseCategories, ...savingsCategories].map((category) => {
                  const row = findRow(activePhase.phase_id, category);
                  if (!row) return null;
                  return (
                    <label key={category} className="block">
                      <span className="text-[11px] text-zinc-400">{category}</span>
                      <input
                        type="number"
                        min={0}
                        step={10}
                        value={row.monthly_amount}
                        onChange={(e) =>
                          handleInput(activePhase.phase_id, category, e.target.value)
                        }
                        className="num mt-1 w-full rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-sm text-zinc-100 outline-none focus:border-emerald-500/70"
                      />
                    </label>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
