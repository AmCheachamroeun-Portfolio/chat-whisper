'use client';

import { useId, useState } from 'react';
import { toastError } from '@/stores/toast';
import type { GroupPermissions } from '@/types/models';
import { cn } from '@/utils/cn';
import { groupPermissions } from './permissions';

const ITEMS: Array<[keyof GroupPermissions, string]> = [
  ['send', 'Send messages'], ['edit', 'Edit name, photo and description'], ['add', 'Add members'], ['pin', 'Pin messages'],
];

/** Who may do what in a group. Only the owner is offered this, and only the owner's change is accepted. */
export function PermissionsEditor({ value, onChange }: {
  value: Partial<GroupPermissions> | undefined;
  onChange: (next: GroupPermissions) => Promise<unknown>;
}) {
  const id = useId();
  const [saving, setSaving] = useState<GroupPermissions | null>(null);
  const current = saving ?? groupPermissions(value);

  const set = async (key: keyof GroupPermissions, who: GroupPermissions[typeof key]) => {
    const next = { ...current, [key]: who };
    setSaving(next);
    try { await onChange(next); }
    catch (e) { toastError(e); }
    finally { setSaving(null); }
  };

  return (
    <ul className="divide-y divide-line">
      {ITEMS.map(([key, label]) => (
        <li key={key} className="py-2.5">
          <p id={`${id}-${key}`} className="text-[14px] font-medium">{label}</p>
          <div role="radiogroup" aria-labelledby={`${id}-${key}`} className="mt-1.5 grid grid-cols-2 gap-1 rounded-full bg-hover p-[3px]">
            {(['all', 'admins'] as const).map((who) => (
              <label key={who} className={cn('flex h-8 cursor-pointer items-center justify-center rounded-full text-[13px] font-medium has-focus-visible:outline-2 has-focus-visible:outline-accent-text', current[key] === who ? 'bg-surface shadow-bubble' : 'text-muted')}>
                <input type="radio" name={`${id}-${key}`} className="sr-only" checked={current[key] === who} disabled={!!saving} onChange={() => void set(key, who)} />
                {who === 'all' ? 'Everyone' : 'Admins only'}
              </label>
            ))}
          </div>
        </li>
      ))}
    </ul>
  );
}
