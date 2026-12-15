'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useLayoutData } from '@/app/(app)/layout-context';
import { puoVedereInboxWhatsapp } from '@/lib/whatsapp/view';

const WhatsappInbox = dynamic(() => import('@/components/whatsapp-inbox'), { ssr: false });

/** /whatsapp — l'Inbox WhatsApp. La vede tutta la squadra, non i clienti (lib/whatsapp/view.ts, INBOX_PER_TUTTA_LA_SQUADRA). */
export default function WhatsappPage() {
    const { realUser, isLoadingLayout } = useLayoutData();
    if (isLoadingLayout) return null;
    if (!puoVedereInboxWhatsapp(realUser?.role)) {
        return <div className="p-8 text-sm text-[#5A5850]">L&apos;Inbox WhatsApp è per la squadra dell&apos;agenzia. <Link href="/oggi" className="font-semibold text-[#8A6A00] hover:underline">Torna a Oggi</Link></div>;
    }
    return <WhatsappInbox />;
}
