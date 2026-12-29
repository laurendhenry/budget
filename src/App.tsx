import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ExternalLink,
  LogOut,
  RefreshCw,
  SlidersHorizontal,
} from 'lucide-react';
import { ActualsHealthCheck } from './components/ActualsHealthCheck';
import { AnnualSavingsSummary } from './components/AnnualSavingsSummary';
import { AssumptionsDrawer } from './components/AssumptionsDrawer';
import { CashFlowChart } from './components/CashFlowChart';
import { HistoryDashboard } from './components/HistoryDashboard';
import { KpiBar } from './components/KpiBar';
import { PhaseBudgetEditor } from './components/PhaseBudgetEditor';
import { ReconciliationBadge } from './components/ReconciliationBadge';
import { TripBucketsTab } from './components/TripBucketsTab';
import {
  loadSheetSnapshot,
  savePhasesToSheet,
  updateConfigCell,
  updateTripBucketCells,
} from './data/dataAdapter';
import {
  getGoogleClientId,
  getStoredAccessToken,
  requestGoogleAccessToken,
  signOutGoogle,
} from './data/googleAuth';
import { computeLongTermPlan } from './lib/engine';
import {
  BudgetConfig,
  FuturePhaseId,
  PhaseRow,
  SHEET_URL,
  SheetSnapshot,
  TripBucketRow,
} from './types/budget';

