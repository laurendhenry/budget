import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Search } from 'lucide-react';
import {
  clampPercent,
  formatCurrency,
  formatMonthShort,
  formatShortCurrency,
} from '../lib/format';
import { TransactionRow } from '../types/budget';

interface HistoryDashboardProps {
  transactions: TransactionRow[];
}

type RangeFilter = 'all' | '2026' | 'last6' | 'last3';

interface MonthlyPoint {
  month: string;
  label: string;
  spent: number;
  count: number;
}

function MonthlyTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload: MonthlyPoint }>;
}) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs shadow-xl">
      <p className="font-semibold text-zinc-100">{p.label}</p>
      <p className="num mt-0.5 text-emerald-400">{formatCurrency(p.spent)}</p>
      <p className="text-[11px] text-zinc-500">{p.count} transactions</p>
    </div>
  );
}

export function HistoryDashboard({ transactions }: HistoryDashboardProps) {
  const [range, setRange] = useState<RangeFilter>('all');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [search, setSearch] = useState('');

  const expenseTx = useMemo(
    () =>
      transactions
        .filter((t) => t.amount < 0 && t.month)
        .sort((a, b) => (b.tx_date || b.month).localeCompare(a.tx_date || a.month)),
    [transactions],
  );

  const allMonths = useMemo(() => {
    const set = new Set<string>();
    for (const t of expenseTx) set.add(t.month);
    return Array.from(set).sort();
  }, [expenseTx]);

  const rangedTx = useMemo(() => {
    if (range === '2026') {
      return expenseTx.filter((t) => t.month.startsWith('2026-'));
    }
    if (range === 'last6') {
      const keep = new Set(allMonths.slice(-6));
      return expenseTx.filter((t) => keep.has(t.month));
    }
    if (range === 'last3') {
      const keep = new Set(allMonths.slice(-3));
      return expenseTx.filter((t) => keep.has(t.month));
    }
    return expenseTx;
  }, [expenseTx, range, allMonths]);

  const monthlySeries: MonthlyPoint[] = useMemo(() => {
    const map = new Map<string, { spent: number; count: number }>();
    for (const t of rangedTx) {
      const cur = map.get(t.month) ?? { spent: 0, count: 0 };
      cur.spent += Math.abs(t.amount);
      cur.count += 1;
      map.set(t.month, cur);
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, v]) => ({
        month,
        label: formatMonthShort(month),
        spent: v.spent,
        count: v.count,
      }));
  }, [rangedTx]);

  const categoryTotals = useMemo(() => {
    const map = new Map<string, { spent: number; count: number }>();
    for (const t of rangedTx) {
      const cat = t.category || 'Uncategorized';
      const cur = map.get(cat) ?? { spent: 0, count: 0 };
      cur.spent += Math.abs(t.amount);
      cur.count += 1;
      map.set(cat, cur);
    }
    return Array.from(map.entries())
      .map(([category, v]) => ({ category, ...v }))
      .sort((a, b) => b.spent - a.spent);
  }, [rangedTx]);

  const totalSpent = useMemo(
    () => rangedTx.reduce((s, t) => s + Math.abs(t.amount), 0),
    [rangedTx],
  );
  const monthCount = Math.max(monthlySeries.length, 1);
  const avgMonthly = totalSpent / monthCount;
  const topCategory = categoryTotals[0];

  const filteredTableTx = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rangedTx.filter((t) => {
      if (selectedCategory !== 'ALL' && (t.category || 'Uncategorized') !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      return (
        t.description.toLowerCase().includes(q) ||
        (t.category || '').toLowerCase().includes(q) ||
        t.tx_date.includes(q)
      );
    });
  }, [rangedTx, selectedCategory, search]);

  if (!expenseTx.length) {
    return (
      <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-8 text-center text-sm text-zinc-400">
        No expense transactions loaded from the <code>transactions</code> tab yet.
      </div>
    );
  }

  const rangePills: Array<{ id: RangeFilter; label: string }> = [
    { id: 'all', label: 'All History' },
    { id: '2026', label: '2026' },
    { id: 'last6', label: 'Last 6 Mo' },
    { id: 'last3', label: 'Last 3 Mo' },
  ];

  return (
    <div className="space-y-5">
      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-zinc-100">
            Transaction History
          </h2>
          <p className="text-xs text-zinc-500">
            Read-only overview of past spending from your Sheet.
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-zinc-800 bg-zinc-900 p-0.5 text-xs">
          {rangePills.map((pill) => (
            <button
              key={pill.id}
              type="button"
              onClick={() => setRange(pill.id)}
              className={`rounded-md px-2.5 py-1 font-medium transition ${
                range === pill.id
                  ? 'bg-zinc-800 text-zinc-100'
                  : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >
              {pill.label}
            </button>
          ))}
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 divide-y divide-zinc-800 rounded-xl border border-zinc-800 bg-zinc-900/70 sm:grid-cols-4 sm:divide-x sm:divide-y-0">
        <div className="px-4 py-3">
          <span className="text-[11px] uppercase tracking-wider text-zinc-500">
            Total Spent
          </span>
          <p className="num mt-1 text-lg font-semibold text-zinc-100">
            {formatCurrency(totalSpent)}
          </p>
        </div>
        <div className="px-4 py-3">
          <span className="text-[11px] uppercase tracking-wider text-zinc-500">
            Avg / Month
          </span>
          <p className="num mt-1 text-lg font-semibold text-zinc-100">
            {formatCurrency(avgMonthly)}
          </p>
        </div>
        <div className="px-4 py-3">
          <span className="text-[11px] uppercase tracking-wider text-zinc-500">
            Transactions
          </span>
          <p className="num mt-1 text-lg font-semibold text-zinc-100">
            {rangedTx.length}
          </p>
        </div>
        <div className="px-4 py-3">
          <span className="text-[11px] uppercase tracking-wider text-zinc-500">
            Top Category
          </span>
          <p className="mt-1 truncate text-sm font-semibold text-emerald-400">
            {topCategory ? topCategory.category : '—'}
          </p>
          {topCategory && (
            <p className="num text-[11px] text-zinc-500">
              {formatCurrency(topCategory.spent)}
            </p>
          )}
        </div>
      </div>

      {/* Chart + Category Breakdown */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4 sm:p-5 lg:col-span-2">
          <h3 className="text-sm font-semibold text-zinc-100">Monthly Spending</h3>
          <p className="text-xs text-zinc-500">
            {monthlySeries.length} month{monthlySeries.length === 1 ? '' : 's'} shown
          </p>
          <div className="mt-4 h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={monthlySeries}
                margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: '#71717a', fontSize: 11 }}
                  tickLine={false}
                  axisLine={{ stroke: '#3f3f46' }}
                />
                <YAxis
                  tickFormatter={formatShortCurrency}
                  tick={{ fill: '#71717a', fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                  width={52}
                />
                <Tooltip
                  content={<MonthlyTooltip />}
                  cursor={{ fill: 'rgba(255,255,255,0.03)' }}
                />
                <Bar dataKey="spent" fill="#10b981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4 sm:p-5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-zinc-100">By Category</h3>
            {selectedCategory !== 'ALL' && (
              <button
                type="button"
                onClick={() => setSelectedCategory('ALL')}
                className="text-[11px] text-emerald-400 hover:underline"
              >
                Clear
              </button>
            )}
          </div>
          <p className="text-xs text-zinc-500">Click to filter table below</p>

          <div className="mt-3 space-y-2.5">
            {categoryTotals.map((item) => {
              const pct = clampPercent(item.spent, totalSpent);
              const active = selectedCategory === item.category;
              return (
                <button
                  key={item.category}
                  type="button"
                  onClick={() =>
                    setSelectedCategory(active ? 'ALL' : item.category)
                  }
                  className={`block w-full rounded-md p-1.5 text-left transition ${
                    active ? 'bg-zinc-800/80' : 'hover:bg-zinc-800/40'
                  }`}
                >
                  <div className="flex justify-between text-xs">
                    <span className={active ? 'font-medium text-emerald-400' : 'text-zinc-300'}>
                      {item.category}
                    </span>
                    <span className="num text-zinc-400">
                      {formatCurrency(item.spent)}{' '}
                      <span className="text-[10px] text-zinc-500">
                        ({Math.round(pct)}%)
                      </span>
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-zinc-800">
                    <div
                      className={`h-full rounded-full ${
                        active ? 'bg-emerald-400' : 'bg-zinc-500'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Read-only Transactions Table */}
      <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-zinc-100">
              Transactions {selectedCategory !== 'ALL' ? `· ${selectedCategory}` : ''}
            </h3>
            <p className="text-xs text-zinc-500">
              Showing {Math.min(filteredTableTx.length, 50)} of {filteredTableTx.length} (read-only)
            </p>
          </div>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              placeholder="Search merchant or date..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-56 rounded-md border border-zinc-800 bg-zinc-950 py-1.5 pl-8 pr-3 text-xs text-zinc-100 outline-none focus:border-emerald-500/70"
            />
          </div>
        </div>

        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[540px] text-left text-xs">
            <thead>
              <tr className="border-b border-zinc-800 text-zinc-500">
                <th className="pb-2 pr-3 font-medium">Date</th>
                <th className="pb-2 pr-3 font-medium">Description</th>
                <th className="pb-2 pr-3 font-medium">Category</th>
                <th className="pb-2 text-right font-medium">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/60">
              {filteredTableTx.slice(0, 50).map((tx, idx) => (
                <tr key={tx.tx_id || `${tx.tx_date}-${idx}`} className="hover:bg-zinc-800/30">
                  <td className="num py-2 pr-3 text-zinc-400">{tx.tx_date || tx.month}</td>
                  <td className="max-w-[260px] truncate py-2 pr-3 text-zinc-200">
                    {tx.description || '—'}
                  </td>
                  <td className="py-2 pr-3 text-zinc-400">
                    {tx.category || 'Uncategorized'}
                  </td>
                  <td className="num py-2 text-right text-zinc-100">
                    {formatCurrency(Math.abs(tx.amount), { decimals: 2 })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
