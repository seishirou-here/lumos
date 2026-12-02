import type {
  CalendarEventItem,
  CalendarOccurrence,
  CalendarRecurrence,
  CalendarTagItem,
} from './types.js';

export type ExportPresetId = 'safe' | 'active' | 'custom' | 'backup';
export type ExportRangeId = 'week' | 'month' | 'semester' | 'all';
export type ExportFormatId = 'ics' | 'xlsx' | 'csv' | 'md' | 'text' | 'json';
export type MarkdownStyle = 'checklist' | 'table';

export interface ExportFilterOptions {
  /** Selected tag IDs to include. */
  selectedTagIds: string[];
  /** When true, ANY event carrying a private tag is strictly excluded (even if multi-tagged). */
  excludePrivateTags: boolean;
  /** Whether to include events that have no tags at all. */
  includeUntagged: boolean;
  /** Whether to include event descriptions/notes in the exported output. */
  includeDescription: boolean;
  /** Inclusive range bounds `YYYY-MM-DD` (used for occurrence expansion / filtering). */
  rangeStart?: string;
  rangeEnd?: string;
  /** Markdown style when format is `md`. */
  markdownStyle?: MarkdownStyle;
  /** Optional header label for Markdown / Plain Text output. */
  title?: string;
}

const WEEKDAYS_ID_FULL = [
  'Minggu',
  'Senin',
  'Selasa',
  'Rabu',
  'Kamis',
  'Jumat',
  'Sabtu',
] as const;

const ICS_WEEKDAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'] as const;
const DAY_MS = 24 * 60 * 60 * 1000;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function parseYmd(ymd: string): { y: number; m: number; d: number } {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd.trim());
  if (!m) return { y: 2026, m: 1, d: 1 };
  return { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) };
}

function addDaysYmd(ymd: string, delta: number): string {
  const { y, m, d } = parseYmd(ymd);
  const dt = new Date(Date.UTC(y, m - 1, d) + delta * DAY_MS);
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

function weekdayIndex(ymd: string): number {
  const { y, m, d } = parseYmd(ymd);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

function formatDmy(ymd: string): string {
  const { y, m, d } = parseYmd(ymd);
  return `${pad2(d)}/${pad2(m)}/${y}`;
}

function formatCompactYmd(ymd: string): string {
  const { y, m, d } = parseYmd(ymd);
  return `${y}${pad2(m)}${pad2(d)}`;
}

function formatCompactDateTime(ymd: string, hhmm: string): string {
  const [h = '09', min = '00'] = hhmm.split(':');
  return `${formatCompactYmd(ymd)}T${pad2(Number(h))}${pad2(Number(min))}00`;
}

function parseStartEnd(raw: string): { date: string; time: string | null } {
  const m = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}))?/.exec(raw.trim());
  if (!m) return { date: '2026-01-01', time: null };
  return { date: m[1], time: m[2] ?? null };
}

function addOneHourTime(hhmm: string): string {
  const [h = '09', min = '00'] = hhmm.split(':');
  const nextH = (Number(h) + 1) % 24;
  return `${pad2(nextH)}:${min}`;
}

function effectiveOffsets(ev: CalendarEventItem): number[] {
  if (Array.isArray(ev.reminderOffsets) && ev.reminderOffsets.length > 0) {
    return Array.from(
      new Set(
        ev.reminderOffsets
          .filter((v) => typeof v === 'number' && Number.isFinite(v) && v >= 0)
          .map((v) => Math.floor(v)),
      ),
    )
      .sort((a, b) => b - a)
      .slice(0, 3);
  }
  if (typeof ev.reminderMinutes === 'number' && ev.reminderMinutes >= 0) {
    return [Math.floor(ev.reminderMinutes)];
  }
  return [];
}

function formatReminderShort(offsets: number[]): string {
  if (offsets.length === 0) return '-';
  return offsets
    .map((m) => {
      if (m === 0) return 'Tepat waktu';
      if (m < 60) return `${m}m`;
      if (m < 1440 && m % 60 === 0) return `${m / 60}j`;
      if (m === 1440) return 'H-1';
      if (m % 1440 === 0) return `H-${m / 1440}`;
      return `${m}m`;
    })
    .join(', ');
}

