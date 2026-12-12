import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api.ts';

export function useJobStream(enabled = true) {
  const queryClient = useQueryClient();
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    if (!enabled || typeof EventSource === 'undefined') {
      return;
    }

    const es = new EventSource(api.getJobsStreamUrl(), { withCredentials: true });

    es.onopen = () => setConnected(true);
    es.onerror = () => setConnected(false);

    es.addEventListener('jobs', () => {
      setConnected(true);
      void queryClient.invalidateQueries({ queryKey: ['jobs'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard-stats'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard-recent-jobs'] });
      void queryClient.invalidateQueries({ queryKey: ['calendar-jobs'] });
    });

    return () => {
      es.close();
      setConnected(false);
    };
  }, [enabled, queryClient]);

  return { connected };
}
