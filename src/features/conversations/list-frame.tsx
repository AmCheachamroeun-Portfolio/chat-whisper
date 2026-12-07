'use client';

import { ArrowDownUp, Check, Dot, Search } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { IconButton } from '@/components/ui/button';
import { ContextMenu, type Anchor } from '@/components/ui/menu';
import type { ConversationFilter, ConversationSort } from '@/features/chat/model';
import { cn } from '@/utils/cn';

const FILTERS: Array<[ConversationFilter, string]> = [['all', 'All'], ['unread', 'Unread'], ['groups', 'Groups'], ['archived', 'Archived']];

/** The sidebar around a list of conversations: title, search, filters and the scrolling list. */
export function ListFrame({ action, notice, query, onQuery, filter, onFilter, sort, onSort, children }: {
  action?: ReactNode;
  notice?: ReactNode;
  query: string;
  onQuery: (value: string) => void;
  filter: ConversationFilter;
  onFilter: (value: ConversationFilter) => void;
  /** Leave both out for a list that is always newest first. */
  sort?: ConversationSort;
  onSort?: (value: ConversationSort) => void;
  children: ReactNode;
}) {
  return (
    <section aria-label="Chat list" className="panel flex h-full min-h-0 flex-col">
      <div className="pt-safe shrink-0 px-3">
        <div className="flex h-15 items-center justify-between pl-1.5">
          <h1 className="text-[22px] font-bold">Chats</h1>
          <div className="flex items-center gap-1">
            {sort && onSort && <SortButton sort={sort} onSort={onSort} />}
            {action}
          </div>
        </div>
        {notice}
        <label className="relative block">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-faint" aria-hidden="true" />
          <input type="search" data-shortcut="search" value={query} onChange={(e) => onQuery(e.target.value)} placeholder="Search conversations" aria-label="Search conversations"
            onKeyDown={(e) => { if (e.key === 'Escape' && query) { e.stopPropagation(); onQuery(''); } }}
            className="h-10 w-full rounded-full border border-line bg-surface/85 pr-3 pl-10 text-[16px] outline-none transition-colors placeholder:text-faint focus:border-accent md:h-9.5 md:text-[14px]" />
        </label>
        <div className="mt-2.5 mb-1 flex rounded-full bg-hover p-[3px]" role="group" aria-label="Filter conversations">
          {FILTERS.map(([key, label]) => (
            <button key={key} type="button" aria-pressed={filter === key} onClick={() => onFilter(key)}
              className={cn('h-8 flex-auto rounded-full px-2 text-[13px] font-medium transition-colors', filter === key ? 'bg-surface text-ink shadow-bubble' : 'text-faint hover:text-ink')}>{label}</button>
          ))}
        </div>
      </div>
      <nav aria-label="Conversations" className="scroll-area flex-1 px-1.5 py-1.5">{children}</nav>
    </section>
  );
}

const SORTS: Array<[ConversationSort, string]> = [['recent', 'Newest first'], ['unread', 'Unread first'], ['name', 'By name']];

function SortButton({ sort, onSort }: { sort: ConversationSort; onSort: (value: ConversationSort) => void }) {
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const current = SORTS.find(([key]) => key === sort)![1];
  return (
    <>
      <IconButton label={`Sort conversations: ${current}`} aria-haspopup="menu" onClick={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        setAnchor({ x: r.left - 140, y: r.bottom + 6 });
      }}><ArrowDownUp className="size-[18px]" strokeWidth={1.75} /></IconButton>
      {anchor && <ContextMenu anchor={anchor} label="Sort conversations" onClose={() => setAnchor(null)}
        items={SORTS.map(([key, label]) => ({ label, icon: key === sort ? Check : Dot, onSelect: () => onSort(key) }))} />}
    </>
  );
}

export const NEW_BUTTON = 'flex size-10 items-center justify-center rounded-full bg-accent-soft text-accent-text transition-[background-color,transform] hover:bg-accent hover:text-accent-ink active:scale-95';
