/**
 * lib/client-brief.ts
 *
 * Il brief di richiesta lavorazione inviato dal cliente: validazione dell'input e documento da salvare. Pura.
 * Obbligatori solo titolo e obiettivo; il resto ricalca il brief interno (servizi, dettagli creativi, messaggi, piattaforme,
 * approvazioni, consegna) così il team riceve una richiesta completa. Il numero di revisioni resta interno: è una
 * condizione del contratto, lo decide il team quando prende in carico il brief.
 */
import type { Brief } from './data';

export const TITLE_MAX = 120;
export const TEXT_MAX = 4000;
export const SHORT_MAX = 500;
export const SERVICES_MAX = 40;

/** I campi testuali facoltativi che il cliente può compilare, con la loro lunghezza massima. */
export const CLIENT_BRIEF_TEXT_FIELDS = {
    references: TEXT_MAX,
    contactPerson: 120,
    formatDimensions: SHORT_MAX * 2,
    toneOfVoice: SHORT_MAX,
    stylePreferences: TEXT_MAX,
    keyMessages: TEXT_MAX,
    slogans: SHORT_MAX * 2,
    publishingPlatforms: SHORT_MAX * 2,
    approvalStakeholders: SHORT_MAX,
    deliveryMethods: SHORT_MAX,
} as const;
export type ClientBriefTextField = keyof typeof CLIENT_BRIEF_TEXT_FIELDS;

export interface ClientBriefInput extends Partial<Record<ClientBriefTextField, string>> {
    title: string;
    request: string;
    deadline?: string;
    budget?: number;
    serviceIds?: string[];
}

export function parseClientBrief(body: any): { ok: true; value: ClientBriefInput } | { ok: false; error: string } {
    const title = typeof body?.title === 'string' ? body.title.trim().slice(0, TITLE_MAX) : '';
    const request = typeof body?.request === 'string' ? body.request.trim().slice(0, TEXT_MAX) : '';
    if (!title) return { ok: false, error: 'Dai un titolo alla richiesta' };
    if (!request) return { ok: false, error: 'Descrivi l\'obiettivo della richiesta' };
    const rawDeadline = typeof body?.deadline === 'string' ? body.deadline.trim() : '';
    const deadline = /^\d{4}-\d{2}-\d{2}$/.test(rawDeadline) ? rawDeadline : undefined;
    const value: ClientBriefInput = { title, request, deadline };
    for (const [k, max] of Object.entries(CLIENT_BRIEF_TEXT_FIELDS) as [ClientBriefTextField, number][]) {
        const v = typeof body?.[k] === 'string' ? body[k].trim().slice(0, max) : '';
        value[k] = v || undefined;
    }
    const budget = typeof body?.budget === 'number' ? body.budget : typeof body?.budget === 'string' && body.budget.trim() ? Number(body.budget.replace(',', '.')) : NaN;
    if (Number.isFinite(budget) && budget > 0) value.budget = Math.round(budget * 100) / 100;
    if (Array.isArray(body?.serviceIds)) {
        const ids = body.serviceIds.filter((s: unknown) => typeof s === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(s));
        if (ids.length) value.serviceIds = Array.from(new Set<string>(ids)).slice(0, SERVICES_MAX);
    }
    return { ok: true, value };
}

export function buildClientBrief(input: ClientBriefInput, ctx: { clientId: string; clientName: string; userId: string; userName: string; now: Date }): Omit<Brief, 'id'> {
    const extra: Partial<Brief> = {};
    for (const k of Object.keys(CLIENT_BRIEF_TEXT_FIELDS) as ClientBriefTextField[]) {
        if (k !== 'contactPerson' && input[k]) (extra as any)[k] = input[k];
    }
    return {
        clientId: ctx.clientId,
        projectName: ctx.clientName,
        title: input.title,
        contactPerson: input.contactPerson || ctx.userName,
        mainObjective: input.request,
        description: input.request,
        ...(input.deadline ? { deadline: input.deadline } : {}),
        ...(input.budget ? { budget: input.budget } : {}),
        ...extra,
        selectedServiceIds: input.serviceIds ?? [],
        status: 'Inviato',
        createdAt: ctx.now.toISOString(),
        createdBy: ctx.userId,
    };
}

/** Quello che il cliente vede di un suo brief. */
export function toClientBriefItem(b: Brief) {
    return { id: b.id, title: b.title, status: b.status, deadline: b.deadline || null, createdAt: b.createdAt || null, request: b.mainObjective || '' };
}
