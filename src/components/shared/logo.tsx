import { cn } from '@/utils/cn';

/** Two voices facing each other, interlocked: the ChatWhisper mark. */
export function LogoMark({ size = 32, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" className={className} aria-hidden="true">
      <rect width="64" height="64" rx="17" fill="#1c1a17" />
      <path d="M29 15.5a14 14 0 0 0-9.4 24.4L17.5 48l9.6-4.9" fill="none" stroke="#f7f2ec" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M35 48.5a14 14 0 0 0 9.4-24.4l2.1-8.1-9.6 4.9" fill="none" stroke="#e57a52" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Logo({ size = 28, className }: { size?: number; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <LogoMark size={size} />
      <span className="text-[17px] font-semibold tracking-[-0.025em]">
        Chat<span className="font-medium text-muted">Whisper</span>
      </span>
    </span>
  );
}