function formatRecurrenceShort(rec?: CalendarRecurrence): string {
  if (!rec || rec.freq === 'none') return 'Sekali';
  const interval = Math.max(1, rec.interval ?? 1);
  if (rec.freq === 'weekly') return interval === 1 ? 'Mingguan' : `Tiap ${interval} minggu`;
  if (rec.freq === 'monthly') return interval === 1 ? 'Bulanan' : `Tiap ${interval} bulan`;
  if (rec.freq === 'yearly') return interval === 1 ? 'Tahunan' : `Tiap ${interval} tahun`;
  return 'Berulang';
}

/** Determine whether a calendar tag is marked private (defaults to true for `#personal`). */
export function isTagPrivate(tag: Pick<CalendarTagItem, 'id' | 'name' | 'isPrivate'>): boolean {
  if (typeof tag.isPrivate === 'boolean') return tag.isPrivate;
  const slug = (tag.name || tag.id).toLowerCase();
  return slug === 'personal' || slug === 'pribadi';
}

/** Resolve date range boundaries (`YYYY-MM-DD`) for quick export range presets. */
export function resolveExportRange(
  rangeId: ExportRangeId,
  todayYmd: string,
): { start: string; end: string; label: string } {
  if (rangeId === 'week') {
    const wd = weekdayIndex(todayYmd);
    const monOffset = wd === 0 ? -6 : 1 - wd;
    const start = addDaysYmd(todayYmd, monOffset);
    const end = addDaysYmd(start, 6);
    return { start, end, label: `Minggu Ini (${formatDmy(start)} – ${formatDmy(end)})` };
  }
  if (rangeId === 'month') {
    const { y, m } = parseYmd(todayYmd);
    const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const start = `${y}-${pad2(m)}-01`;
    const end = `${y}-${pad2(m)}-${pad2(lastDay)}`;
    return { start, end, label: `Bulan Ini (${pad2(m)}/${y})` };
  }
  if (rangeId === 'semester') {
    const start = todayYmd;
    const end = addDaysYmd(todayYmd, 180);
    return { start, end, label: `Semester (${formatDmy(start)} – ${formatDmy(end)})` };
  }
  // 'all' — 30 days back to 365 days ahead for materialized table views
  const start = addDaysYmd(todayYmd, -30);
  const end = addDaysYmd(todayYmd, 365);
  return { start, end, label: 'Semua Jadwal' };
}

/**
 * Return true when any selected tag ID corresponds to a private tag (custom `isPrivate`
 * or built-in `#personal`/`#pribadi`). Used by Export UI to keep `excludePrivateTags`
 * automatically enabled whenever zero private tags are selected.
 */
export function hasPrivateTagSelected(
  selectedTagIds: string[],
  tags: CalendarTagItem[],
): boolean {
  const privateSet = new Set<string>(['personal', 'pribadi']);
  for (const tag of tags) {
    if (isTagPrivate(tag)) {
      privateSet.add(tag.id.toLowerCase());
      privateSet.add(tag.name.toLowerCase());
    }
  }
  return selectedTagIds.some((id) => privateSet.has(id.toLowerCase()));
}

/**
 * Filter CalendarEventItems according to selected tag IDs & privacy guardrails.
 * Guarantees multi-tagged events with a private tag (e.g. `#kuliah` + `#personal`)
 * are excluded whenever `excludePrivateTags` is true.
 */
export function filterEventsForExport(
  events: CalendarEventItem[],
  tags: CalendarTagItem[],
  options: Pick<
    ExportFilterOptions,
    'selectedTagIds' | 'excludePrivateTags' | 'includeUntagged'
  >,
): CalendarEventItem[] {
  const selectedSet = new Set(options.selectedTagIds.map((t) => t.toLowerCase()));
  const privateSet = new Set<string>(['personal', 'pribadi']);
  for (const tag of tags) {
    if (isTagPrivate(tag)) {
      privateSet.add(tag.id.toLowerCase());
      privateSet.add(tag.name.toLowerCase());
    } else {
      privateSet.delete(tag.id.toLowerCase());
      privateSet.delete(tag.name.toLowerCase());
    }
  }

  return events.filter((ev) => {
    const evTags = (ev.tags ?? []).map((t) => t.toLowerCase());

    if (options.excludePrivateTags && evTags.some((t) => privateSet.has(t))) {
      return false;
    }

    if (evTags.length === 0) {
      return options.includeUntagged;
    }

    return evTags.some((t) => selectedSet.has(t));
  });
}

// ── 1. iCalendar (.ics — RFC 5545 + RRULE + EXDATE + VALARM) ────────────

