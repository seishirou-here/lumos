import { useEffect, useState } from 'react';

import { formatLocalDate } from '@shared/recurrence';

export interface CurrentDateState {
  /** Live `YYYY-MM-DD` date string in Asia/Jakarta (WIB). */
  todayWib: string;
  /** Live epoch ms refreshed every minute and when the tab becomes visible. */
  nowMs: number;
}

function readCurrentDate(): CurrentDateState {
  const now = new Date();
  return {
    todayWib: formatLocalDate(now, 'Asia/Jakarta'),
    nowMs: now.getTime(),
  };
}

/**
 * Keeps `todayWib` and relative timestamps fresh across minute ticks,
 * tab resumes (`visibilitychange`), and midnight boundaries.
 */
export function useCurrentDate(): CurrentDateState {
  const [state, setState] = useState<CurrentDateState>(readCurrentDate);

  useEffect(() => {
    const refresh = () => {
      setState((prev) => {
        const next = readCurrentDate();
        // Keep minute tick updated while preserving referential stability when unchanged within same tick
        if (next.todayWib === prev.todayWib && next.nowMs - prev.nowMs < 30_000) {
          return prev;
        }
        return next;
      });
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        setState(readCurrentDate());
      }
    };

    const intervalId = window.setInterval(refresh, 60_000);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', onVisibility);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', onVisibility);
    };
  }, []);

  return state;
}
