import { ChevronLeft, PanelRight, Search } from 'lucide-react';
import { Avatar } from '@/components/ui/avatar';
import { IconButton } from '@/components/ui/button';
import { cn } from '@/utils/cn';

export function ThreadHeader({ title, subtitle, typing, avatarUrl, seed, online, saved, searching, detailsOpen, onBack, onSearch, onDetails }: {
  title: string;
  subtitle: string;
  typing: boolean;
  avatarUrl: string | null;
  seed: string;
  online?: boolean;
  saved?: boolean;
  searching: boolean;
  detailsOpen: boolean;
  onBack: () => void;
  onSearch: () => void;
  /** Omit where there is no details view, as in the demo. */
  onDetails?: () => void;
}) {
  return (
    <header className="glass pt-safe max-md:rounded-b-[22px] max-md:border-x-0 max-md:border-t-0 md:m-2 md:rounded-[19px]">
      <div className="flex h-15 items-center gap-1 px-1.5 md:px-2.5">
        <button type="button" aria-label="Back to chats" onClick={onBack} className="flex size-10 shrink-0 items-center justify-center rounded-full text-accent-text hover:bg-hover md:hidden"><ChevronLeft className="size-6" /></button>
        <div onClick={onDetails} className={cn('flex min-w-0 flex-1 items-center gap-3 rounded-[14px] py-1 pr-2 pl-0.5 text-left', onDetails && 'cursor-pointer')}>
          <Avatar name={title} src={avatarUrl} seed={seed} size={40} online={online} saved={saved} />
          <span className="min-w-0">
            <h1 className="truncate text-[15.5px] leading-5 font-semibold">{title}</h1>
            <span aria-live="polite" className={cn('block truncate text-[12.5px]', typing ? 'font-medium text-accent-text' : 'text-faint')}>{subtitle}</span>
          </span>
        </div>
        <IconButton label="Search in conversation" data-shortcut="find" active={searching} onClick={onSearch}><Search className="size-5" strokeWidth={1.75} /></IconButton>
        {onDetails && <IconButton label="Conversation details" data-shortcut="details" active={detailsOpen} onClick={onDetails}><PanelRight className="size-5" strokeWidth={1.75} /></IconButton>}
      </div>
    </header>
  );
}
