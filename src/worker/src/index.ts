import {
  DEFAULT_WIB_OFFSET_MINUTES,
  addDays,
  computeAllReminderTriggers,
  expandAllEvents,
  formatLocalDate,
  formatLocalTime,
  formatReminderSummary,
} from '../../shared/recurrence.js';
import type { CalendarOccurrence } from '../../shared/types.js';

import { sendFcmPushToAll } from './fcmRest.js';
import {
  claimReminderLog,
  deleteFirestoreDoc,
  fetchReminderIndexEvents,
} from './firestoreRest.js';
import { getGoogleAccessToken, parseServiceAccountJson } from './googleAuth.js';

export interface WorkerEnv {
  FIREBASE_SERVICE_ACCOUNT_JSON: string;
  MORNING_BRIEFING_ENABLED?: string;
  MORNING_BRIEFING_HOUR_WIB?: string;
  WORKER_HEALTH_SECRET?: string;
}

const WIB_TIMEZONE = 'Asia/Jakarta';
const MAX_LATENESS_MS = 90 * 60_000;

function makeDedupDocId(occ: CalendarOccurrence, offsetMinutes: number): string {
  return `${occ.eventId}_${occ.occurrenceDate}_${offsetMinutes}`.replace(/[^a-zA-Z0-9_-]/g, '_');
}

function buildBody(occ: CalendarOccurrence, offsetMinutes: number): string {
  const parts: string[] = [];
  if (occ.allDay) {
    parts.push(`Tgl ${occ.occurrenceDate} (Seharian)`);
  } else if (occ.startTime && occ.endTime) {
    parts.push(`${occ.startTime}–${occ.endTime} WIB`);
  } else if (occ.startTime) {
    parts.push(`Jam ${occ.startTime} WIB`);
  }
  const label = formatReminderSummary(offsetMinutes, occ.allDay, occ.event.reminderTime);
  if (label && label !== 'Mati') parts.push(label);
  if (occ.event.location) parts.push(occ.event.location);
  if (occ.event.tags && occ.event.tags.length > 0) {
    parts.push(occ.event.tags.map((t) => `#${t}`).join(' '));
  }
  return parts.join(' · ');
}

export interface TickSummary {
  checkedEvents: number;
  dueCount: number;
  sentCount: number;
  skippedAlreadySent: number;
  morningBriefingSent: boolean;
  indexMissing: boolean;
}

