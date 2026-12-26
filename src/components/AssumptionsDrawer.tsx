import { X } from 'lucide-react';
import { BudgetConfig } from '../types/budget';

interface AssumptionsDrawerProps {
  open: boolean;
  onClose: () => void;
  config: BudgetConfig;
  onChange: (patch: Partial<BudgetConfig>) => void;
}

const FIELDS: Array<{ key: keyof BudgetConfig; label: string; step?: number }> = [
  { key: 'starting_checking_balance', label: 'Starting Checking (Jan 2027)', step: 100 },
  { key: 'checking_floor', label: 'Checking Floor Alert', step: 100 },
  { key: 'gt_refund_spring_2027_est', label: 'GT Refund (Jan 2027)', step: 100 },
  { key: 'irs_401k_limit_2027', label: 'IRS 401(k) Limit 2027', step: 500 },
  { key: 'irs_ira_limit_2027', label: 'IRS IRA Limit 2027', step: 500 },
  { key: 'house_down_payment_goal', label: 'House Down Payment Goal', step: 1000 },
];

export function AssumptionsDrawer({
  open,
  onClose,
  config,
  onChange,
}: AssumptionsDrawerProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <aside className="relative z-10 flex h-full w-full max-w-sm flex-col border-l border-zinc-800 bg-zinc-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-4">
          <h2 className="text-sm font-semibold text-zinc-100">Sheet Config</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
            aria-label="Close config panel"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4 text-xs">
          <p className="rounded-md border border-zinc-800 bg-zinc-950 p-2.5 text-[11px] text-zinc-400">
            Changes sync directly to the <code>value</code> column in your <code>config</code> tab.
          </p>
          {FIELDS.map((field) => (
            <label key={field.key} className="block text-zinc-400">
              {field.label}
              <input
                type="number"
                step={field.step ?? 50}
                value={Number(config[field.key])}
                onChange={(e) => {
                  const parsed = Number(e.target.value);
                  onChange({ [field.key]: Number.isFinite(parsed) ? parsed : 0 });
                }}
                className="num mt-1 w-full rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-sm text-zinc-100 outline-none focus:border-emerald-500/70"
              />
            </label>
          ))}
        </div>
      </aside>
    </div>
  );
}