function escapeIcsText(raw: string): string {
  return raw
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

function foldIcsLine(line: string): string {
  if (line.length <= 74) return line;
  const chunks: string[] = [];
  let cursor = 0;
  while (cursor < line.length) {
    const width = cursor === 0 ? 74 : 73;
    chunks.push((cursor === 0 ? '' : ' ') + line.slice(cursor, cursor + width));
    cursor += width;
  }
  return chunks.join('\r\n');
}

function buildIcsRrule(ev: CalendarEventItem): string | null {
  const rec = ev.recurrence;
  if (!rec || rec.freq === 'none') return null;

  const parts: string[] = [`FREQ=${rec.freq.toUpperCase()}`];
  if (rec.interval && rec.interval > 1) {
    parts.push(`INTERVAL=${Math.floor(rec.interval)}`);
  }
  if (rec.freq === 'weekly' && rec.byWeekday && rec.byWeekday.length > 0) {
    const days = Array.from(new Set(rec.byWeekday))
      .filter((d) => d >= 0 && d <= 6)
      .sort((a, b) => a - b)
      .map((d) => ICS_WEEKDAYS[d]);
    if (days.length > 0) parts.push(`BYDAY=${days.join(',')}`);
  }
  if (rec.until && /^\d{4}-\d{2}-\d{2}$/.test(rec.until)) {
    const parsed = parseStartEnd(ev.start);
    const isAllDay = ev.allDay !== false && !parsed.time;
    parts.push(
      isAllDay
        ? `UNTIL=${formatCompactYmd(rec.until)}`
        : `UNTIL=${formatCompactYmd(rec.until)}T235959Z`,
    );
  }
  return `RRULE:${parts.join(';')}`;
}

function formatValarmTrigger(offsetMinutes: number): string {
  if (offsetMinutes <= 0) return 'PT0S';
  if (offsetMinutes % 1440 === 0) return `-P${offsetMinutes / 1440}D`;
  if (offsetMinutes % 60 === 0) return `-PT${offsetMinutes / 60}H`;
  return `-PT${offsetMinutes}M`;
}

/** Generate RFC 5545 `.ics` file content with WIB timezone, recurrence rules, and VALARM reminders. */
export function generateIcsExport(
  events: CalendarEventItem[],
  tags: CalendarTagItem[],
  options: Pick<ExportFilterOptions, 'includeDescription' | 'title'>,
): string {
  const tagMap = new Map(tags.map((t) => [t.id.toLowerCase(), t.name]));
  const dtStamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  const calName = options.title || 'Project Lumos';

  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Project Lumos//Schedule Export v0.5//ID',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(calName)}`,
    'X-WR-TIMEZONE:Asia/Jakarta',
    'BEGIN:VTIMEZONE',
    'TZID:Asia/Jakarta',
    'BEGIN:STANDARD',
    'TZOFFSETFROM:+0700',
    'TZOFFSETTO:+0700',
    'TZNAME:WIB',
    'DTSTART:19700101T000000',
    'END:STANDARD',
    'END:VTIMEZONE',
  ];

  for (const ev of events) {
    const parsedStart = parseStartEnd(ev.start);
    const parsedEnd = ev.end ? parseStartEnd(ev.end) : null;
    const isAllDay = ev.allDay !== false && !parsedStart.time;

    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${ev.id.replace(/[\r\n]+/g, '')}@lumos.app`);
    lines.push(`DTSTAMP:${dtStamp}`);
    lines.push(`SUMMARY:${escapeIcsText(ev.title)}`);

    if (isAllDay) {
      const inclusiveEnd = parsedEnd?.date ?? parsedStart.date;
      // RFC 5545 VALUE=DATE DTEND is exclusive (next calendar day)
      const exclusiveEnd = addDaysYmd(inclusiveEnd, 1);
      lines.push(`DTSTART;VALUE=DATE:${formatCompactYmd(parsedStart.date)}`);
      lines.push(`DTEND;VALUE=DATE:${formatCompactYmd(exclusiveEnd)}`);
    } else {
      const startTime = parsedStart.time ?? '09:00';
      const endDate = parsedEnd?.date ?? parsedStart.date;
      const endTime = parsedEnd?.time ?? addOneHourTime(startTime);
      lines.push(`DTSTART;TZID=Asia/Jakarta:${formatCompactDateTime(parsedStart.date, startTime)}`);
      lines.push(`DTEND;TZID=Asia/Jakarta:${formatCompactDateTime(endDate, endTime)}`);
    }

    if (ev.location) {
      lines.push(`LOCATION:${escapeIcsText(ev.location)}`);
    }
    if (options.includeDescription && ev.description) {
      lines.push(`DESCRIPTION:${escapeIcsText(ev.description)}`);
    }
    if (ev.tags && ev.tags.length > 0) {
      const cats = ev.tags.map((tid) => tagMap.get(tid.toLowerCase()) ?? tid);
      lines.push(`CATEGORIES:${cats.map(escapeIcsText).join(',')}`);
    }

    const rrule = buildIcsRrule(ev);
    if (rrule) {
      lines.push(rrule);
      if (ev.recurrence?.exdates && ev.recurrence.exdates.length > 0) {
        const exValues = ev.recurrence.exdates.map((d) =>
          isAllDay
            ? formatCompactYmd(d)
            : formatCompactDateTime(d, parsedStart.time ?? '09:00'),
        );
        lines.push(
          isAllDay
            ? `EXDATE;VALUE=DATE:${exValues.join(',')}`
            : `EXDATE;TZID=Asia/Jakarta:${exValues.join(',')}`,
        );
      }
    }

    for (const offset of effectiveOffsets(ev)) {
      lines.push('BEGIN:VALARM');
      lines.push('ACTION:DISPLAY');
      lines.push(`TRIGGER:${formatValarmTrigger(offset)}`);
      lines.push(`DESCRIPTION:${escapeIcsText(ev.title)}`);
      lines.push('END:VALARM');
    }

    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return lines.map(foldIcsLine).join('\r\n') + '\r\n';
}

// ── Shared tabular row builder (CSV & XLSX) ─────────────────────────────

interface TabularScheduleRow {
  tanggal: string;
  hari: string;
  mulai: string;
  selesai: string;
  judul: string;
  tag: string;
  lokasi: string;
  pengulangan: string;
  pengingat: string;
  catatan: string;
}

function buildTabularRows(
  occurrences: CalendarOccurrence[],
  tags: CalendarTagItem[],
  includeDescription: boolean,
): TabularScheduleRow[] {
  const tagMap = new Map(tags.map((t) => [t.id.toLowerCase(), t.name]));
  return occurrences.map((occ) => {
    const ev = occ.event;
    const tagStr = (ev.tags ?? [])
      .map((tid) => `#${tagMap.get(tid.toLowerCase()) ?? tid}`)
      .join(' ');
    return {
      tanggal:
        occ.endDate !== occ.occurrenceDate
          ? `${formatDmy(occ.occurrenceDate)} - ${formatDmy(occ.endDate)}`
          : formatDmy(occ.occurrenceDate),
      hari: WEEKDAYS_ID_FULL[weekdayIndex(occ.occurrenceDate)] ?? '',
      mulai: occ.allDay ? 'Seharian' : (occ.startTime ?? ''),
      selesai: occ.allDay ? '-' : (occ.endTime ?? ''),
      judul: ev.title,
      tag: tagStr || '-',
      lokasi: ev.location ?? '',
      pengulangan: formatRecurrenceShort(ev.recurrence),
      pengingat: formatReminderShort(effectiveOffsets(ev)),
      catatan: includeDescription ? (ev.description ?? '') : '',
    };
  });
}

