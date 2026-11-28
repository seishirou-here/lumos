import type { CalendarEventItem, CalendarOccurrence, CalendarTagItem } from '@shared/types';

export interface TimelineViewProps {
  todayStr: string;
  events: CalendarEventItem[];
  tags: CalendarTagItem[];
  tagMap: Map<string, CalendarTagItem>;
  hiddenTagIds: Set<string>;
  searchQuery: string;
  onSelectOccurrence: (occ: CalendarOccurrence) => void;
  onEditEvent: (event: CalendarEventItem) => void;
  onCreateEvent: (defaultTagId?: string) => void;
}

export function TimelineView(_props: TimelineViewProps) {
  return (
    <div className="rounded-2xl border border-lumos-line/70 bg-lumos-surface/80 p-8 text-center text-xs text-zinc-400">
      Timeline View sedang disiapkan…
    </div>
  );
}
