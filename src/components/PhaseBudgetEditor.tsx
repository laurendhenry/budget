import { useMemo, useState } from 'react';
import { Copy, Plus, Trash2, X } from 'lucide-react';
import { getMonthDiffInclusive, getPhaseTotals } from '../lib/engine';
import { formatCurrency } from '../lib/format';
import {
  FuturePhaseId,
  MonthlyPlanRow,
  PhaseBudgetRow,
  PhaseRow,
  TransactionRow,
  TripComputed,
} from '../types/budget';

const CORE_CATEGORIES: Array<{
  category: string;
  type: 'expense' | 'savings' | 'giving';
}> = [
  { category: 'Housing', type: 'expense' },
  { category: 'Groceries', type: 'expense' },
  { category: 'Eating Out', type: 'expense' },
  { category: 'Gas & Transit', type: 'expense' },
  { category: 'Travel', type: 'expense' },
  { category: 'Shopping', type: 'expense' },
  { category: 'Fun', type: 'expense' },
  { category: 'Health', type: 'expense' },
  { category: 'Academic', type: 'expense' },
  { category: 'Unplanned', type: 'expense' },
  { category: '401(k)', type: 'savings' },
  { category: 'IRA', type: 'savings' },
  { category: 'House-at-25 Fund', type: 'savings' },
  { category: 'Giving', type: 'giving' },
];

interface PhaseBudgetEditorProps {
  phases: PhaseRow[];
  phaseBudgets: PhaseBudgetRow[];
  planRows: MonthlyPlanRow[];
  transactions: TransactionRow[];
  trips: TripComputed[];
  isDirty: boolean;
  isSaving: boolean;
  onSaveToSheet: () => void;
  onDiscardChanges: () => void;
  onUpdateRow: (id: string, monthlyAmount: number) => void;
  onAddCategory: (
    phaseId: FuturePhaseId,
    category: string,
    type: 'expense' | 'savings' | 'giving',
  ) => void;
  onRemoveCategory: (id: string) => void;
  onCreatePhase: (phase: PhaseRow, copyFromPhaseId?: FuturePhaseId) => void;
  onUpdatePhaseMeta: (phaseId: FuturePhaseId, patch: Partial<PhaseRow>) => void;
  onDeletePhase: (phaseId: FuturePhaseId) => void;
  onToggleTrip: (tripId: string) => void;
}

type BenchmarkRange =
  | 'off'
  | 'last_sem'
  | 'school_yr'
  | 'summer'
  | 'last12'
  | '2026'
  | 'all';

function getSemesterKey(month: string): { key: string; label: string } | null {
  const [y, m] = month.split('-').map(Number);
  if (!y || !m) return null;
  if (m >= 1 && m <= 4) return { key: `${y}-1`, label: `Spring ${y}` };
  if (m >= 8 && m <= 12) return { key: `${y}-2`, label: `Fall ${y}` };
  return null; // Summer (May–Jul)
}

function getSchoolYearKey(month: string): { key: string; label: string } | null {
  const [y, m] = month.split('-').map(Number);
  if (!y || !m) return null;
  if (m >= 8 && m <= 12) return { key: `${y}`, label: `${y}–${String(y + 1).slice(2)}` };
  if (m >= 1 && m <= 4) return { key: `${y - 1}`, label: `${y - 1}–${String(y).slice(2)}` };
  return null; // Summer (May–Jul)
}

