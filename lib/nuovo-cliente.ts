/**
 * lib/nuovo-cliente.ts
 *
 * I campi di un cliente creato dalla finestra «Nuovo cliente» (components/nuovo-cliente-dialog.tsx). Puro.
 */
import { MAIN_SITE_ID, normalizeUrl } from '@/lib/client-sites';
import type { Client } from '@/lib/data';

export const PROFILES = ['auto', 'b2b', 'locale', 'ecommerce', 'social'] as const;
export type Profile = (typeof PROFILES)[number];

/** I campi da salvare, puri: il sito diventa il primo sito (e il vecchio websiteUrl), referente e backup diventano responsabili. */
export function buildNewClient(input: { name: string; site: string; email: string; profile: Profile | null; referenteId: string; backupId: string }): Omit<Client, 'id'> & Record<string, unknown> {
    const url = normalizeUrl(input.site);
    const managedBy = [input.referenteId, input.backupId].filter((id, i, all) => !!id && all.indexOf(id) === i);
    return {
        name: input.name.trim(),
        ...(input.email.trim() ? { email: input.email.trim() } : {}),
        ...(url ? { websiteUrl: url, sites: [{ id: MAIN_SITE_ID, url }] } : {}),
        ...(input.profile ? { kpiProfile: input.profile } : {}),
        ...(input.referenteId ? { socialManagerId: input.referenteId } : {}),
        ...(input.backupId && input.backupId !== input.referenteId ? { backupManagerId: input.backupId } : {}),
        managedBy,
    };
}