// ── 2. CSV (UTF-8 BOM — Google Sheets, Notion DB, Airtable, Excel) ──────

function escapeCsvCell(value: string): string {
  // Defense-in-depth: neutralize leading spreadsheet formula triggers (`=`, `+`, `@`, `\t`, `\r`,
  // or `-` followed by additional text) while leaving the standalone `-` empty placeholder intact.
  const first = value[0];
  const needsFormulaGuard =
    first === '=' ||
    first === '+' ||
    first === '@' ||
    first === '\t' ||
    first === '\r' ||
    (first === '-' && value.length > 1);
  const safe = needsFormulaGuard ? `'${value}` : value;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function generateCsvExport(
  occurrences: CalendarOccurrence[],
  tags: CalendarTagItem[],
  options: Pick<ExportFilterOptions, 'includeDescription'>,
): string {
  const rows = buildTabularRows(occurrences, tags, options.includeDescription);
  const headers = [
    'Tanggal',
    'Hari',
    'Mulai',
    'Selesai',
    'Judul',
    'Tag',
    'Lokasi',
    'Pengulangan',
    'Pengingat',
    ...(options.includeDescription ? ['Catatan'] : []),
  ];

  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const row of rows) {
    const cells = [
      row.tanggal,
      row.hari,
      row.mulai,
      row.selesai,
      row.judul,
      row.tag,
      row.lokasi,
      row.pengulangan,
      row.pengingat,
      ...(options.includeDescription ? [row.catatan] : []),
    ];
    lines.push(cells.map(escapeCsvCell).join(','));
  }

  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}

