import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/utils/cn';

export function EmptyState({ icon: Icon, title, children, action, className }: {
  icon?: LucideIcon;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-col items-center justify-center px-8 py-12 text-center', className)}>
      {Icon && (
        <span className="mb-4 flex size-14 items-center justify-center rounded-[34%] bg-accent-soft text-accent-text">
          <Icon className="size-6" strokeWidth={1.6} aria-hidden="true" />
        </span>
      )}
      <p className="font-semibold">{title}</p>
      {children && <div className="mt-1.5 max-w-sm text-[14px] text-faint">{children}</div>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function RowSkeletons({ count = 6 }: { count?: number }) {
  return (
    <div role="status" aria-label="Loading" className="space-y-1 p-2">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="flex items-center gap-3 px-2 py-2.5">
          <div className="skeleton size-11 !rounded-[34%]" />
          <div className="flex-1 space-y-2">
            <div className="skeleton h-3" style={{ width: `${38 + ((i * 17) % 30)}%` }} />
            <div className="skeleton h-3" style={{ width: `${55 + ((i * 23) % 35)}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}

export function PageHeader({ title, children, leading }: { title: string; children?: ReactNode; leading?: ReactNode }) {
  return (
    <header className="pt-safe shrink-0 border-b border-line">
      <div className="flex h-16 items-center gap-2 px-4">
        {leading}
        <h1 className="min-w-0 flex-1 truncate text-[20px] font-semibold">{title}</h1>
        {children}
      </div>
    </header>
  );
}
