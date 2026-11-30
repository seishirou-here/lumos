/**
 * Shared data contracts used by the PWA (`src/web`), always-on watcher
 * (`src/watcher`), and recurrence/reminder utilities (`src/shared`).
 */

/** Lifecycle of a memo while it lives in the on-device queue. */
export type MemoSyncStatus = 'pending' | 'syncing' | 'synced' | 'failed';

/** Review lifecycle for memos tagged with `#agy` awaiting laptop approval. */
export type AgyStatus = 'pending' | 'done' | 'dismissed';

/** A single memo item captured on phone or laptop. */
export interface MemoItem {
  id: string;
  content: string;
  createdAt: number;
  status: MemoSyncStatus;
  tags?: string[];
  /** Whether the memo has been checked off as completed. */
  completed?: boolean;
  /** Whether the memo is pinned to the top of the Active stream & Today hub. */
  pinned?: boolean;
  /** Timestamp when the memo was last edited. */
  updatedAt?: number;
  /** Timestamp when the memo was marked completed. */
  completedAt?: number;
  /** Whether the memo has been moved to the archive view. */
  archived?: boolean;
  /** Timestamp when the memo was soft-deleted (30-day retention before permanent delete). */
  deletedAt?: number;
  /** Queue state when memo includes `#agy` (pending until reviewed & approved in AGY). */
  agyStatus?: AgyStatus;
  /** Short outcome summary recorded after AGY executes or dismisses the memo. */
  agyNote?: string;
  /** Timestamp when `agyStatus` was last updated. */
  agyUpdatedAt?: number;
  /** Optional legacy task identifier if migrated from older versions. */
  kanbanTaskId?: string;
}

/** Batch of queued memos sent from the client to the host. */
export interface DumpPayload {
  memos: MemoItem[];
}

/** Acknowledgement returned by the host after a memo dump. */
export interface DumpResult {
  received: number;
  accepted: string[];
}

/** Archived memo history returned by `GET /api/memos`. */
export interface GetMemosResponse {
  memos: MemoItem[];
  total: number;
}

/** Metadata tag tracking statistics. */
export interface TagStat {
  tag: string;
  total: number;
  completed: number;
  active: number;
}

/** Response returned by `GET /api/tags`. */
export interface GetTagsResponse {
  tags: TagStat[];
  totalTags: number;
  totalMemos: number;
  completedMemos: number;
  activeMemos: number;
}

/** Health of the host's SQLite archive. */
export interface DbHealth {
  status: 'ok' | 'error';
  memoCount: number;
  error?: string;
}

/** Heartbeat response of the host bridge. */
export interface HealthStatus {
  status: string;
  timestamp: number;
  version: string;
  db: DbHealth;
  sseClients?: number;
}

/** Curated OLED-safe swatch keys harmonious with both Kuro Sakura and Kuro Midori. */
export type CalendarColorKey =
  | 'teal'
  | 'amber'
  | 'violet'
  | 'rose'
  | 'sky'
  | 'emerald'
  | 'coral'
  | 'slate';

/** Supported recurrence frequencies for calendar events. */
export type RecurrenceFreq = 'none' | 'weekly' | 'monthly' | 'yearly';

/** Recurrence rule attached to a CalendarEventItem. */
export interface CalendarRecurrence {
  freq: RecurrenceFreq;
  /** Repeat every N weeks/months/years (defaults to 1). */
  interval?: number;
  /** For `weekly`: weekday indices 0 (Sun) .. 6 (Sat). Defaults to start date's weekday. */
  byWeekday?: number[];
  /** Optional inclusive end date (`YYYY-MM-DD`). */
  until?: string;
  /** Specific occurrence start dates (`YYYY-MM-DD`) excluded from the series. */
  exdates?: string[];
}

/** User-managed calendar category tag stored in Firestore `calendarTags/{id}`. */
export interface CalendarTagItem {
  id: string;
  /** Display name without leading `#` (e.g. `kuliah`, `event`, `personal`). */
  name: string;
  color: CalendarColorKey;
  /** Marks a tag as private (defaults to true for `#personal`); excluded by safe-share exports. */
  isPrivate?: boolean;
  /** Optional default reminder offsets (minutes before start) applied when selecting this tag. */
  defaultReminderOffsets?: number[];
  sortOrder: number;
  createdAt: number;
}

/** Standard calendar event item stored in Firestore `calendarEvents/{id}`. */
export interface CalendarEventItem {
  id: string;
  title: string;
  /** Local wall-clock date (`YYYY-MM-DD`) for all-day, or `YYYY-MM-DDTHH:mm` for timed events. */
  start: string;
  /** Optional local wall-clock inclusive end date (`YYYY-MM-DD`) or `YYYY-MM-DDTHH:mm`. */
  end?: string;
  allDay?: boolean;
  description?: string;
  location?: string;
  /** Tag IDs / lowercase slugs referencing `calendarTags`. */
  tags?: string[];
  /** Optional color key override; defaults to first matching tag's color. */
  color?: CalendarColorKey | string;
  /** Optional weekly / monthly / yearly recurrence rule. */
  recurrence?: CalendarRecurrence;
  /**
   * Legacy single reminder offset in minutes before occurrence start.
   * Kept in sync with `reminderOffsets[0]` for backward compatibility.
   */
  reminderMinutes?: number | null;
  /**
   * Up to 3 reminder offsets in minutes before occurrence start (e.g. `[1440, 30, 0]`).
   */
  reminderOffsets?: number[];
  /** For all-day events with reminders: local HH:mm time on trigger day (default `'07:00'`). */
  reminderTime?: string;
  createdAt?: number;
  updatedAt?: number;
}

/** Compact reminder index stored in `meta/reminderIndex` for 1-read/min Cloudflare Cron. */
export interface ReminderIndexDoc {
  version: number;
  updatedAt: number;
  events: CalendarEventItem[];
}

/** Pre-filled calendar draft created from a Memo via "Jadikan Jadwal". */
export interface ScheduleDraftFromMemo {
  memoId: string;
  title: string;
  description?: string;
  startDate: string;
  startTime?: string | null;
  allDay: boolean;
  tags?: string[];
}

/** Materialized single occurrence of a CalendarEventItem within a date window. */
export interface CalendarOccurrence {
  /** Unique key per occurrence: `${eventId}::${occurrenceDate}`. */
  occurrenceKey: string;
  /** Base event document ID in Firestore. */
  eventId: string;
  /** Base event reference. */
  event: CalendarEventItem;
  /** Local occurrence start date (`YYYY-MM-DD`). */
  occurrenceDate: string;
  /** Local inclusive occurrence end date (`YYYY-MM-DD`). */
  endDate: string;
  /** Local start time `HH:mm` for timed events, else `null`. */
  startTime: string | null;
  /** Local end time `HH:mm` for timed events, else `null`. */
  endTime: string | null;
  allDay: boolean;
  isRecurring: boolean;
}