// ── 3. Markdown (.md — Obsidian, Notion, GitHub, Logseq) ────────────────

function escapeMdPipe(text: string): string {
  return text.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

export function generateMarkdownExport(
  occurrences: CalendarOccurrence[],
  tags: CalendarTagItem[],
  options: Pick<ExportFilterOptions, 'includeDescription' | 'markdownStyle' | 'title'>,
): string {
  const tagMap = new Map(tags.map((t) => [t.id.toLowerCase(), t.name]));
  const heading = `# ${options.title || 'Jadwal Lumos'}`;
  if (occurrences.length === 0) {
    return `${heading}\n\n_Tidak ada jadwal pada filter ini._\n`;
  }

  const style = options.markdownStyle ?? 'checklist';
  if (style === 'table') {
    const rows = buildTabularRows(occurrences, tags, options.includeDescription);
    const cols = [
      'Tanggal',
      'Hari',
      'Waktu',
      'Judul',
      'Tag',
      'Lokasi',
      ...(options.includeDescription ? ['Catatan'] : []),
    ];
    const lines: string[] = [
      heading,
      '',
      `| ${cols.join(' | ')} |`,
      `| ${cols.map(() => '---').join(' | ')} |`,
    ];
    for (const r of rows) {
      const timeStr = r.mulai === 'Seharian' ? 'Seharian' : r.selesai ? `${r.mulai}–${r.selesai}` : r.mulai;
      const vals = [
        r.tanggal,
        r.hari,
        timeStr,
        escapeMdPipe(r.judul),
        escapeMdPipe(r.tag),
        escapeMdPipe(r.lokasi || '-'),
        ...(options.includeDescription ? [escapeMdPipe(r.catatan || '-')] : []),
      ];
      lines.push(`| ${vals.join(' | ')} |`);
    }
    return lines.join('\n') + '\n';
  }

  // Grouped-by-date checklist (Obsidian Daily/Weekly Note friendly)
  const grouped = new Map<string, CalendarOccurrence[]>();
  for (const occ of occurrences) {
    const bucket = grouped.get(occ.occurrenceDate) ?? [];
    bucket.push(occ);
    grouped.set(occ.occurrenceDate, bucket);
  }

  const lines: string[] = [heading, ''];
  for (const [dateStr, items] of grouped) {
    const dayName = WEEKDAYS_ID_FULL[weekdayIndex(dateStr)] ?? '';
    lines.push(`## ${dayName}, ${formatDmy(dateStr)}`);
    for (const occ of items) {
      const ev = occ.event;
      const timeLabel = occ.allDay
        ? 'Seharian'
        : occ.endTime
          ? `${occ.startTime}–${occ.endTime}`
          : (occ.startTime ?? '');
      const tagStr = (ev.tags ?? [])
        .map((tid) => `#${tagMap.get(tid.toLowerCase()) ?? tid}`)
        .join(' ');
      const locStr = ev.location ? ` · 📍 ${ev.location}` : '';
      const suffix = [tagStr, locStr].filter(Boolean).join(' ');
      lines.push(`- [ ] \`${timeLabel}\` **${ev.title}**${suffix ? ` ${suffix}` : ''}`);
      if (options.includeDescription && ev.description) {
        lines.push(`  > ${ev.description.replace(/\r?\n/g, ' ')}`);
      }
    }
    lines.push('');
  }
  return lines.join('\n').trimEnd() + '\n';
}

// ── 4. Plain Text (WhatsApp / Telegram / Discord ready) ─────────────────

export function generatePlainTextExport(
  occurrences: CalendarOccurrence[],
  tags: CalendarTagItem[],
  options: Pick<ExportFilterOptions, 'includeDescription' | 'title'>,
): string {
  const tagMap = new Map(tags.map((t) => [t.id.toLowerCase(), t.name]));
  const header = options.title || 'Jadwal Lumos';
  if (occurrences.length === 0) {
    return `${header}\n(Tidak ada jadwal pada filter ini.)`;
  }

  const grouped = new Map<string, CalendarOccurrence[]>();
  for (const occ of occurrences) {
    const bucket = grouped.get(occ.occurrenceDate) ?? [];
    bucket.push(occ);
    grouped.set(occ.occurrenceDate, bucket);
  }

  const lines: string[] = [`📅 ${header}`, ''];
  for (const [dateStr, items] of grouped) {
    const dayName = WEEKDAYS_ID_FULL[weekdayIndex(dateStr)] ?? '';
    lines.push(`${dayName}, ${formatDmy(dateStr)}`);
    for (const occ of items) {
      const ev = occ.event;
      const timeLabel = occ.allDay
        ? 'Seharian'
        : occ.endTime
          ? `${occ.startTime}–${occ.endTime}`
          : (occ.startTime ?? '');
      const tagStr = (ev.tags ?? [])
        .map((tid) => `#${tagMap.get(tid.toLowerCase()) ?? tid}`)
        .join(' ');
      const extras = [ev.location ? `(${ev.location})` : '', tagStr].filter(Boolean).join(' ');
      lines.push(`• ${timeLabel} — ${ev.title}${extras ? ` ${extras}` : ''}`);
      if (options.includeDescription && ev.description) {
        lines.push(`  Catatan: ${ev.description.replace(/\r?\n/g, ' ')}`);
      }
    }
    lines.push('');
  }
  return lines.join('\n').trimEnd() + '\n';
}

// ── 5. Structured JSON Backup / Automation ──────────────────────────────

export function generateJsonExport(
  events: CalendarEventItem[],
  tags: CalendarTagItem[],
  options: Pick<ExportFilterOptions, 'includeDescription' | 'title' | 'rangeStart' | 'rangeEnd'>,
): string {
  const usedTagIds = new Set<string>();
  const sanitizedEvents = events.map((ev) => {
    for (const t of ev.tags ?? []) usedTagIds.add(t);
    const copy: Record<string, unknown> = {
      id: ev.id,
      title: ev.title,
      start: ev.start,
      allDay: ev.allDay !== false,
    };
    if (ev.end) copy.end = ev.end;
    if (ev.location) copy.location = ev.location;
    if (ev.tags && ev.tags.length > 0) copy.tags = ev.tags;
    if (ev.recurrence && ev.recurrence.freq !== 'none') copy.recurrence = ev.recurrence;
    const offsets = effectiveOffsets(ev);
    if (offsets.length > 0) {
      copy.reminderOffsets = offsets;
      if (ev.reminderTime) copy.reminderTime = ev.reminderTime;
    }
    if (options.includeDescription && ev.description) {
      copy.description = ev.description;
    }
    return copy;
  });

  const usedTags = tags
    .filter((t) => usedTagIds.has(t.id))
    .map((t) => ({ id: t.id, name: t.name, color: t.color, isPrivate: isTagPrivate(t) }));

  return (
    JSON.stringify(
      {
        app: 'Project Lumos',
        version: '0.5',
        title: options.title || 'Jadwal Lumos',
        exportedAt: new Date().toISOString(),
        range:
          options.rangeStart && options.rangeEnd
            ? { start: options.rangeStart, end: options.rangeEnd }
            : null,
        totalEvents: sanitizedEvents.length,
        tags: usedTags,
        events: sanitizedEvents,
      },
      null,
      2,
    ) + '\n'
  );
}

// ── 6. Native Excel (.xlsx) — Zero-Dependency OOXML + STORE ZIP ─────────

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC32_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function buildStoreZip(entries: Array<{ name: string; data: Uint8Array }>): Uint8Array {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const data = entry.data;
    const checksum = crc32(data);

    // Local File Header (30 bytes + name)
    const local = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true); // version needed 2.0
    lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lv.setUint16(8, 0, true); // STORE (no compression)
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0x5621, true);
    lv.setUint32(14, checksum, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    local.set(nameBytes, 30);

    // Central Directory Header (46 bytes + name)
    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0x5621, true);
    cv.setUint32(16, checksum, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    central.set(nameBytes, 46);

    localParts.push(local, data);
    centralParts.push(central);
    offset += local.length + data.length;
  }

  const centralSize = centralParts.reduce((sum, p) => sum + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalLen = offset + centralSize + eocd.length;
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const part of [...localParts, ...centralParts, eocd]) {
    out.set(part, pos);
    pos += part.length;
  }
  return out;
}

