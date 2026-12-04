import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/utils/cn';

export const Section = ({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) => (
  <section className="px-3 pb-4">
    <div className="mb-1 flex min-h-8 items-center justify-between px-2">
      <h3 className="text-[13px] font-semibold text-muted">{title}</h3>
      {action}
    </div>
    {children && <div className="rounded-[17px] bg-surface/80 px-3 py-1.5">{children}</div>}
  </section>
);

export const Row = ({ icon: Icon, label, note, onClick, danger }: {
  icon: LucideIcon; label: string; note?: string; onClick: () => void; danger?: boolean;
}) => (
  <button type="button" onClick={onClick} className={cn('-mx-2 flex min-h-11 w-[calc(100%+16px)] items-center gap-3 rounded-control px-2 py-1.5 text-left text-[14.5px] hover:bg-hover', danger && 'text-danger')}>
    <Icon className={cn('size-[18px] shrink-0', !danger && 'text-accent-text')} strokeWidth={1.7} aria-hidden="true" />
    <span className="min-w-0">
      {label}
      {note && <span className="block text-[12.5px] text-faint">{note}</span>}
    </span>
  </button>
);