export default function App() {
  const clientIdConfigured = Boolean(getGoogleClientId());

  const [accessToken, setAccessToken] = useState<string | null>(() =>
    getStoredAccessToken(),
  );
  const [snapshot, setSnapshot] = useState<SheetSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [savingCount, setSavingCount] = useState(0);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [phasesDirty, setPhasesDirty] = useState(false);

  const [activeTab, setActiveTab] = useState<
    'dashboard' | 'budget' | 'trips' | 'history'
  >('dashboard');
  const [assumptionsOpen, setAssumptionsOpen] = useState(false);

  // Debounce timers for rapid typing in numeric inputs
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const fetchSheet = useCallback(async (token: string) => {
    setLoading(true);
    setError(null);
    try {
      const data = await loadSheetSnapshot(token);
      setSnapshot(data);
      setPhasesDirty(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to load Google Sheet.';
      setError(msg);
      if (msg.includes('session expired')) {
        setAccessToken(null);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (accessToken) {
      void fetchSheet(accessToken);
    }
  }, [accessToken, fetchSheet]);

  const runWrite = useCallback(
    async (task: () => Promise<void>) => {
      setSavingCount((c) => c + 1);
      setError(null);
      try {
        await task();
        setLastSavedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to save to Google Sheet.';
        setError(msg);
        if (msg.includes('session expired')) {
          setAccessToken(null);
        }
      } finally {
        setSavingCount((c) => Math.max(0, c - 1));
      }
    },
    [],
  );

  const scheduleWrite = useCallback(
    (debounceKey: string, task: () => Promise<void>) => {
      const existing = timersRef.current.get(debounceKey);
      if (existing) clearTimeout(existing);
      const timer = setTimeout(() => {
        timersRef.current.delete(debounceKey);
        void runWrite(task);
      }, 450);
      timersRef.current.set(debounceKey, timer);
    },
    [runWrite],
  );

  const handleConnect = async () => {
    setError(null);
    try {
      const token = await requestGoogleAccessToken('consent');
      setAccessToken(token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed.');
    }
  };

  const handleSignOut = () => {
    signOutGoogle();
    setAccessToken(null);
    setSnapshot(null);
    setLastSavedAt(null);
    setError(null);
  };

  const tripsWithLiveActuals = useMemo(() => {
    if (!snapshot) return [];
    const spentByTrip = new Map<string, number>();
    for (const tx of snapshot.transactions) {
      if (!tx.trip_id) continue;
      // Expenses are negative in transactions; offsets/reimbursements are positive
      spentByTrip.set(tx.trip_id, (spentByTrip.get(tx.trip_id) ?? 0) - tx.amount);
    }
    return snapshot.tripBuckets.map((trip) => {
      const txSpent = spentByTrip.get(trip.trip_id);
      if (txSpent === undefined) return trip;
      return { ...trip, actual_spent: Math.max(0, txSpent) };
    });
  }, [snapshot]);

  const summary = useMemo(() => {
    if (!snapshot) return null;
    return computeLongTermPlan(
      snapshot.config,
      snapshot.phases,
      snapshot.phaseBudgets,
      tripsWithLiveActuals,
      snapshot.sheetPlan,
    );
  }, [snapshot, tripsWithLiveActuals]);

  const handleUpdateConfig = (patch: Partial<BudgetConfig>) => {
    setSnapshot((prev) =>
      prev ? { ...prev, config: { ...prev.config, ...patch } } : prev,
    );
    if (!accessToken) return;
    for (const [k, v] of Object.entries(patch)) {
      scheduleWrite(`config:${k}`, () =>
        updateConfigCell(accessToken, k as keyof BudgetConfig, v as number | string),
      );
    }
  };

  const handleUpdatePhaseRow = (id: string, monthlyAmount: number) => {
    setSnapshot((prev) =>
      prev
        ? {
            ...prev,
            phaseBudgets: prev.phaseBudgets.map((r) =>
              r.id === id ? { ...r, monthly_amount: monthlyAmount } : r,
            ),
          }
        : prev,
    );
    setPhasesDirty(true);
  };

  const handleAddCategory = (
    phaseId: FuturePhaseId,
    category: string,
    type: 'expense' | 'savings' | 'giving',
  ) => {
    const id = `${phaseId}_${category.replace(/\s+/g, '_')}`;
    const newRow = {
      id,
      phase_id: phaseId,
      type,
      category,
      monthly_amount: 0,
      notes: '',
    };
    setSnapshot((prev) =>
      prev ? { ...prev, phaseBudgets: [...prev.phaseBudgets, newRow] } : prev,
    );
    setPhasesDirty(true);
  };

  const handleRemoveCategory = (id: string) => {
    setSnapshot((prev) =>
      prev
        ? {
            ...prev,
            phaseBudgets: prev.phaseBudgets.filter((r) => r.id !== id),
          }
        : prev,
    );
    setPhasesDirty(true);
  };

  const handleCreatePhase = (
    phase: PhaseRow,
    copyFromPhaseId?: FuturePhaseId,
  ) => {
    if (!snapshot) return;
    const sourceRows = copyFromPhaseId
      ? snapshot.phaseBudgets.filter((r) => r.phase_id === copyFromPhaseId)
      : [
          { category: 'Housing', type: 'expense' as const, monthly_amount: 0 },
          { category: 'Groceries', type: 'expense' as const, monthly_amount: 350 },
          { category: 'Eating Out', type: 'expense' as const, monthly_amount: 260 },
          { category: 'Gas & Transit', type: 'expense' as const, monthly_amount: 40 },
          { category: 'Travel', type: 'expense' as const, monthly_amount: 0 },
          { category: 'Shopping', type: 'expense' as const, monthly_amount: 120 },
          { category: 'Fun', type: 'expense' as const, monthly_amount: 180 },
          { category: 'Health', type: 'expense' as const, monthly_amount: 60 },
          { category: 'Academic', type: 'expense' as const, monthly_amount: 0 },
          { category: 'Unplanned', type: 'expense' as const, monthly_amount: 150 },
          { category: '401(k)', type: 'savings' as const, monthly_amount: 2125 },
          { category: 'IRA', type: 'savings' as const, monthly_amount: 625 },
          { category: 'House-at-25 Fund', type: 'savings' as const, monthly_amount: 1000 },
          { category: 'Giving', type: 'giving' as const, monthly_amount: 0 },
        ];

    const copiedRows = sourceRows.map((r) => ({
      id: `${phase.phase_id}_${r.category.replace(/\s+/g, '_')}`,
      phase_id: phase.phase_id,
      type: (r.type as 'expense' | 'savings' | 'giving') || 'expense',
      category: r.category,
      monthly_amount: r.monthly_amount,
      notes: '',
    }));

    setSnapshot((prev) =>
      prev
        ? {
            ...prev,
            phases: [...prev.phases, phase],
            phaseBudgets: [...prev.phaseBudgets, ...copiedRows],
          }
        : prev,
    );
    setPhasesDirty(true);
  };

  const handleUpdatePhaseMeta = (
    phaseId: FuturePhaseId,
    patch: Partial<PhaseRow>,
  ) => {
    setSnapshot((prev) =>
      prev
        ? {
            ...prev,
            phases: prev.phases.map((p) =>
              p.phase_id === phaseId ? { ...p, ...patch } : p,
            ),
          }
        : prev,
    );
    setPhasesDirty(true);
  };

  const handleDeletePhase = (phaseId: FuturePhaseId) => {
    setSnapshot((prev) =>
      prev
        ? {
            ...prev,
            phases: prev.phases.filter((p) => p.phase_id !== phaseId),
            phaseBudgets: prev.phaseBudgets.filter((r) => r.phase_id !== phaseId),
          }
        : prev,
    );
    setPhasesDirty(true);
  };

  const handleSavePhasesToSheet = () => {
    if (!accessToken || !snapshot) return;
    void runWrite(async () => {
      await savePhasesToSheet(
        accessToken,
        snapshot.phases,
        snapshot.phaseBudgets,
      );
      await fetchSheet(accessToken);
    });
  };

  const handleDiscardPhaseChanges = () => {
    if (!accessToken) return;
    void fetchSheet(accessToken);
  };

  const handleToggleTrip = (tripId: string) => {
    const current = snapshot?.tripBuckets.find((t) => t.trip_id === tripId);
    if (!current) return;
    const nextActive = !current.is_active;

    setSnapshot((prev) =>
      prev
        ? {
            ...prev,
            tripBuckets: prev.tripBuckets.map((t) =>
              t.trip_id === tripId ? { ...t, is_active: nextActive } : t,
            ),
          }
        : prev,
    );
    if (!accessToken) return;
    void runWrite(() =>
      updateTripBucketCells(accessToken, tripId, { is_active: nextActive }),
    );
  };

  const handleUpdateTrip = (tripId: string, patch: Partial<TripBucketRow>) => {
    setSnapshot((prev) =>
      prev
        ? {
            ...prev,
            tripBuckets: prev.tripBuckets.map((t) =>
              t.trip_id === tripId ? { ...t, ...patch } : t,
            ),
          }
        : prev,
    );
    if (!accessToken) return;
    scheduleWrite(`trip:${tripId}:${Object.keys(patch).join(',')}`, () =>
      updateTripBucketCells(accessToken, tripId, patch),
    );
  };

  const activeTripCount =
    snapshot?.tripBuckets.filter((t) => t.is_active).length ?? 0;

  const statusText = !accessToken
    ? 'Signed Out'
    : loading
      ? 'Syncing…'
      : savingCount > 0
        ? 'Saving…'
        : lastSavedAt
          ? `Saved ${lastSavedAt}`
          : 'Synced (read/write)';

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <header className="sticky top-0 z-30 border-b border-zinc-800 bg-zinc-950/95">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <h1 className="text-sm font-semibold text-zinc-100 sm:text-base">
              2027 Budget &amp; Trip Buckets
            </h1>
            <span
              className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                savingCount > 0
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                  : 'border-zinc-800 bg-zinc-900 text-zinc-400'
              }`}
            >
              {statusText}
            </span>
            {snapshot && summary && (
              <ReconciliationBadge
                engineRows={summary.rows}
                sheetRows={snapshot.sheetPlan}
              />
            )}
          </div>

          <div className="flex items-center gap-2">
            {snapshot && (
              <nav
                aria-label="Primary sections"
                className="inline-flex rounded-lg border border-zinc-800 bg-zinc-900 p-0.5 text-xs"
              >
                <button
                  type="button"
                  onClick={() => setActiveTab('dashboard')}
                  className={`rounded-md px-3 py-1.5 font-medium transition ${
                    activeTab === 'dashboard'
                      ? 'bg-zinc-800 text-zinc-100'
                      : 'text-zinc-500 hover:text-zinc-300'
                  }`}
                >
                  Dashboard
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('budget')}
                  className={`rounded-md px-3 py-1.5 font-medium transition ${
                    activeTab === 'budget'
                      ? 'bg-zinc-800 text-zinc-100'
                      : 'text-zinc-500 hover:text-zinc-300'
                  }`}
                >
                  Budget
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('trips')}
                  className={`rounded-md px-3 py-1.5 font-medium transition ${
                    activeTab === 'trips'
                      ? 'bg-zinc-800 text-zinc-100'
                      : 'text-zinc-500 hover:text-zinc-300'
                  }`}
                >
                  Trips{' '}
                  <span className="num ml-1 text-emerald-400">{activeTripCount}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('history')}
                  className={`rounded-md px-3 py-1.5 font-medium transition ${
                    activeTab === 'history'
                      ? 'bg-zinc-800 text-zinc-100'
                      : 'text-zinc-500 hover:text-zinc-300'
                  }`}
                >
                  History
                </button>
              </nav>
            )}

            {accessToken ? (
              <>
                <button
                  type="button"
                  onClick={() => void fetchSheet(accessToken)}
                  className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-300 hover:bg-zinc-800"
                  title="Reload from Google Sheet"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                </button>
                <button
                  type="button"
                  disabled={!snapshot}
                  onClick={() => setAssumptionsOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-300 hover:bg-zinc-800 disabled:opacity-40"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Config</span>
                </button>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                  title="Sign out"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => void handleConnect()}
                className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-emerald-400"
              >
                Connect Google Sheet
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-5 px-4 py-5 sm:px-6">
        {!accessToken && (
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-8 text-center">
            <h2 className="text-base font-semibold text-zinc-100">
              Connect your Google Sheet
            </h2>
            <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-zinc-400">
              Sign in with Google to read and write <code>config</code>,{' '}
              <code>phase_budgets</code>, and <code>trip_buckets</code> (raw input
              cells only — formula columns stay untouched).
            </p>
            {!clientIdConfigured && (
              <p className="mx-auto mt-3 max-w-md rounded-md border border-rose-500/30 bg-rose-500/5 px-3 py-2 text-[11px] text-rose-300">
                Missing <code>VITE_GOOGLE_CLIENT_ID</code> in <code>.env.local</code>.
              </p>
            )}
            <div className="mt-5 flex justify-center gap-2">
              <button
                type="button"
                onClick={() => void handleConnect()}
                className="rounded-md bg-emerald-500 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-emerald-400"
              >
                Connect Google Sheet
              </button>
              <a
                href={SHEET_URL}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-md border border-zinc-800 px-3 py-2 text-xs text-zinc-300 hover:bg-zinc-800"
              >
                Open Sheet <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/5 p-4 text-xs">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
              <div className="space-y-1">
                <p className="font-semibold text-zinc-100">Google Sheets error</p>
                <p className="text-zinc-400">{error}</p>
              </div>
            </div>
          </div>
        )}

        {accessToken && loading && !snapshot && (
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-10 text-center text-sm text-zinc-400">
            Loading live data from 2027 Budget &amp; Trip Bucket Tracker (DB v1)...
          </div>
        )}

        {snapshot && snapshot.missingConfigKeys.length > 0 && (
          <div className="rounded-lg border border-rose-500/30 bg-rose-500/5 px-4 py-2 text-xs text-rose-300">
            Missing keys in <code>config</code> tab:{' '}
            {snapshot.missingConfigKeys.join(', ')}
          </div>
        )}

        {snapshot && summary && (
          <>
            {activeTab !== 'budget' && (
              <KpiBar config={snapshot.config} summary={summary} />
            )}

            {activeTab === 'dashboard' && (
              <div className="space-y-5">
                <CashFlowChart rows={summary.rows} config={snapshot.config} />
                <ActualsHealthCheck
                  transactions={snapshot.transactions}
                  phases={snapshot.phases}
                  phaseBudgets={snapshot.phaseBudgets}
                />
              </div>
            )}

            {activeTab === 'budget' && (
              <div className="space-y-5">
                <AnnualSavingsSummary
                  rows={summary.rows}
                  config={snapshot.config}
                />
                <PhaseBudgetEditor
                  phases={snapshot.phases}
                  phaseBudgets={snapshot.phaseBudgets}
                  planRows={summary.rows}
                  transactions={snapshot.transactions}
                  trips={summary.trips}
                  isDirty={phasesDirty}
                  isSaving={savingCount > 0}
                  onSaveToSheet={handleSavePhasesToSheet}
                  onDiscardChanges={handleDiscardPhaseChanges}
                  onUpdateRow={handleUpdatePhaseRow}
                  onAddCategory={handleAddCategory}
                  onRemoveCategory={handleRemoveCategory}
                  onCreatePhase={handleCreatePhase}
                  onUpdatePhaseMeta={handleUpdatePhaseMeta}
                  onDeletePhase={handleDeletePhase}
                  onToggleTrip={handleToggleTrip}
                />
              </div>
            )}

            {activeTab === 'trips' && (
              <TripBucketsTab
                trips={summary.trips}
                onToggleTrip={handleToggleTrip}
                onUpdateTrip={handleUpdateTrip}
              />
            )}

            {activeTab === 'history' && (
              <HistoryDashboard transactions={snapshot.transactions} />
            )}
          </>
        )}
      </main>

      <footer className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 border-t border-zinc-800 px-4 py-4 text-[11px] text-zinc-500 sm:px-6">
        <span>
          Source: 2027 Budget &amp; Trip Bucket Tracker (DB v1) · transactions read-only
        </span>
      </footer>

      {snapshot && (
        <AssumptionsDrawer
          open={assumptionsOpen}
          onClose={() => setAssumptionsOpen(false)}
          config={snapshot.config}
          onChange={handleUpdateConfig}
        />
      )}
    </div>
  );
}