function escapeXml(raw: string): string {
  return raw
    // eslint-disable-next-line no-control-regex
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function excelColName(index: number): string {
  let n = index + 1;
  let col = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    col = String.fromCharCode(65 + rem) + col;
    n = Math.floor((n - 1) / 26);
  }
  return col;
}

/**
 * Generate a native Microsoft Excel `.xlsx` workbook as `Uint8Array` (zero external dependencies).
 * Includes bold styled header row and auto-sized columns so it opens cleanly in Excel & Sheets.
 */
export function generateXlsxBytes(
  occurrences: CalendarOccurrence[],
  tags: CalendarTagItem[],
  options: Pick<ExportFilterOptions, 'includeDescription'>,
): Uint8Array {
  const rows = buildTabularRows(occurrences, tags, options.includeDescription);
  const headers = [
    'Tanggal',
    'Hari',
    'Mulai',
    'Selesai',
    'Judul',
    'Tag',
    'Lokasi',
    'Pengulangan',
    'Pengingat',
    ...(options.includeDescription ? ['Catatan'] : []),
  ];

  const matrix: string[][] = [
    headers,
    ...rows.map((r) => [
      r.tanggal,
      r.hari,
      r.mulai,
      r.selesai,
      r.judul,
      r.tag,
      r.lokasi,
      r.pengulangan,
      r.pengingat,
      ...(options.includeDescription ? [r.catatan] : []),
    ]),
  ];

  // Auto-calculate clean column widths
  const colWidths = headers.map((h, colIdx) => {
    let maxLen = h.length;
    for (const row of matrix) {
      const len = (row[colIdx] ?? '').length;
      if (len > maxLen) maxLen = len;
    }
    return Math.min(48, Math.max(11, maxLen + 4));
  });

  const colsXml = colWidths
    .map(
      (w, idx) =>
        `<col min="${idx + 1}" max="${idx + 1}" width="${w}" customWidth="1"/>`,
    )
    .join('');

  const rowsXml = matrix
    .map((cells, rowIdx) => {
      const rNum = rowIdx + 1;
      const styleAttr = rowIdx === 0 ? ' s="1"' : '';
      const cellsXml = cells
        .map((val, colIdx) => {
          const ref = `${excelColName(colIdx)}${rNum}`;
          return `<c r="${ref}" t="inlineStr"${styleAttr}><is><t xml:space="preserve">${escapeXml(val)}</t></is></c>`;
        })
        .join('');
      return `<row r="${rNum}">${cellsXml}</row>`;
    })
    .join('');

  const sheetXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<cols>${colsXml}</cols>` +
    `<sheetData>${rowsXml}</sheetData>` +
    `</worksheet>`;

  const stylesXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<fonts count="2">` +
    `<font><sz val="11"/><name val="Calibri"/></font>` +
    `<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>` +
    `</fonts>` +
    `<fills count="3">` +
    `<fill><patternFill patternType="none"/></fill>` +
    `<fill><patternFill patternType="gray125"/></fill>` +
    `<fill><patternFill patternType="solid"><fgColor rgb="FF18181B"/><bgColor indexed="64"/></patternFill></fill>` +
    `</fills>` +
    `<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>` +
    `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
    `<cellXfs count="2">` +
    `<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>` +
    `<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>` +
    `</cellXfs>` +
    `</styleSheet>`;

  const workbookXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    `<sheets><sheet name="Jadwal Lumos" sheetId="1" r:id="rId1"/></sheets>` +
    `</workbook>`;

  const workbookRelsXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>` +
    `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
    `</Relationships>`;

  const rootRelsXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>` +
    `</Relationships>`;

  const contentTypesXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
    `<Default Extension="xml" ContentType="application/xml"/>` +
    `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
    `<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>` +
    `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
    `</Types>`;

  const enc = new TextEncoder();
  return buildStoreZip([
    { name: '[Content_Types].xml', data: enc.encode(contentTypesXml) },
    { name: '_rels/.rels', data: enc.encode(rootRelsXml) },
    { name: 'xl/workbook.xml', data: enc.encode(workbookXml) },
    { name: 'xl/_rels/workbook.xml.rels', data: enc.encode(workbookRelsXml) },
    { name: 'xl/styles.xml', data: enc.encode(stylesXml) },
    { name: 'xl/worksheets/sheet1.xml', data: enc.encode(sheetXml) },
  ]);
}
