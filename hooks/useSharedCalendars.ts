'use client';

import { useCallback, useEffect, useState } from 'react';
import type { SharedCalendar } from '@/lib/data';
import { getSharedCalendars } from '@/lib/actions';

/** I calendari condivisi, letti una volta per pagina; `reload` dopo una modifica. */
export function useSharedCalendars() {
    const [calendars, setCalendars] = useState<SharedCalendar[]>([]);
    const [loading, setLoading] = useState(true);
    const reload = useCallback(async () => {
        try { setCalendars(await getSharedCalendars()); } catch { /* senza calendari condivisi la pagina vive lo stesso */ } finally { setLoading(false); }
    }, []);
    useEffect(() => { reload(); }, [reload]);
    return { calendars, loading, reload };
}
