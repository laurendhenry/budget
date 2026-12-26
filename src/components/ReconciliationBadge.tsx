import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { formatCurrency } from '../lib/format';
import { LongTermPlanSheetRow, MonthlyPlanRow } from '../types/budget';

interface ReconciliationBadgeProps {
  engineRows: MonthlyPlanRow[];
  sheetRows: LongTermPlanSheetRow[];
}

export function ReconciliationBadge({
  engineRows,
  sheetRows,
}: ReconciliationBadgeProps) {
  const [open, setOpen] = useState(false);

  const check = useMemo(() => {
    if (!sheetRows.length || !engineRows.length) return null;

    const sheetMap = new Map(sheetRows.map((r) => [r.month, r]));
    let maxAbsDelta = 0;
    let worstMonth = '';
    let worstEngine = 0;
    let worstSheet = 0;
    let worstDelta = 0;

    for (const er of engineRows) {
      const sr = sheetMap.get(er.month);
      if (!sr) continue;
      const delta = er.ending_checking - sr.ending_checking;
      if (Math.abs(delta) > maxAbsDelta) {
        maxAbsDelta = Math.abs(delta);
        worstMonth = er.label;
        worstEngine = er.ending_checking;
        worstSheet = sr.ending_checking;
        worstDelta = delta;
      }
    }

    const e2027 = engineRows.find((r) => r.month === '2027-12');
    const s2027 = sheetMap.get('2027-12');
    const e2030 = engineRows.find((r) => r.month === '2030-12');
    const s2030 = sheetMap.get('2030-12');

    const dec2030Delta =
      e2030 && s2030 ? e2030.ending_checking - s2030.ending_checking : worstDelta;

    return {
      synced: maxAbsDelta < 1,
      maxAbsDelta,
      worstMonth,
      worstEngine,
      worstSheet,
      worstDelta,
      dec2027: e2027 && s2027 ? { e: e2027.ending_checking, s: s2027.ending_checking } : null,
      dec2030: e2030 && s2030 ? { e: e2030.ending_checking, s: s2030.ending_checking } : null,
      dec2030Delta,
    };
  }, [engineRows, sheetRows]);

  if (!check) return null;

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium transition ${
          check.synced
            ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/15'
            : 'border-rose-500/40 bg-rose-500/10 text-rose-400 hover:bg-rose-500/15'
        }`}
        title="Compare UI engine vs. Sheet long_term_plan tab"
      >
        {check.synced ? (
          <>
            <CheckCircle2 className="h-3 w-3" />
            Synced
          </>
        ) : (
          <>
            <AlertTriangle className="h-3 w-3" />
            <span className="num">
              Δ {formatCurrency(check.dec2030Delta, { signed: true })}
            </span>
          </>
        )}
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute left-0 z-50 mt-2 w-72 rounded-lg border border-zinc-800 bg-zinc-900 p-3 text-xs shadow-xl">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-2">
              <span className="font-semibold text-zinc-100">
                Engine vs. Sheet Check
              </span>
              <span
                className={`text-[10px] font-semibold ${
                  check.synced ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {check.synced ? 'Match (< $1)' : 'Mismatch'}
              </span>
            </div>

            <div className="mt-2 space-y-2 text-zinc-400">
              {check.dec2027 && (
                <div className="flex justify-between">
                  <span>Dec 2027</span>
                  <span className="num text-zinc-200">
                    {formatCurrency(check.dec2027.e)} / {formatCurrency(check.dec2027.s)}
                  </span>
                </div>
              )}
              {check.dec2030 && (
                <div className="flex justify-between">
                  <span>Dec 2030</span>
                  <span className="num text-zinc-200">
                    {formatCurrency(check.dec2030.e)} / {formatCurrency(check.dec2030.s)}
                  </span>
                </div>
              )}
              {!check.synced && check.worstMonth && (
                <div className="rounded-md border border-rose-500/20 bg-rose-500/5 p-2 text-[11px]">
                  <div className="flex justify-between text-rose-300">
                    <span>Max diff ({check.worstMonth})</span>
                    <span className="num font-semibold">
                      {formatCurrency(check.worstDelta, { signed: true })}
                    </span>
                  </div>
                  <div className="mt-0.5 flex justify-between text-zinc-400">
                    <span>UI: {formatCurrency(check.worstEngine)}</span>
                    <span>Sheet: {formatCurrency(check.worstSheet)}</span>
                  </div>
                </div>
              )}
            </div>

            <p className="mt-2 border-t border-zinc-800 pt-2 text-[10px] text-zinc-500">
              Format: UI / Sheet (<code>long_term_plan</code>). After editing, click Refresh
              to re-read recalculated Sheet formulas.
            </p>
          </div>
        </>
      )}
    </div>
  );
}
