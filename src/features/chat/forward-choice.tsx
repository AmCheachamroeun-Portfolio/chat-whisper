import { Avatar } from '@/components/ui/avatar';

/** One conversation that can be chosen as a destination. */
export function ForwardChoice({ id, title, avatarUrl, seed, saved, selected, full, onToggle }: {
  id: string; title: string; avatarUrl?: string | null; seed?: string; saved?: boolean; selected: boolean; full: boolean; onToggle: () => void;
}) {
  return (
    <li>
      <label className="flex min-h-13 cursor-pointer items-center gap-3 rounded-control px-1.5 hover:bg-hover">
        <Avatar name={title} src={avatarUrl} seed={seed ?? id} size={36} saved={saved} />
        <span className="min-w-0 flex-1 truncate font-medium">{title}</span>
        <input type="checkbox" className="size-5 accent-[var(--accent)]" checked={selected} disabled={!selected && full} onChange={onToggle} />
      </label>
    </li>
  );
}