function computeMedian(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

function slugifyId(label: string): string {
  return label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
}

export function PhaseBudgetEditor({
  phases,
  phaseBudgets,
  planRows,
  transactions,
  trips,
  isDirty,
  isSaving,
  onSaveToSheet,
  onDiscardChanges,
  onUpdateRow,
  onAddCategory,
  onRemoveCategory,
  onCreatePhase,
  onUpdatePhaseMeta,
  onDeletePhase,
  onToggleTrip,
}: PhaseBudgetEditorProps) {
  const [view, setView] = useState<'single' | 'matrix'>('single');
  const [selectedPhaseId, setSelectedPhaseId] = useState<FuturePhaseId>(
    phases[0]?.phase_id ?? 'spring_2027_school',
  );
  const [modalMode, setModalMode] = useState<'create' | 'duplicate' | null>(null);
  const [newCatChoice, setNewCatChoice] = useState<string>('');
  const [benchRange, setBenchRange] = useState<BenchmarkRange>('off');
  const [benchPhaseFilter, setBenchPhaseFilter] = useState<string>('ALL');

  const activePhase =
    phases.find((p) => p.phase_id === selectedPhaseId) ?? phases[0];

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

  const activePhaseRows = useMemo(
    () =>
      activePhase
        ? phaseBudgets.filter((r) => r.phase_id === activePhase.phase_id)
        : [],
    [phaseBudgets, activePhase],
  );

  const missingCoreCategories = useMemo(() => {
    const present = new Set(activePhaseRows.map((r) => r.category.toLowerCase()));
    return CORE_CATEGORIES.filter((c) => !present.has(c.category.toLowerCase()));
  }, [activePhaseRows]);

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

  // Non-trip expense transactions grouped for phase-aware historical benchmarks
  const nonTripExpenseTx = useMemo(
    () =>
      transactions.filter(
        (t) => t.amount < 0 && t.month && !t.trip_id,
      ),
    [transactions],
  );

  const txCountByPhase = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of nonTripExpenseTx) {
      const p = t.phase || 'historical';
      map.set(p, (map.get(p) ?? 0) + 1);
    }
    return map;
  }, [nonTripExpenseTx]);

  const benchmark = useMemo(() => {
    if (benchRange === 'off') return null;

    const phaseFiltered =
      benchPhaseFilter === 'ALL'
        ? nonTripExpenseTx
        : nonTripExpenseTx.filter((t) => (t.phase || 'historical') === benchPhaseFilter);

    const monthsSorted = Array.from(new Set(phaseFiltered.map((t) => t.month))).sort();
    let keepMonths: Set<string>;
    let rangeLabel = '';

    if (benchRange === 'last_sem') {
      const semMonths = monthsSorted
        .map((m) => ({ m, sem: getSemesterKey(m) }))
        .filter((x): x is { m: string; sem: { key: string; label: string } } => x.sem !== null);
      const latest = semMonths[semMonths.length - 1]?.sem;
      keepMonths = new Set(
        latest ? semMonths.filter((x) => x.sem.key === latest.key).map((x) => x.m) : [],
      );
      rangeLabel = latest?.label ?? 'no semester';
    } else if (benchRange === 'school_yr') {
      const syMonths = monthsSorted
        .map((m) => ({ m, sy: getSchoolYearKey(m) }))
        .filter((x): x is { m: string; sy: { key: string; label: string } } => x.sy !== null);
      const latest = syMonths[syMonths.length - 1]?.sy;
      keepMonths = new Set(
        latest ? syMonths.filter((x) => x.sy.key === latest.key).map((x) => x.m) : [],
      );
      rangeLabel = latest ? `${latest.label} school yr` : 'no school yr';
    } else if (benchRange === 'summer') {
      const sumMonths = monthsSorted.filter((m) => {
        const mo = Number(m.split('-')[1]);
        return mo >= 5 && mo <= 7;
      });
      const latestYear = sumMonths[sumMonths.length - 1]?.split('-')[0];
      keepMonths = new Set(
        latestYear ? sumMonths.filter((m) => m.startsWith(`${latestYear}-`)) : [],
      );
      rangeLabel = latestYear ? `Summer ${latestYear}` : 'no summer';
    } else if (benchRange === 'last12') {
      keepMonths = new Set(monthsSorted.slice(-12));
      rangeLabel = 'past 12 mo';
    } else if (benchRange === '2026') {
      keepMonths = new Set(monthsSorted.filter((m) => m.startsWith('2026-')));
      rangeLabel = '2026';
    } else {
      keepMonths = new Set(monthsSorted);
      rangeLabel = 'all history';
    }

    const activeMonths = Array.from(keepMonths).sort();
    if (!activeMonths.length) {
      return {
        byCategory: new Map<string, { avg: number; median: number }>(),
        totalAvg: 0,
        totalMedian: 0,
        monthCount: 0,
        rangeLabel,
      };
    }

    const byCatMonth = new Map<string, Map<string, number>>();
    for (const t of phaseFiltered) {
      if (!keepMonths.has(t.month)) continue;
      const cat = t.category || 'Uncategorized';
      let mMap = byCatMonth.get(cat);
      if (!mMap) {
        mMap = new Map<string, number>();
        byCatMonth.set(cat, mMap);
      }
      mMap.set(t.month, (mMap.get(t.month) ?? 0) + Math.abs(t.amount));
    }

    const byCategory = new Map<string, { avg: number; median: number }>();
    let totalAvg = 0;
    let totalMedian = 0;

    for (const [cat, mMap] of byCatMonth.entries()) {
      const series = activeMonths.map((m) => mMap.get(m) ?? 0);
      const avg = series.reduce((s, v) => s + v, 0) / activeMonths.length;
      const median = computeMedian(series);
      byCategory.set(cat, { avg, median });
      totalAvg += avg;
      totalMedian += median;
    }

    return {
      byCategory,
      totalAvg,
      totalMedian,
      monthCount: activeMonths.length,
      rangeLabel,
    };
  }, [benchRange, benchPhaseFilter, nonTripExpenseTx]);

  // Trips whose prorated months overlap the selected phase's assigned months
  const overlappingTrips = useMemo(() => {
    if (!activePhase) return [];
    const phaseMonths = new Set(
      planRows
        .filter((r) => r.phaseId === activePhase.phase_id)
        .map((r) => r.month),
    );
    return trips.filter((tc) =>
      Object.keys(tc.monthly_proration).some((m) => phaseMonths.has(m)),
    );
  }, [activePhase, planRows, trips]);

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

  if (!phases.length || !activePhase) {
    return (
      <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-5 text-xs text-zinc-400">
        No phases loaded yet.
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4 sm:p-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-zinc-100">
            Zero-Based Phase Budget
          </h2>
          <p className="text-xs text-zinc-500">
            Edit life phases, nomad months, and monthly caps.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setModalMode('duplicate')}
            className="inline-flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs font-medium text-zinc-300 hover:bg-zinc-800"
          >
            <Copy className="h-3 w-3" />
            Duplicate Phase
          </button>
          <button
            type="button"
            onClick={() => setModalMode('create')}
            className="inline-flex items-center gap-1 rounded-md bg-emerald-500 px-2.5 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-emerald-400"
          >
            <Plus className="h-3.5 w-3.5" />
            New Phase
          </button>

          <div className="inline-flex rounded-lg border border-zinc-800 bg-zinc-950 p-0.5 text-xs">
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
          </div>
        </div>
      </div>

      {/* Explicit Save Bar for confirmed phase changes */}
      {isDirty && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs">
          <span className="text-emerald-200">
            Unsaved phase edits — previewing live. Save to confirm and write to your Sheet.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isSaving}
              onClick={onDiscardChanges}
              className="rounded-md border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-zinc-300 hover:bg-zinc-800 disabled:opacity-50"
            >
              Discard
            </button>
            <button
              type="button"
              disabled={isSaving}
              onClick={onSaveToSheet}
              className="rounded-md bg-emerald-500 px-3 py-1 font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
            >
              {isSaving ? 'Saving…' : 'Save to Sheet'}
            </button>
          </div>
        </div>
      )}

      {view === 'matrix' ? (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-xs">
            <thead>
              <tr className="border-b border-zinc-800 text-zinc-400">
                <th className="pb-2.5 pr-4 font-semibold">Line Item</th>
                {phases.map((phase) => (
                  <th key={phase.phase_id} className="px-2 pb-2.5 text-right font-medium">
                    <div className="text-zinc-200">
                      {phase.label}
                      {phase.isCustom && (
                        <span className="ml-1 rounded bg-emerald-500/10 px-1 py-0.5 text-[9px] text-emerald-400">
                          draft
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] font-normal text-zinc-500">
                      {phase.start_month} → {phase.end_month}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>

            <tbody className="divide-y divide-zinc-800/70">
              <tr className="bg-zinc-950/50 font-medium">
                <td className="py-2 pr-4 text-zinc-200">Effective Income / mo</td>
                {phases.map((phase) => (
                  <td
                    key={phase.phase_id}
                    className="num px-2 py-2 text-right text-emerald-400"
                  >
                    {formatCurrency(phase.effective_monthly_income)}
                    {phase.phase_id === 'transition_summer_2027' && (
                      <div className="text-[10px] font-normal text-zinc-500">
                        $0 Jun / $4.8k Jul
                      </div>
                    )}
                  </td>
                ))}
              </tr>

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

              <tr className="bg-zinc-950/30 font-medium">
                <td className="py-2 pr-4 text-zinc-400">
                  Living Subtotal
                  {benchmark && benchmark.monthCount > 0 && (
                    <div className="num text-[10px] font-normal text-zinc-500">
                      avg {formatCurrency(benchmark.totalAvg)} · med{' '}
                      {formatCurrency(benchmark.totalMedian)}
                    </div>
                  )}
                </td>
                {phases.map((phase) => {
                  const living = getPhaseTotals(phaseBudgets, phase.phase_id).expenses;
                  const underHist =
                    benchmark &&
                    benchmark.monthCount > 0 &&
                    living < benchmark.totalAvg;
                  return (
                    <td
                      key={phase.phase_id}
                      className={`num px-2 py-2 text-right ${
                        underHist ? 'text-rose-400' : 'text-zinc-300'
                      }`}
                    >
                      {formatCurrency(living)}
                    </td>
                  );
                })}
              </tr>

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
              <tr className="text-zinc-500">
                <td className="py-1.5 pr-4 text-[11px]">
                  Active Trips Overlay (avg/mo)
                </td>
                {phases.map((phase) => {
                  const avgTrip = getTripOverlayAvg(phase);
                  return (
                    <td key={phase.phase_id} className="num px-2 py-1.5 text-right text-[11px]">
                      {avgTrip > 0 ? `-${formatCurrency(avgTrip)}` : '$0'}
                    </td>
                  );
                })}
              </tr>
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
          {/* Phase selector pills */}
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
                  <div className="flex items-center gap-1.5 font-medium">
                    {phase.label}
                    {phase.isCustom && (
                      <span className="rounded bg-emerald-500/15 px-1 text-[9px] text-emerald-300">
                        draft
                      </span>
                    )}
                  </div>
                  <div
                    className={`num text-[10px] ${
                      unassigned >= 0 ? 'opacity-80' : 'text-rose-400'
                    }`}
                  >
                    {phase.start_month} → {phase.end_month}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Active Phase Metadata Editor */}
          <div className="grid grid-cols-2 gap-3 rounded-lg border border-zinc-800 bg-zinc-950/60 p-3 text-xs sm:grid-cols-6">
            <label className="col-span-2 block text-zinc-400">
              Phase Name
              <input
                type="text"
                value={activePhase.label}
                onChange={(e) =>
                  onUpdatePhaseMeta(activePhase.phase_id, { label: e.target.value })
                }
                className="mt-1 w-full rounded-md border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-100 outline-none focus:border-emerald-500/70"
              />
            </label>
            <label className="block text-zinc-400">
              Start Month
              <input
                type="month"
                value={activePhase.start_month}
                onChange={(e) => {
                  const start_month = e.target.value;
                  const duration_months = getMonthDiffInclusive(
                    start_month,
                    activePhase.end_month,
                  );
                  onUpdatePhaseMeta(activePhase.phase_id, {
                    start_month,
                    duration_months,
                    effective_monthly_income:
                      activePhase.recurring_income +
                      activePhase.lump_sum_income / duration_months,
                  });
                }}
                className="num mt-1 w-full rounded-md border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs text-zinc-100 outline-none focus:border-emerald-500/70"
              />
            </label>
            <label className="block text-zinc-400">
              End Month
              <input
                type="month"
                value={activePhase.end_month}
                onChange={(e) => {
                  const end_month = e.target.value;
                  const duration_months = getMonthDiffInclusive(
                    activePhase.start_month,
                    end_month,
                  );
                  onUpdatePhaseMeta(activePhase.phase_id, {
                    end_month,
                    duration_months,
                    effective_monthly_income:
                      activePhase.recurring_income +
                      activePhase.lump_sum_income / duration_months,
                  });
                }}
                className="num mt-1 w-full rounded-md border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs text-zinc-100 outline-none focus:border-emerald-500/70"
              />
            </label>
            <label className="block text-zinc-400">
              Recurring Income
              <input
                type="number"
                min={0}
                step={100}
                value={activePhase.recurring_income}
                onChange={(e) => {
                  const recurring_income = Math.max(0, Number(e.target.value) || 0);
                  const dur = Math.max(1, activePhase.duration_months);
                  onUpdatePhaseMeta(activePhase.phase_id, {
                    recurring_income,
                    effective_monthly_income:
                      recurring_income + activePhase.lump_sum_income / dur,
                  });
                }}
                className="num mt-1 w-full rounded-md border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs text-zinc-100 outline-none focus:border-emerald-500/70"
              />
            </label>
            <div className="flex items-end justify-end">
              <button
                type="button"
                disabled={phases.length <= 1}
                onClick={() => {
                  if (
                    window.confirm(
                      `Delete phase "${activePhase.label}"? Months will fall back to the underlying schedule.`,
                    )
                  ) {
                    onDeletePhase(activePhase.phase_id);
                    const next = phases.find(
                      (p) => p.phase_id !== activePhase.phase_id,
                    );
                    if (next) setSelectedPhaseId(next.phase_id);
                  }
                }}
                className="inline-flex items-center gap-1 rounded-md border border-zinc-800 px-2.5 py-1.5 text-xs text-zinc-400 hover:border-rose-500/40 hover:text-rose-400 disabled:opacity-30"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete
              </button>
            </div>
          </div>

          {/* Summary Strip */}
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
              <span className="text-[11px] text-zinc-500">
                Active Trips Overlay (avg)
              </span>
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

          {/* Inline Category Rows */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {activePhaseRows.map((row) => {
              const isExpense = row.type.toLowerCase() === 'expense';
              const hist =
                isExpense && benchmark && benchmark.monthCount > 0
                  ? benchmark.byCategory.get(row.category) ?? null
                  : null;
              const underHist =
                hist !== null && hist.avg > 0 && row.monthly_amount < hist.avg;

              return (
                <div
                  key={row.id}
                  className="group relative rounded-lg border border-zinc-800/80 bg-zinc-950/50 p-2.5"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="truncate text-[11px] text-zinc-400">
                      {row.category}
                    </span>
                    <button
                      type="button"
                      onClick={() => onRemoveCategory(row.id)}
                      className="rounded p-0.5 text-zinc-600 opacity-0 transition hover:text-rose-400 group-hover:opacity-100"
                      title={`Remove ${row.category}`}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                  <input
                    type="number"
                    min={0}
                    step={10}
                    value={row.monthly_amount}
                    onChange={(e) => {
                      const parsed = Number(e.target.value);
                      onUpdateRow(row.id, Number.isFinite(parsed) ? Math.max(0, parsed) : 0);
                    }}
                    className="num mt-1 w-full rounded-md border border-zinc-800 bg-zinc-900 px-2 py-1 text-sm text-zinc-100 outline-none focus:border-emerald-500/70"
                  />
                  {hist !== null && (hist.avg > 0 || hist.median > 0) && (
                    <div
                      className={`num mt-1.5 text-[10px] ${
                        underHist ? 'text-rose-400' : 'text-zinc-500'
                      }`}
                    >
                      avg {formatCurrency(hist.avg)} · med {formatCurrency(hist.median)}
                    </div>
                  )}
                  {row.category.toLowerCase() === 'giving' && (() => {
                    const minGiving = activePhase.effective_monthly_income * 0.1;
                    const ok = row.monthly_amount + 0.5 >= minGiving;
                    return (
                      <div
                        className={`num mt-1.5 text-[10px] ${
                          ok ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        min 10%: {formatCurrency(minGiving)}
                      </div>
                    );
                  })()}
                </div>
              );
            })}

            {/* Add Category Control */}
            {missingCoreCategories.length > 0 && (
              <div className="flex flex-col justify-between rounded-lg border border-dashed border-zinc-800 p-2.5">
                <span className="text-[11px] text-zinc-500">Add category</span>
                <div className="mt-1 flex gap-1">
                  <select
                    value={newCatChoice || missingCoreCategories[0].category}
                    onChange={(e) => setNewCatChoice(e.target.value)}
                    className="min-w-0 flex-1 rounded-md border border-zinc-800 bg-zinc-900 px-1.5 py-1 text-[11px] text-zinc-200 outline-none"
                  >
                    {missingCoreCategories.map((c) => (
                      <option key={c.category} value={c.category}>
                        {c.category}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      const pickedName =
                        newCatChoice || missingCoreCategories[0].category;
                      const picked = missingCoreCategories.find(
                        (c) => c.category === pickedName,
                      );
                      if (picked) {
                        onAddCategory(
                          activePhase.phase_id,
                          picked.category,
                          picked.type,
                        );
                        setNewCatChoice('');
                      }
                    }}
                    className="rounded-md bg-zinc-800 px-2 py-1 text-[11px] font-medium text-zinc-200 hover:bg-zinc-700"
                  >
                    +
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Toggleable Trips Overlay for this Phase */}
          {overlappingTrips.length > 0 && (
            <div className="rounded-lg border border-zinc-800 bg-zinc-950/40 p-3">
              <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                Trips Overlapping {activePhase.label} (toggle to test floor impact)
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {overlappingTrips.map((tc) => (
                  <button
                    key={tc.trip.trip_id}
                    type="button"
                    onClick={() => onToggleTrip(tc.trip.trip_id)}
                    className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs transition ${
                      tc.trip.is_active
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                        : 'border-zinc-800 bg-zinc-900 text-zinc-500 hover:text-zinc-300'
                    }`}
                  >
                    <span>{tc.trip.trip_name}</span>
                    <span className="num opacity-80">
                      {formatCurrency(tc.net_cost)}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Historical Benchmark Bar (bottom footer strip) */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800 pt-3.5 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-medium text-zinc-500">Benchmark:</span>
          <div className="inline-flex rounded-md border border-zinc-800 bg-zinc-950 p-0.5 text-[11px]">
            {(
              [
                ['off', 'Off'],
                ['last_sem', 'Last Sem'],
                ['school_yr', 'School Yr'],
                ['summer', 'Summer'],
                ['last12', '12 Mo'],
                ['2026', '2026'],
                ['all', 'All'],
              ] as Array<[BenchmarkRange, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setBenchRange(id)}
                className={`rounded px-2 py-0.5 font-medium transition ${
                  benchRange === id
                    ? 'bg-zinc-800 text-zinc-100'
                    : 'text-zinc-500 hover:text-zinc-300'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {benchRange !== 'off' && (
            <select
              value={benchPhaseFilter}
              onChange={(e) => setBenchPhaseFilter(e.target.value)}
              aria-label="Filter benchmark by past phase"
              className="rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1 text-[11px] text-zinc-200 outline-none"
            >
              <option value="ALL">All past phases</option>
              <option value="historical">
                Historical ({txCountByPhase.get('historical') ?? 0} tx)
              </option>
              {phases.map((p) => {
                const count = txCountByPhase.get(p.phase_id) ?? 0;
                return (
                  <option key={p.phase_id} value={p.phase_id} disabled={count === 0}>
                    {p.label} {count === 0 ? '(no data yet)' : `(${count} tx)`}
                  </option>
                );
              })}
            </select>
          )}
        </div>

        {benchmark && (
          <span className="num text-[11px] text-zinc-400">
            {benchmark.monthCount > 0 ? (
              <>
                Avg{' '}
                <strong className="text-zinc-200">
                  {formatCurrency(benchmark.totalAvg)}/mo
                </strong>{' '}
                · Med{' '}
                <strong className="text-zinc-200">
                  {formatCurrency(benchmark.totalMedian)}/mo
                </strong>{' '}
                <span className="text-zinc-500">
                  ({benchmark.rangeLabel} · {benchmark.monthCount} mo, excl. trips)
                </span>
              </>
            ) : (
              'No transactions match this filter yet'
            )}
          </span>
        )}
      </div>

      {/* Create / Duplicate Modal */}
      {modalMode && (
        <PhaseModal
          mode={modalMode}
          sourcePhase={modalMode === 'duplicate' ? activePhase : undefined}
          existingIds={phases.map((p) => p.phase_id)}
          onClose={() => setModalMode(null)}
          onSubmit={(phase, copyFrom) => {
            onCreatePhase(phase, copyFrom);
            setSelectedPhaseId(phase.phase_id);
            setView('single');
            setModalMode(null);
          }}
        />
      )}
    </div>
  );
}

function PhaseModal({
  mode,
  sourcePhase,
  existingIds,
  onClose,
  onSubmit,
}: {
  mode: 'create' | 'duplicate';
  sourcePhase?: PhaseRow;
  existingIds: string[];
  onClose: () => void;
  onSubmit: (phase: PhaseRow, copyFromPhaseId?: FuturePhaseId) => void;
}) {
  const [label, setLabel] = useState(
    mode === 'duplicate' && sourcePhase
      ? `${sourcePhase.label} 2028`
      : 'FT Nomad 2028',
  );
  const [startMonth, setStartMonth] = useState('2028-09');
  const [endMonth, setEndMonth] = useState('2028-09');
  const [recurringIncome, setRecurringIncome] = useState(
    sourcePhase?.recurring_income ?? 4800,
  );
  const [lumpSum, setLumpSum] = useState(0);

  const handleSave = () => {
    const cleanLabel = label.trim() || 'New Phase';
    let phaseId = slugifyId(cleanLabel) || 'custom_phase';
    let suffix = 2;
    while (existingIds.includes(phaseId)) {
      phaseId = `${slugifyId(cleanLabel)}_${suffix++}`;
    }
    const dur = getMonthDiffInclusive(startMonth, endMonth);
    onSubmit(
      {
        phase_id: phaseId,
        label: cleanLabel,
        start_month: startMonth,
        end_month: endMonth >= startMonth ? endMonth : startMonth,
        duration_months: dur,
        recurring_income: recurringIncome,
        lump_sum_income: lumpSum,
        effective_monthly_income: recurringIncome + lumpSum / dur,
        notes: 'Custom local phase',
        isCustom: true,
      },
      sourcePhase?.phase_id,
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div className="relative z-10 w-full max-w-md rounded-xl border border-zinc-800 bg-zinc-900 p-5 shadow-2xl">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-zinc-100">
            {mode === 'duplicate'
              ? `Duplicate "${sourcePhase?.label}"`
              : 'Create New Life Phase'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-zinc-400 hover:bg-zinc-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-3 text-xs">
          <label className="block text-zinc-400">
            Phase Name
            <input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              className="mt-1 w-full rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-sm text-zinc-100 outline-none focus:border-emerald-500/70"
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-zinc-400">
              Start Month
              <input
                type="month"
                value={startMonth}
                onChange={(e) => {
                  setStartMonth(e.target.value);
                  if (endMonth < e.target.value) setEndMonth(e.target.value);
                }}
                className="num mt-1 w-full rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-sm text-zinc-100 outline-none focus:border-emerald-500/70"
              />
            </label>
            <label className="block text-zinc-400">
              End Month
              <input
                type="month"
                value={endMonth}
                onChange={(e) => setEndMonth(e.target.value)}
                className="num mt-1 w-full rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-sm text-zinc-100 outline-none focus:border-emerald-500/70"
              />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-zinc-400">
              Recurring Income / mo ($)
              <input
                type="number"
                min={0}
                step={100}
                value={recurringIncome}
                onChange={(e) => setRecurringIncome(Math.max(0, Number(e.target.value) || 0))}
                className="num mt-1 w-full rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-sm text-zinc-100 outline-none focus:border-emerald-500/70"
              />
            </label>
            <label className="block text-zinc-400">
              One-off Lump Sum ($)
              <input
                type="number"
                min={0}
                step={100}
                value={lumpSum}
                onChange={(e) => setLumpSum(Math.max(0, Number(e.target.value) || 0))}
                className="num mt-1 w-full rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-sm text-zinc-100 outline-none focus:border-emerald-500/70"
              />
            </label>
          </div>
          <p className="text-[11px] text-zinc-500">
            Matching months ({startMonth} → {endMonth}) override the projection immediately as a draft. Click <strong>Save to Sheet</strong> when confirmed to persist.
          </p>
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-zinc-800 px-3 py-1.5 text-xs text-zinc-300 hover:bg-zinc-800"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="rounded-md bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-emerald-400"
          >
            {mode === 'duplicate' ? 'Duplicate Phase' : 'Create Phase'}
          </button>
        </div>
      </div>
    </div>
  );
}
