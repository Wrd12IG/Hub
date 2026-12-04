'use client';

import React, { useState } from 'react';
import { sitesOf } from '@/lib/client-sites';
import { cn, getInitials } from '@/lib/utils';

/*
 * Il «marchio» di un cliente nelle liste della nuova interfaccia: il suo logo se caricato, altrimenti l'icona del suo
 * sito (quella che il browser mostra nella scheda), altrimenti le iniziali su grafite. Così le liste si leggono a
 * colpo d'occhio senza che qualcuno debba caricare cinquanta loghi a mano.
 */

type ClientLike = { name?: string; logoUrl?: string | null; websiteUrl?: string | null; sites?: unknown } | null | undefined;

/** L'indirizzo dell'icona del sito (via Google, che la tiene in cache e la ridimensiona), o null senza sito. */
export function faviconUrl(client: ClientLike, size = 128): string | null {
    const first = sitesOf(client as Parameters<typeof sitesOf>[0])[0]?.url;
    if (!first) return null;
    try {
        const host = new URL(first.startsWith('http') ? first : `https://${first}`).hostname;
        return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=${size}`;
    } catch { return null; }
}

export function ClientMark({ client, name, size = 36, className }: { client?: ClientLike; name?: string; size?: number; className?: string }) {
    const label = client?.name ?? name ?? '?';
    const candidates = [client?.logoUrl || null, faviconUrl(client)].filter((u): u is string => !!u);
    const [failed, setFailed] = useState(0);
    const src = candidates[failed] ?? null;
    const radius = size >= 32 ? 8 : 6;
    if (!src) {
        return (
            <span
                className={cn('flex shrink-0 items-center justify-center bg-[#2B2D33] font-bold text-white', className)}
                style={{ width: size, height: size, borderRadius: radius, fontSize: Math.max(9, Math.round(size * 0.3)) }}
                aria-hidden="true"
            >
                {getInitials(label)}
            </span>
        );
    }
    return (
        <span data-logo-tile className={cn('flex shrink-0 items-center justify-center overflow-hidden border border-[#ECE9E1] bg-white', className)} style={{ width: size, height: size, borderRadius: radius }}>
            {/* eslint-disable-next-line @next/next/no-img-element -- icone esterne di dimensioni minime, senza ottimizzazione */}
            <img src={src} alt="" width={size - 8} height={size - 8} loading="lazy" onError={() => setFailed((n) => n + 1)} style={{ objectFit: 'contain' }} />
        </span>
    );
}
