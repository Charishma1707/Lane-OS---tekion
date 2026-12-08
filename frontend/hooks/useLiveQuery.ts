'use client';

import { useQuery, type QueryKey } from '@tanstack/react-query';

const LIVE_INTERVAL_MS = 6000; // the remote database answers in about a second, so faster polling only adds load

/**
 * A query that re-fetches every few seconds, so dealer and customer screens update as the agents work.
 * Polling keeps the prototype simple; Supabase Realtime is the upgrade path.
 */
export function useLiveQuery<T>(key: QueryKey, fetcher: () => Promise<T>, live = true) {
  return useQuery({ queryKey: key, queryFn: fetcher, refetchInterval: live ? LIVE_INTERVAL_MS : false });
}
