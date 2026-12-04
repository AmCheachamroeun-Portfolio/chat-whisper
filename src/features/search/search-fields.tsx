'use client';

import { cn } from '@/utils/cn';
import { dayBound, SEARCH_KINDS, type Criteria } from './criteria';

const iso = (ms: number | null) => {
  if (ms === null) return '';
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export function KindChips({ criteria, onChange }: { criteria: Criteria; onChange: (next: Criteria) => void }) {
  return (
    <div className="flex gap-1 overflow-x-auto [scrollbar-width:none]" role="group" aria-label="Filter by type">
      {SEARCH_KINDS.map(([kind, label]) => (
        <button key={kind} type="button" aria-pressed={criteria.kind === kind} onClick={() => onChange({ ...criteria, kind })}
          className={cn('h-7 shrink-0 rounded-full px-3 text-[12.5px] font-medium whitespace-nowrap', criteria.kind === kind ? 'bg-accent-soft text-accent-text' : 'text-faint hover:text-ink')}>{label}</button>
      ))}
    </div>
  );
}

const control = 'field !min-h-9 !px-2.5 !py-1 !text-[14px]';

export function DateAndSender({ criteria, onChange, senders }: {
  criteria: Criteria;
  onChange: (next: Criteria) => void;
  senders?: Array<{ uid: string; name: string }>;
}) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {senders && senders.length > 1 && (
        <label className="col-span-2 text-[12px] font-medium text-muted">From
          <select className={control} value={criteria.sender ?? ''} onChange={(e) => onChange({ ...criteria, sender: e.target.value || null })}>
            <option value="">Anyone</option>
            {senders.map((s) => <option key={s.uid} value={s.uid}>{s.name}</option>)}
          </select>
        </label>
      )}
      <label className="text-[12px] font-medium text-muted">Since
        <input type="date" className={control} value={iso(criteria.from)} max={iso(criteria.to) || undefined} onChange={(e) => onChange({ ...criteria, from: dayBound(e.target.value, 'start') })} />
      </label>
      <label className="text-[12px] font-medium text-muted">Until
        <input type="date" className={control} value={iso(criteria.to)} min={iso(criteria.from) || undefined} onChange={(e) => onChange({ ...criteria, to: dayBound(e.target.value, 'end') })} />
      </label>
    </div>
  );
}