async function runReminderTick(env: WorkerEnv, nowMs = Date.now()): Promise<TickSummary> {
  const creds = parseServiceAccountJson(env.FIREBASE_SERVICE_ACCOUNT_JSON);
  const accessToken = await getGoogleAccessToken(creds);
  const events = await fetchReminderIndexEvents(creds.project_id, accessToken);

  if (events === null) {
    return {
      checkedEvents: 0,
      dueCount: 0,
      sentCount: 0,
      skippedAlreadySent: 0,
      morningBriefingSent: false,
      indexMissing: true,
    };
  }

  const summary: TickSummary = {
    checkedEvents: events.length,
    dueCount: 0,
    sentCount: 0,
    skippedAlreadySent: 0,
    morningBriefingSent: false,
    indexMissing: false,
  };

  const todayWib = formatLocalDate(new Date(nowMs), WIB_TIMEZONE);
  const occurrences = expandAllEvents(events, addDays(todayWib, -1), addDays(todayWib, 2));

  // 1. Dispatch due event reminders
  for (const occ of occurrences) {
    const triggers = computeAllReminderTriggers(occ, DEFAULT_WIB_OFFSET_MINUTES);
    for (const { offsetMinutes, triggerMs } of triggers) {
      if (triggerMs > nowMs) continue;
      if (nowMs - triggerMs > MAX_LATENESS_MS) continue;

      summary.dueCount += 1;
      const dedupId = makeDedupDocId(occ, offsetMinutes);
      const claimed = await claimReminderLog(creds.project_id, accessToken, dedupId, {
        eventId: occ.eventId,
        occurrenceDate: occ.occurrenceDate,
        reminderMinutes: offsetMinutes,
        title: occ.event.title,
        sentAt: nowMs,
        sentBy: 'cloudflare-worker',
      });

      if (!claimed) {
        summary.skippedAlreadySent += 1;
        continue;
      }

      const url = `/?tab=calendar&event=${encodeURIComponent(occ.eventId)}&date=${encodeURIComponent(occ.occurrenceDate)}`;
      try {
        const pushRes = await sendFcmPushToAll(creds.project_id, accessToken, {
          title: `🔔 ${occ.event.title}`,
          body: buildBody(occ, offsetMinutes),
          url,
          tag: `lumos-cal-${occ.eventId}-${occ.occurrenceDate}-${offsetMinutes}`,
          priority: 'high',
        });
        if (pushRes.total > 0 && pushRes.sent === 0) {
          await deleteFirestoreDoc(creds.project_id, accessToken, 'reminderLogs', dedupId).catch(
            () => {},
          );
        } else {
          summary.sentCount += 1;
        }
      } catch {
        await deleteFirestoreDoc(creds.project_id, accessToken, 'reminderLogs', dedupId).catch(
          () => {},
        );
      }
    }
  }

  // 2. Optional Morning Briefing (default 07:00–07:05 WIB, once daily)
  if (env.MORNING_BRIEFING_ENABLED !== 'false') {
    const targetHour = (env.MORNING_BRIEFING_HOUR_WIB || '07').padStart(2, '0');
    const localTime = formatLocalTime(new Date(nowMs), WIB_TIMEZONE);
    const [curHour, curMinStr] = localTime.split(':');
    const curMin = Number(curMinStr ?? '99');

    if (curHour === targetHour && curMin >= 0 && curMin <= 5) {
      const todayOccs = occurrences.filter(
        (o) => o.occurrenceDate <= todayWib && o.endDate >= todayWib,
      );
      if (todayOccs.length > 0) {
        const briefingId = `morning_briefing_${todayWib}`;
        const claimed = await claimReminderLog(creds.project_id, accessToken, briefingId, {
          type: 'morning-briefing',
          occurrenceDate: todayWib,
          sentAt: nowMs,
          sentBy: 'cloudflare-worker',
        });

        if (claimed) {
          const preview = todayOccs
            .slice(0, 3)
            .map((o) => `${o.allDay ? 'Seharian' : o.startTime} ${o.event.title}`)
            .join(' · ');
          const extra = todayOccs.length > 3 ? ` (+${todayOccs.length - 3} lagi)` : '';
          await sendFcmPushToAll(creds.project_id, accessToken, {
            title: `☀️ Jadwal Hari Ini (${todayOccs.length})`,
            body: `${preview}${extra}`,
            url: '/?tab=today',
            tag: briefingId,
            priority: 'normal',
          });
          summary.morningBriefingSent = true;
        }
      }
    }
  }

  return summary;
}

export default {
  async scheduled(
    _controller: { scheduledTime: number; cron: string },
    env: WorkerEnv,
    ctx: { waitUntil(promise: Promise<unknown>): void },
  ): Promise<void> {
    ctx.waitUntil(
      runReminderTick(env).then((res) => {
        if (res.sentCount > 0 || res.morningBriefingSent || res.indexMissing) {
          console.log('[lumos-worker]', JSON.stringify(res));
        }
      }),
    );
  },

  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/health') {
      return Response.json({ ok: true, service: 'lumos-reminders-worker' });
    }
    if (url.pathname === '/run' && request.method === 'POST') {
      if (!env.WORKER_HEALTH_SECRET) {
        return Response.json({ error: 'Manual trigger disabled' }, { status: 403 });
      }
      const auth = request.headers.get('Authorization');
      if (auth !== `Bearer ${env.WORKER_HEALTH_SECRET}`) {
        return Response.json({ error: 'Unauthorized' }, { status: 401 });
      }
      const summary = await runReminderTick(env);
      return Response.json({ ok: true, summary });
    }
    return new Response('Lumos 24/7 Reminder Worker is running.', { status: 200 });
  },
};
