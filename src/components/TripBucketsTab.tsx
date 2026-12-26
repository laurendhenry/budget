import { useMemo, useState } from 'react';
import { Pencil, X } from 'lucide-react';
import { formatCurrency, formatDateRange, formatMonthShort } from '../lib/format';
import { TripBucketRow, TripComputed } from '../types/budget';

interface TripBucketsTabProps {
  trips: TripComputed[];
  onToggleTrip: (tripId: string) => void;
  onUpdateTrip: (tripId: string, patch: Partial<TripBucketRow>) => void;
}

type TripFilter = 'all' | '2027' | 'future' | 'active';

const GROUP_LABELS: Record<string, string> = {
  confirmed_2027: 'Confirmed 2027',
  optional_2027: 'Optional 2027',
  nomad_2027: 'Nomad 2027',
  future_backlog: 'Future',
};

export function TripBucketsTab({
  trips,
  onToggleTrip,
  onUpdateTrip,
}: TripBucketsTabProps) {
  const [filter, setFilter] = useState<TripFilter>('all');
  const [editingId, setEditingId] = useState<string | null>(null);

  const filteredTrips = useMemo(() => {
    if (filter === '2027') return trips.filter((t) => t.trip.bucket_group.includes('2027'));
    if (filter === 'future') return trips.filter((t) => !t.trip.bucket_group.includes('2027'));
    if (filter === 'active') return trips.filter((t) => t.trip.is_active);
    return trips;
  }, [trips, filter]);

  const activeTrips = useMemo(() => trips.filter((t) => t.trip.is_active), [trips]);
  const activeNetTotal = activeTrips.reduce((s, t) => s + t.net_cost, 0);
  const active2027NetTotal = activeTrips
    .filter((t) => t.trip.bucket_group.includes('2027'))
    .reduce((s, t) => s + t.net_cost, 0);
  const editingTrip = editingId ? trips.find((t) => t.trip.trip_id === editingId) ?? null : null;

  const pills: Array<{ id: TripFilter; label: string; count: number }> = [
    { id: 'all', label: 'All', count: trips.length },
    {
      id: '2027',
      label: '2027',
      count: trips.filter((t) => t.trip.bucket_group.includes('2027')).length,
    },
    {
      id: 'future',
      label: 'Future',
      count: trips.filter((t) => !t.trip.bucket_group.includes('2027')).length,
    },
    { id: 'active', label: 'Active Only', count: activeTrips.length },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-zinc-800 bg-zinc-900/70 px-4 py-3">
        <div className="flex flex-wrap gap-1.5">
          {pills.map((pill) => (
            <button
              key={pill.id}
              type="button"
              onClick={() => setFilter(pill.id)}
              className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                filter === pill.id
                  ? 'bg-emerald-500/15 text-emerald-400'
                  : 'text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200'
              }`}
            >
              {pill.label} <span className="num opacity-70">{pill.count}</span>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-zinc-400">
          <span>
            Active 2027:{' '}
            <strong className="num text-zinc-100">
              {formatCurrency(active2027NetTotal)}
            </strong>
          </span>
          <span>
            Total Active:{' '}
            <strong className="num text-zinc-100">
              {formatCurrency(activeNetTotal)}
            </strong>
          </span>
        </div>
      </div>

      {filteredTrips.length === 0 ? (
        <div className="rounded-xl border border-dashed border-zinc-800 bg-zinc-900/40 p-8 text-center text-sm text-zinc-500">
          No trips match this filter.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredTrips.map((computed) => {
            const { trip } = computed;
            const prorationEntries = Object.entries(computed.monthly_proration);
            const groupLabel = GROUP_LABELS[trip.bucket_group] ?? trip.bucket_group;

            return (
              <article
                key={trip.trip_id}
                className={`flex flex-col rounded-xl border bg-zinc-900/70 p-4 transition ${
                  trip.is_active
                    ? 'border-emerald-500/40'
                    : 'border-zinc-800 opacity-70 hover:opacity-100'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-semibold text-zinc-100">
                      {trip.trip_name}
                    </h3>
                    <p className="text-xs text-zinc-500">
                      {formatDateRange(trip.start_date || null, trip.end_date || null)} ·{' '}
                      {trip.nights}n · {groupLabel}
                    </p>
                  </div>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={trip.is_active}
                    aria-label={`Toggle ${trip.trip_name} active`}
                    onClick={() => onToggleTrip(trip.trip_id)}
                    className={`relative inline-flex h-6 w-10 shrink-0 items-center rounded-full transition-colors ${
                      trip.is_active ? 'bg-emerald-500' : 'bg-zinc-700'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                        trip.is_active ? 'translate-x-5' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                {/* Confidence badge */}
                <div className="mt-3 flex items-center gap-2 text-[11px]">
                  <span
                    className={`rounded-full px-2 py-0.5 font-medium capitalize ${
                      trip.confidence === 'confirmed'
                        ? 'bg-emerald-500/10 text-emerald-400'
                        : 'bg-zinc-800 text-zinc-400'
                    }`}
                  >
                    {trip.confidence || 'estimated'}
                  </span>
                  {trip.actual_spent > 0 && (
                    <span className="num text-zinc-400">
                      {formatCurrency(trip.actual_spent)} spent ·{' '}
                      {formatCurrency(computed.remaining_est)} left
                    </span>
                  )}
                </div>

                {/* Breakdown */}
                <div className="mt-3 space-y-1 border-t border-zinc-800/80 pt-3 text-xs text-zinc-500">
                  <div className="flex justify-between">
                    <span>Flight estimate</span>
                    <span className="num text-zinc-300">
                      {formatCurrency(trip.flight_est)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>
                      Lodging ({trip.nights} × {formatCurrency(trip.lodging_per_night)})
                    </span>
                    <span className="num text-zinc-300">
                      {formatCurrency(computed.lodging_total)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>
                      Daily ({trip.nights} × {formatCurrency(trip.daily_other_rate)}) + fixed
                    </span>
                    <span className="num text-zinc-300">
                      {formatCurrency(computed.daily_other_total + trip.other_fixed_costs)}
                    </span>
                  </div>
                  {trip.offset_amount > 0 && (
                    <div className="flex justify-between text-emerald-400">
                      <span>Offset</span>
                      <span className="num">-{formatCurrency(trip.offset_amount)}</span>
                    </div>
                  )}
                </div>

                {prorationEntries.length > 1 && (
                  <p className="num mt-2 text-[11px] text-zinc-500">
                    Prorated:{' '}
                    {prorationEntries
                      .map(
                        ([m, e]) =>
                          `${formatMonthShort(m)} ${e.nights}n (${formatCurrency(e.net_cost)})`,
                      )
                      .join(' · ')}
                  </p>
                )}

                <div className="mt-auto flex items-end justify-between border-t border-zinc-800/80 pt-3 mt-4">
                  <div>
                    <span className="text-[10px] uppercase tracking-wider text-zinc-500">
                      Gross {formatCurrency(computed.gross_total)}
                    </span>
                    <p className="num text-lg font-semibold text-zinc-100">
                      {formatCurrency(computed.net_cost)}{' '}
                      <span className="font-sans text-[11px] font-normal text-zinc-500">
                        net
                      </span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingId(trip.trip_id)}
                    className="inline-flex items-center gap-1 rounded-md border border-zinc-800 px-2.5 py-1.5 text-xs font-medium text-zinc-300 hover:bg-zinc-800"
                  >
                    <Pencil className="h-3 w-3" />
                    Edit
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {editingTrip && (
        <TripEditDrawer
          computed={editingTrip}
          onClose={() => setEditingId(null)}
          onUpdate={(patch) => onUpdateTrip(editingTrip.trip.trip_id, patch)}
        />
      )}
    </div>
  );
}

function TripEditDrawer({
  computed,
  onClose,
  onUpdate,
}: {
  computed: TripComputed;
  onClose: () => void;
  onUpdate: (patch: Partial<TripBucketRow>) => void;
}) {
  const { trip } = computed;
  const num = (raw: string) => {
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
  };
  const inputCls =
    'mt-1 w-full rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-sm text-zinc-100 outline-none focus:border-emerald-500/70';

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <aside className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-zinc-800 bg-zinc-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-4">
          <h2 className="text-sm font-semibold text-zinc-100">
            Edit {trip.trip_name}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
            aria-label="Close trip editor"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4 text-xs">
          <div className="grid grid-cols-3 divide-x divide-zinc-800 rounded-lg border border-zinc-800 bg-zinc-950 py-2.5 text-center">
            <div>
              <span className="text-[10px] text-zinc-500">Gross</span>
              <p className="num text-sm font-semibold text-zinc-100">
                {formatCurrency(computed.gross_total)}
              </p>
            </div>
            <div>
              <span className="text-[10px] text-zinc-500">Offset</span>
              <p className="num text-sm font-semibold text-emerald-400">
                -{formatCurrency(trip.offset_amount)}
              </p>
            </div>
            <div>
              <span className="text-[10px] text-zinc-500">Net</span>
              <p className="num text-sm font-semibold text-zinc-100">
                {formatCurrency(computed.net_cost)}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="col-span-2 block text-zinc-400">
              Trip Name
              <input
                type="text"
                value={trip.trip_name}
                onChange={(e) => onUpdate({ trip_name: e.target.value })}
                className={inputCls}
              />
            </label>
            <label className="block text-zinc-400">
              Start Date
              <input
                type="date"
                value={trip.start_date}
                onChange={(e) => onUpdate({ start_date: e.target.value })}
                className={`num ${inputCls}`}
              />
            </label>
            <label className="block text-zinc-400">
              End Date
              <input
                type="date"
                value={trip.end_date}
                onChange={(e) => onUpdate({ end_date: e.target.value })}
                className={`num ${inputCls}`}
              />
            </label>
            <label className="block text-zinc-400">
              Nights
              <input
                type="number"
                min={0}
                value={trip.nights}
                onChange={(e) => onUpdate({ nights: Math.round(num(e.target.value)) })}
                className={`num ${inputCls}`}
              />
            </label>
            <label className="block text-zinc-400">
              Confidence
              <select
                value={trip.confidence}
                onChange={(e) => onUpdate({ confidence: e.target.value })}
                className={inputCls}
              >
                <option value="confirmed">Confirmed</option>
                <option value="estimated">Estimated</option>
                <option value="placeholder">Placeholder</option>
              </select>
            </label>
            <label className="block text-zinc-400">
              Flight Est. ($)
              <input
                type="number"
                min={0}
                step={10}
                value={trip.flight_est}
                onChange={(e) => onUpdate({ flight_est: num(e.target.value) })}
                className={`num ${inputCls}`}
              />
            </label>
            <label className="block text-zinc-400">
              Lodging / Night ($)
              <input
                type="number"
                min={0}
                step={5}
                value={trip.lodging_per_night}
                onChange={(e) => onUpdate({ lodging_per_night: num(e.target.value) })}
                className={`num ${inputCls}`}
              />
            </label>
            <label className="block text-zinc-400">
              Daily Other Rate ($)
              <input
                type="number"
                min={0}
                step={5}
                value={trip.daily_other_rate}
                onChange={(e) => onUpdate({ daily_other_rate: num(e.target.value) })}
                className={`num ${inputCls}`}
              />
            </label>
            <label className="block text-zinc-400">
              Fixed Costs ($)
              <input
                type="number"
                min={0}
                step={10}
                value={trip.other_fixed_costs}
                onChange={(e) => onUpdate({ other_fixed_costs: num(e.target.value) })}
                className={`num ${inputCls}`}
              />
            </label>
            <label className="block text-zinc-400">
              Offset ($)
              <input
                type="number"
                min={0}
                step={25}
                value={trip.offset_amount}
                onChange={(e) => onUpdate({ offset_amount: num(e.target.value) })}
                className={`num ${inputCls}`}
              />
            </label>
            <label className="block text-zinc-400">
              Actual Spent ($)
              <input
                type="number"
                min={0}
                step={10}
                value={trip.actual_spent}
                onChange={(e) => onUpdate({ actual_spent: num(e.target.value) })}
                className={`num ${inputCls}`}
              />
            </label>
          </div>
        </div>

        <div className="flex justify-end border-t border-zinc-800 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md bg-emerald-500 px-4 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-emerald-400"
          >
            Done
          </button>
        </div>
      </aside>
    </div>
  );
}
