import { useId, type InputHTMLAttributes, type ReactNode, type Ref, type TextareaHTMLAttributes } from 'react';
import { cn } from '@/utils/cn';

interface Shared {
  label: string;
  error?: string;
  hint?: ReactNode;
}

function Frame({ id, label, error, hint, children }: Shared & { id: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-[13px] font-medium text-muted">{label}</label>
      {children}
      {error ? (
        <p id={`${id}-note`} role="alert" className="text-[13px] text-danger">{error}</p>
      ) : hint ? (
        <p id={`${id}-note`} className="text-[13px] text-faint">{hint}</p>
      ) : null}
    </div>
  );
}

export function TextField({ label, error, hint, className, ref, ...rest }: Shared & InputHTMLAttributes<HTMLInputElement> & { ref?: Ref<HTMLInputElement> }) {
  const id = useId();
  return (
    <Frame id={id} label={label} error={error} hint={hint}>
      <input id={id} ref={ref} className={cn('field', className)} aria-invalid={!!error} aria-describedby={error || hint ? `${id}-note` : undefined} {...rest} />
    </Frame>
  );
}

export function TextArea({ label, error, hint, className, ref, ...rest }: Shared & TextareaHTMLAttributes<HTMLTextAreaElement> & { ref?: Ref<HTMLTextAreaElement> }) {
  const id = useId();
  return (
    <Frame id={id} label={label} error={error} hint={hint}>
      <textarea id={id} ref={ref} rows={3} className={cn('field resize-none', className)} aria-invalid={!!error} aria-describedby={error || hint ? `${id}-note` : undefined} {...rest} />
    </Frame>
  );
}

export function Switch({ label, description, checked, onChange, disabled }: {
  label: string;
  description?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (value: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="flex items-center justify-between gap-6 py-3.5">
      <div>
        <p id={id} className="font-medium">{label}</p>
        {description && <p id={`${id}-d`} className="mt-0.5 text-[13.5px] text-faint">{description}</p>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={id}
        aria-describedby={description ? `${id}-d` : undefined}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn('relative h-[28px] w-[48px] shrink-0 rounded-full transition-colors disabled:opacity-50 after:absolute after:-inset-x-1 after:-inset-y-2', checked ? 'bg-accent' : 'bg-line-strong')}
      >
        <span className={cn('absolute top-[3px] left-[3px] size-[22px] rounded-full bg-white shadow-[0_1px_3px_rgb(0_0_0/0.25)] transition-transform duration-150', checked && 'translate-x-[20px]')} />
      </button>
    </div>
  );
}
