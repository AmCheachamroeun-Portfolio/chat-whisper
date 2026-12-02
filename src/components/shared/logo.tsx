import { useId } from 'react';
import { cn } from '@/utils/cn';

/** Two voices facing each other, interlocked: the ChatWhisper mark. */
export function LogoMark({ size = 32, className }: { size?: number; className?: string }) {
  const fill = useId();
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={fill} x1="0" y1="0" x2="0.4" y2="1">
          <stop offset="0" stopColor="#3d7ad6" />
          <stop offset="1" stopColor="#1b3f86" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="19" fill={`url(#${fill})`} />
      <path d="M29 15.5a14 14 0 0 0-9.4 24.4L17.5 48l9.6-4.9" fill="none" stroke="#ffffff" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M35 48.5a14 14 0 0 0 9.4-24.4l2.1-8.1-9.6 4.9" fill="none" stroke="#b9d7ff" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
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
