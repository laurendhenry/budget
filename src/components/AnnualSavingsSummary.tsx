import { useMemo } from 'react';
import { formatCurrency } from '../lib/format';
import { BudgetConfig, MonthlyPlanRow } from '../types/budget';

interface AnnualSavingsSummaryProps {
  rows: MonthlyPlanRow[];
  config: BudgetConfig;
}

interface YearBucket {
  year: number;
  income: number;
  c401k: number;
  ira: number;
  house: number;
  giving: number;
  totalSaved: number;
  givingPct: number;
  givingMin: number;
  givingOk: boolean;
  over401k: boolean;
  overIra: boolean;
}

export function AnnualSavingsSummary({
  rows,
  config,
}: AnnualSavingsSummaryProps) {
  const { years, totals } = useMemo(() => {
    const map = new Map<
      number,
      { income: number; c401k: number; ira: number; house: number; giving: number }
    >();

    for (const r of rows) {
      const cur = map.get(r.year) ?? {
        income: 0,
        c401k: 0,
        ira: 0,
        house: 0,
        giving: 0,
      };
      cur.income += r.total_income;
      cur.c401k += r.contrib_401k;
      cur.ira += r.contrib_ira;
      cur.house += r.contrib_house_fund;
      cur.giving += r.giving;
      map.set(r.year, cur);
    }

    const years: YearBucket[] = Array.from(map.entries())
      .sort(([a], [b]) => a - b)
      .map(([year, v]) => {
        const givingMin = v.income * 0.1;
        const givingPct = v.income > 0 ? (v.giving / v.income) * 100 : 100;
        return {
          year,
          ...v,
          totalSaved: v.c401k + v.ira + v.house,
          givingPct,
          givingMin,
          givingOk: v.giving + 0.5 >= givingMin,
          over401k: v.c401k > config.irs_401k_limit_2027,
          overIra: v.ira > config.irs_ira_limit_2027,
        };
      });

    const totals = years.reduce(
      (acc, y) => ({
        income: acc.income + y.income,
        c401k: acc.c401k + y.c401k,
        ira: acc.ira + y.ira,
        house: acc.house + y.house,
        giving: acc.giving + y.giving,
        totalSaved: acc.totalSaved + y.totalSaved,
      }),
      { income: 0, c401k: 0, ira: 0, house: 0, giving: 0, totalSaved: 0 },
    );

    return { years, totals };
  }, [rows, config.irs_401k_limit_2027, config.irs_ira_limit_2027]);

  const totalGivingPct =
    totals.income > 0 ? (totals.giving / totals.income) * 100 : 100;
  const totalGivingOk = totals.giving + 0.5 >= totals.income * 0.1;

  return (
    <section className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4 sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold text-zinc-100">
          Annual Savings &amp; Giving
        </h2>
        <span className="text-[11px] text-zinc-500">
          401(k) limit {formatCurrency(config.irs_401k_limit_2027)} · IRA limit{' '}
          {formatCurrency(config.irs_ira_limit_2027)} · Giving min 10% of income
        </span>
      </div>

      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[600px] text-left text-xs">
          <thead>
            <tr className="border-b border-zinc-800 text-zinc-500">
              <th className="pb-2 pr-3 font-medium">Year</th>
              <th className="pb-2 px-2 text-right font-medium">Income</th>
              <th className="pb-2 px-2 text-right font-medium">401(k)</th>
              <th className="pb-2 px-2 text-right font-medium">IRA</th>
              <th className="pb-2 px-2 text-right font-medium">House Fund</th>
              <th className="pb-2 px-2 text-right font-medium">Giving (≥10%)</th>
              <th className="pb-2 pl-2 text-right font-medium">Total Saved</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/60">
            {years.map((y) => (
              <tr key={y.year} className="hover:bg-zinc-800/25">
                <td className="num py-2 pr-3 font-medium text-zinc-200">{y.year}</td>
                <td className="num px-2 py-2 text-right text-zinc-400">
                  {formatCurrency(y.income)}
                </td>
                <td
                  className={`num px-2 py-2 text-right ${
                    y.over401k ? 'text-rose-400 font-semibold' : 'text-zinc-200'
                  }`}
                >
                  {formatCurrency(y.c401k)}
                </td>
                <td
                  className={`num px-2 py-2 text-right ${
                    y.overIra ? 'text-rose-400 font-semibold' : 'text-zinc-200'
                  }`}
                >
                  {formatCurrency(y.ira)}
                </td>
                <td className="num px-2 py-2 text-right text-zinc-200">
                  {formatCurrency(y.house)}
                </td>
                <td className="num px-2 py-2 text-right">
                  <span className={y.givingOk ? 'text-emerald-400' : 'text-rose-400'}>
                    {formatCurrency(y.giving)}
                  </span>
                  <span className="ml-1.5 text-[10px] text-zinc-500">
                    {y.givingPct.toFixed(1)}%
                  </span>
                </td>
                <td className="num pl-2 py-2 text-right font-medium text-emerald-400">
                  {formatCurrency(y.totalSaved)}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-zinc-800 font-semibold">
              <td className="pt-2.5 pr-3 text-zinc-100">4-Yr Total</td>
              <td className="num px-2 pt-2.5 text-right text-zinc-300">
                {formatCurrency(totals.income)}
              </td>
              <td className="num px-2 pt-2.5 text-right text-zinc-100">
                {formatCurrency(totals.c401k)}
              </td>
              <td className="num px-2 pt-2.5 text-right text-zinc-100">
                {formatCurrency(totals.ira)}
              </td>
              <td className="num px-2 pt-2.5 text-right text-zinc-100">
                {formatCurrency(totals.house)}
              </td>
              <td className="num px-2 pt-2.5 text-right">
                <span className={totalGivingOk ? 'text-emerald-400' : 'text-rose-400'}>
                  {formatCurrency(totals.giving)}
                </span>
                <span className="ml-1.5 text-[10px] font-normal text-zinc-500">
                  {totalGivingPct.toFixed(1)}%
                </span>
              </td>
              <td className="num pl-2 pt-2.5 text-right text-emerald-400">
                {formatCurrency(totals.totalSaved)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}
