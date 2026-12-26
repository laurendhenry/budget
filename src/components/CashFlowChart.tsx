import { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatCurrency, formatShortCurrency } from '../lib/format';
import { BudgetConfig, MonthlyPlanRow } from '../types/budget';

interface CashFlowChartProps {
  rows: MonthlyPlanRow[];
  config: BudgetConfig;
}

type ChartMode = 'checking' | 'wealth';

function CashFlowTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload: MonthlyPlanRow }>;
}) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  const savingsTotal = row.contrib_401k + row.contrib_ira + row.contrib_house_fund;

  return (
    <div className="w-60 rounded-lg border border-zinc-800 bg-zinc-900 p-3 text-xs shadow-xl">
      <div className="flex items-center justify-between border-b border-zinc-800 pb-2">
        <div>
          <p className="font-semibold text-zinc-100">{row.label}</p>
          <p className="text-[11px] text-zinc-500">{row.phaseLabel}</p>
        </div>
        <span
          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
            row.checking_floor_ok
              ? 'bg-emerald-500/10 text-emerald-400'
              : 'bg-rose-500/10 text-rose-400'
          }`}
        >
          {row.checking_floor_ok ? 'OK' : 'Breach'}
        </span>
      </div>

      <div className="mt-2 space-y-1 text-zinc-400">
        <div className="flex justify-between">
          <span>Income</span>
          <span className="num text-emerald-400">
            {formatCurrency(row.total_income, { signed: true })}
          </span>
        </div>
        {row.one_off_income > 0 && (
          <div className="flex justify-between text-[11px] text-zinc-500">
            <span className="pl-2">↳ Lump sum</span>
            <span className="num">{formatCurrency(row.one_off_income)}</span>
          </div>
        )}
        <div className="flex justify-between">
          <span>Base living</span>
          <span className="num text-zinc-200">-{formatCurrency(row.base_living_exp)}</span>
        </div>
        {row.active_trips_net > 0 && (
          <div className="flex justify-between">
            <span className="truncate pr-2">
              Trips ({row.active_trip_names.join(', ')})
            </span>
            <span className="num text-rose-400">
              -{formatCurrency(row.active_trips_net)}
            </span>
          </div>
        )}
        {savingsTotal > 0 && (
          <div className="flex justify-between">
            <span>Savings</span>
            <span className="num text-zinc-200">-{formatCurrency(savingsTotal)}</span>
          </div>
        )}
        {row.giving > 0 && (
          <div className="flex justify-between">
            <span>Giving</span>
            <span className="num text-zinc-200">-{formatCurrency(row.giving)}</span>
          </div>
        )}
      </div>

      <div className="mt-2 flex justify-between border-t border-zinc-800 pt-2 text-[13px] font-semibold text-zinc-100">
        <span>Ending</span>
        <span className={`num ${row.checking_floor_ok ? '' : 'text-rose-400'}`}>
          {formatCurrency(row.ending_checking)}
        </span>
      </div>
    </div>
  );
}

export function CashFlowChart({ rows, config }: CashFlowChartProps) {
  const [mode, setMode] = useState<ChartMode>('checking');

  const gradientOffset = useMemo(() => {
    const vals = rows.map((r) => r.ending_checking);
    const dataMax = Math.max(...vals, config.checking_floor);
    const dataMin = Math.min(...vals, config.checking_floor);
    if (dataMax <= config.checking_floor) return 0;
    if (dataMin >= config.checking_floor) return 1;
    return (dataMax - config.checking_floor) / (dataMax - dataMin);
  }, [rows, config.checking_floor]);

  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-zinc-100">
            Cash Flow Projection
          </h2>
          <p className="text-xs text-zinc-500">
            Jan 2027 – Dec 2030 vs. {formatCurrency(config.checking_floor)} floor
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-zinc-800 bg-zinc-950 p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setMode('checking')}
            className={`rounded-md px-2.5 py-1 font-medium transition ${
              mode === 'checking'
                ? 'bg-zinc-800 text-zinc-100'
                : 'text-zinc-500 hover:text-zinc-300'
            }`}
          >
            Checking
          </button>
          <button
            type="button"
            onClick={() => setMode('wealth')}
            className={`rounded-md px-2.5 py-1 font-medium transition ${
              mode === 'wealth'
                ? 'bg-zinc-800 text-zinc-100'
                : 'text-zinc-500 hover:text-zinc-300'
            }`}
          >
            + House &amp; Ret.
          </button>
        </div>
      </div>

      <div className="mt-4 h-[300px] w-full sm:h-[330px]">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={rows} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id="checkingFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset={gradientOffset} stopColor="#10b981" stopOpacity={0.2} />
                <stop offset={gradientOffset} stopColor="#f43f5e" stopOpacity={0.2} />
              </linearGradient>
              <linearGradient id="checkingStroke" x1="0" y1="0" x2="0" y2="1">
                <stop offset={gradientOffset} stopColor="#34d399" stopOpacity={1} />
                <stop offset={gradientOffset} stopColor="#fb7185" stopOpacity={1} />
              </linearGradient>
            </defs>

            <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
            <XAxis
              dataKey="label"
              tick={{ fill: '#71717a', fontSize: 11 }}
              tickLine={false}
              axisLine={{ stroke: '#3f3f46' }}
              interval={5}
            />
            <YAxis
              tickFormatter={formatShortCurrency}
              tick={{ fill: '#71717a', fontSize: 11 }}
              tickLine={false}
              axisLine={false}
              width={52}
            />
            <Tooltip content={<CashFlowTooltip />} />

            <ReferenceLine
              y={config.checking_floor}
              stroke="#fb7185"
              strokeDasharray="5 5"
              strokeWidth={1.25}
              label={{
                value: `Floor ${formatShortCurrency(config.checking_floor)}`,
                position: 'insideTopRight',
                fill: '#fda4af',
                fontSize: 11,
              }}
            />

            {mode === 'wealth' && (
              <>
                <Area
                  type="monotone"
                  dataKey="cum_retirement"
                  stroke="#a1a1aa"
                  strokeWidth={1.5}
                  fill="none"
                  dot={false}
                />
                <Area
                  type="monotone"
                  dataKey="cum_house_fund"
                  stroke="#52525b"
                  strokeWidth={1.5}
                  fill="none"
                  dot={false}
                />
              </>
            )}

            <Area
              type="monotone"
              dataKey="ending_checking"
              stroke="url(#checkingStroke)"
              strokeWidth={2}
              fill="url(#checkingFill)"
              dot={false}
              activeDot={{ r: 4, fill: '#34d399', stroke: '#09090b', strokeWidth: 2 }}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
