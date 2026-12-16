'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { collection, deleteField, doc, limit, limitToLast, onSnapshot, orderBy, query, setDoc, updateDoc } from 'firebase/firestore';
import { getDownloadURL, getStorage, ref, uploadBytes } from 'firebase/storage';
import { toast } from 'sonner';
import type { EmojiClickData, EmojiStyle } from 'emoji-picker-react';
import { Check, CheckCheck, CircleCheck, CornerUpLeft, ExternalLink, EyeOff, FileText, Forward, Loader2, Paperclip, Pencil, Search, Send, Smile, SmilePlus, TriangleAlert, X } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { ClientMark } from '@/components/client-mark';
import { db } from '@/lib/firebase';
import { useLayoutData } from '@/app/(app)/layout-context';
import { useAuthFetch } from '@/hooks/useAuthFetch';
import { SearchSelect } from '@/components/search-select';
import { paperBtn } from '@/components/paper';
import { cn } from '@/lib/utils';
import { WA_MAX_MB, canReplyFreely, dayLabel, displayText, formatPhone, isUnreadFor, needsReply, splitLinks, systemNote, deliveryError, CONTACT_KINDS, KIND_PREFIX, isUnassigned, kindLabel, waKindForMime, waitingFor } from '@/lib/whatsapp/view';

const EmojiPicker = dynamic(() => import('emoji-picker-react').then((m) => m.default), { ssr: false });

interface Conv {
    id: string;
    contactName?: string;
    contactPhone: string;
    phoneNumberId: string;
    clientId?: string | null;
    assigneeId?: string | null;
    status?: string;
    lastMessageAt?: string;
    lastMessagePreview?: string;
    lastDirection?: string;
    lastInboundAt?: string;
    lastLiveInboundAt?: string;
    unreadCount?: number;
    customName?: string;
    contactKind?: string | null;
    readBy?: Record<string, string>;
    handledAt?: string;
    handledBy?: string;
}
interface Att { kind: string; url?: string; sourceUrl?: string; mimeType?: string; fileName?: string; transcript?: string }
interface Msg {
    /** Id del documento (l'id WhatsApp senza «/»). */
    id: string;
    /** Id WhatsApp originale: serve per rispondere e reagire. */
    waId?: string;
    direction: 'in' | 'out'; status?: string; type?: string; text?: string; timestamp: string; attachments?: Att[]; sentByName?: string; error?: string;
    reactions?: { in?: string; out?: string };
    replyTo?: string; forwarded?: 'yes' | 'many'; editedAt?: string; deletedAt?: string;
}

const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '🙏', '✅'];
const docIdOf = (waId: string) => waId.replace(/\//g, '_');
/** Testo breve di un messaggio, per la citazione. */
function snippetOf(m: Msg): string {
    const a = m.attachments?.[0];
    const t = displayText(m.text, !!a);
    if (t) return t;
    if (!a) return 'Messaggio';
    return { image: '📷 Foto', video: '🎬 Video', audio: '🎤 Vocale', document: `📄 ${a.fileName || 'Documento'}`, sticker: 'Sticker' }[a.kind] || 'Allegato';
}

type Filtro = 'tutte' | 'da-rispondere' | 'da-assegnare' | 'mie' | 'non-lette';
const NONE = '__none__';

const time = (iso?: string) => iso ? new Date(iso).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }) : '';
function listTime(iso?: string) {
    if (!iso) return '';
    const d = new Date(iso);
    return d.toDateString() === new Date().toDateString() ? time(iso) : d.toLocaleDateString('it-IT', { day: 'numeric', month: 'short' });
}

function Attachment({ a, recover }: { a: Att; recover?: () => Promise<string | null> }) {
    const [src, setSrc] = useState(a.url || a.sourceUrl);
    const [state, setState] = useState<'ok' | 'trying' | 'lost'>('ok');
    useEffect(() => { setSrc(a.url || a.sourceUrl); setState('ok'); }, [a.url, a.sourceUrl]);
    // Il link di Kapso può essere scaduto: si chiede al server di copiarlo nel nostro archivio, una volta sola
    const onBroken = async () => {
        if (state !== 'ok' || !recover) { setState('lost'); return; }
        setState('trying');
        const url = await recover().catch(() => null);
        if (url) { setSrc(url); setState('ok'); } else setState('lost');
    };
    const lost = (
        <span className="inline-flex items-center gap-2 rounded-lg border border-[#DEDAD0] bg-[#FAF9F5] px-3 py-2 text-[13px] text-[#5A5850]">
            <FileText className="h-4 w-4" /> {a.fileName || (a.kind === 'image' ? 'Foto' : 'Allegato')} · non più scaricabile, è sul telefono
        </span>
    );
    if (!src || state === 'lost') return lost;
    if (a.kind === 'image' || a.kind === 'sticker') {
        return (
            <a href={src} target="_blank" rel="noreferrer" className="block">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={src} alt={a.fileName || 'Foto'} onError={() => void onBroken()} className={cn('rounded-lg object-cover', a.kind === 'sticker' ? 'h-28 w-28' : 'max-h-72 max-w-full', state === 'trying' && 'opacity-40')} loading="lazy" />
            </a>
        );
    }
    if (a.kind === 'audio') {
        return (
            <div className="flex flex-col gap-1">
                <audio controls src={src} className="h-9 max-w-[260px]" preload="none" />
                {a.transcript && <p className="text-[13px] italic text-[#5A5850]">«{a.transcript}»</p>}
            </div>
        );
    }
    if (a.kind === 'video') return <video controls src={src} className="max-h-72 max-w-full rounded-lg" preload="metadata" />;
    return (
        <a href={src} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-lg border border-[#DEDAD0] bg-white px-3 py-2 text-[13px] font-semibold text-[#0F0F0D] hover:border-[#B8B5AC]">
            <FileText className="h-4 w-4 text-[#5A5850]" /> {a.fileName || 'Documento'}
        </a>
    );
}

function Ticks({ status }: { status?: string }) {
    if (status === 'failed') return <TriangleAlert className="h-3.5 w-3.5 text-[#B3261E]" aria-label="Non consegnato" />;
    if (status === 'read') return <CheckCheck className="h-3.5 w-3.5 text-[#2E63E8]" aria-label="Letto" />;
    if (status === 'delivered') return <CheckCheck className="h-3.5 w-3.5 text-[#77746B]" aria-label="Consegnato" />;
    return <Check className="h-3.5 w-3.5 text-[#77746B]" aria-label="Inviato" />;
}

/** Inbox WhatsApp della squadra: elenco delle conversazioni a sinistra, conversazione a destra, risposta in fondo. */
export default function WhatsappInbox() {
    const { currentUser, users, usersById, activeClients, clientsById } = useLayoutData();
    const { authFetch } = useAuthFetch();
    const [convs, setConvs] = useState<Conv[] | null>(null);
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [msgs, setMsgs] = useState<Msg[]>([]);
    const [filtro, setFiltro] = useState<Filtro>('tutte');
    const [cerca, setCerca] = useState('');
    const [testo, setTesto] = useState('');
    const [sending, setSending] = useState(false);
    const [pending, setPending] = useState<{ text: string; fileName?: string } | null>(null);
    const [file, setFile] = useState<File | null>(null);
    const [emojiOpen, setEmojiOpen] = useState(false);
    const [renaming, setRenaming] = useState<string | null>(null);
    const [replying, setReplying] = useState<Msg | null>(null);
    const [flash, setFlash] = useState<string | null>(null);
    const endRef = useRef<HTMLDivElement>(null);
    const fileRef = useRef<HTMLInputElement>(null);
    const textRef = useRef<HTMLTextAreaElement>(null);
    const uid = currentUser?.id || '';
    // Nome, cliente/tipo e chi la segue li cambia solo l'amministratrice: gli altri li vedono e basta.
    const canEditConv = currentUser?.role === 'Amministratore';

    useEffect(() => {
        const q = query(collection(db, 'waConversations'), orderBy('lastMessageAt', 'desc'), limit(300));
        return onSnapshot(q, (s) => setConvs(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Conv, 'id'>) }))), (e) => { console.error('[whatsapp inbox]', e); setConvs([]); });
    }, []);

    useEffect(() => {
        setMsgs([]);
        if (!selectedId) return;
        const q = query(collection(db, 'waConversations', selectedId, 'messages'), orderBy('timestamp', 'asc'), limitToLast(300));
        return onSnapshot(q, (s) => setMsgs(s.docs.map((d) => { const data = d.data() as Msg; return { ...data, waId: data.id || d.id, id: d.id }; })));
    }, [selectedId]);

    useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }); }, [msgs.length, selectedId, pending]);

    const selected = useMemo(() => convs?.find((c) => c.id === selectedId) ?? null, [convs, selectedId]);

    // Aperta la conversazione, è letta per me (solo per me: gli altri la vedono ancora non letta)
    useEffect(() => {
        if (selected && uid && isUnreadFor(selected, uid)) {
            void updateDoc(doc(db, 'waConversations', selected.id), { [`readBy.${uid}`]: new Date().toISOString() }).catch(() => undefined);
        }
    }, [selected, uid]);

    useEffect(() => { setFile(null); setRenaming(null); setReplying(null); }, [selectedId]);

    // Le modifiche e le eliminazioni vecchie (salvate come messaggi a sé) non si mostrano: ora cambiano l'originale
    const visibleMsgs = useMemo(() => msgs.filter((m) => m.type !== 'edit' && m.type !== 'revoke' && !/^\[(Edit|Revoke) message\]$/i.test(String(m.text || '').trim())), [msgs]);
    const msgById = useMemo(() => new Map(msgs.map((m) => [m.id, m])), [msgs]);

    const vaiA = (docId: string) => {
        const el = document.getElementById(`wa-msg-${docId}`);
        if (!el) { toast.message('Il messaggio citato è più vecchio di quelli caricati qui.'); return; }
        el.scrollIntoView({ block: 'center', behavior: 'smooth' });
        setFlash(docId);
        window.setTimeout(() => setFlash((f) => (f === docId ? null : f)), 1600);
    };

    const rispondiA = (m: Msg) => { setReplying(m); requestAnimationFrame(() => textRef.current?.focus()); };

    const reagisci = async (m: Msg, emoji: string) => {
        if (!selected) return;
        const toggle = m.reactions?.out === emoji ? '' : emoji;
        const res = await authFetch('/api/whatsapp/send', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ conversationId: selected.id, reaction: { messageId: m.id, emoji: toggle } }) }).catch(() => null);
        const json = await res?.json().catch(() => ({}));
        if (!res?.ok) toast.error(json?.error || 'Reazione non inviata.');
    };

    const nameOf = (c: Conv) => c.customName || c.contactName || formatPhone(c.contactPhone);
    const visibili = useMemo(() => {
        const q = cerca.trim().toLowerCase();
        return (convs || []).filter((c) => {
            if (filtro === 'da-rispondere' && !needsReply(c)) return false;
            if (filtro === 'da-assegnare' && !isUnassigned(c)) return false;
            if (filtro === 'mie' && c.assigneeId !== uid) return false;
            if (filtro === 'non-lette' && !isUnreadFor(c, uid)) return false;
            if (!q) return true;
            const client = c.clientId ? clientsById[c.clientId]?.name : '';
            return [c.customName, c.contactName, c.contactPhone, client, c.lastMessagePreview].some((v) => String(v || '').toLowerCase().includes(q));
        });
    }, [convs, filtro, cerca, uid, clientsById]);

    const conteggi = useMemo(() => ({
        daRispondere: (convs || []).filter(needsReply).length,
        daAssegnare: (convs || []).filter(isUnassigned).length,
        nonLette: (convs || []).filter((c) => isUnreadFor(c, uid)).length,
    }), [convs, uid]);

    const clientiGroups = useMemo(() => [
        { items: [{ value: NONE, label: 'Nessun cliente (da assegnare)' }] },
        { heading: 'Non è un cliente', items: Object.entries(CONTACT_KINDS).map(([k, label]) => ({ value: `${KIND_PREFIX}${k}`, label })) },
        { heading: 'Clienti', items: [...activeClients].sort((a, b) => a.name.localeCompare(b.name, 'it')).map((c) => ({ value: c.id, label: c.name, icon: <ClientMark client={c} size={18} /> })) },
    ], [activeClients]);
    const personeGroups = useMemo(() => [
        { items: [{ value: NONE, label: 'Nessuno' }] },
        { heading: 'Squadra', items: users.filter((u) => u.role !== 'Cliente' && u.status !== 'Inattivo').sort((a, b) => (a.name || '').localeCompare(b.name || '', 'it')).map((u) => ({ value: u.id, label: u.name, hint: u.role })) },
    ], [users]);

    const assegnaCliente = async (value: string) => {
        if (!canEditConv) return;
        if (!selected) return;
        const kind = value.startsWith(KIND_PREFIX) ? value.slice(KIND_PREFIX.length) : null;
        const clientId = value === NONE || kind ? null : value;
        const stamp = { setBy: currentUser?.id || '', setAt: new Date().toISOString() };
        try {
            await updateDoc(doc(db, 'waConversations', selected.id), { clientId, contactKind: kind ?? deleteField(), status: clientId ? 'assegnata' : kind ? 'interna' : 'da-assegnare' });
            // Il numero si ricorda: la prossima conversazione da questo telefono arriva già col cliente (o come squadra)
            await setDoc(doc(db, 'waContacts', selected.contactPhone), {
                clientId: clientId ?? deleteField(), contactKind: kind ?? deleteField(), contactName: selected.contactName || '', ...stamp,
            }, { merge: true });
            toast.success(clientId ? `Abbinata a ${clientsById[clientId]?.name || 'cliente'}` : kind ? `Segnata come ${kindLabel(kind)?.toLowerCase()}` : 'Tolta dal cliente');
        } catch {
            toast.error('Non sono riuscito a salvare il cliente.');
        }
    };

    const assegnaPersona = async (value: string) => {
        if (!canEditConv) return;
        if (!selected) return;
        await updateDoc(doc(db, 'waConversations', selected.id), { assigneeId: value === NONE ? null : value }).catch(() => toast.error('Non sono riuscito a salvare.'));
    };

    const recupera = async (messageId: string, index: number): Promise<string | null> => {
        if (!selected) return null;
        const res = await authFetch('/api/whatsapp/media', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ conversationId: selected.id, messageId, index }) });
        const json = await res.json().catch(() => ({}));
        return res.ok && json.url ? String(json.url) : null;
    };

    const rinomina = async () => {
        if (!selected || renaming === null || !canEditConv) return;
        const name = renaming.trim();
        try {
            await updateDoc(doc(db, 'waConversations', selected.id), { customName: name || deleteField() });
            await setDoc(doc(db, 'waContacts', selected.contactPhone), { customName: name || deleteField(), setBy: uid, setAt: new Date().toISOString() }, { merge: true });
            setRenaming(null);
        } catch {
            toast.error('Non sono riuscito a rinominare.');
        }
    };

    const segnaNonLetta = async () => {
        if (!selected || !uid) return;
        await updateDoc(doc(db, 'waConversations', selected.id), { [`readBy.${uid}`]: deleteField() }).catch(() => undefined);
        setSelectedId(null);
    };

    const segnaGestita = async () => {
        if (!selected) return;
        await updateDoc(doc(db, 'waConversations', selected.id), { handledAt: new Date().toISOString(), handledBy: uid })
            .then(() => toast.success('Segnata come gestita'))
            .catch(() => toast.error('Non sono riuscito a salvare.'));
    };

    const scegliFile = (f: File | null) => {
        if (!f) return;
        const kind = waKindForMime(f.type);
        if (f.size > WA_MAX_MB[kind] * 1024 * 1024) { toast.error(`File troppo grande: WhatsApp accetta fino a ${WA_MAX_MB[kind]} MB per questo tipo.`); return; }
        setFile(f);
    };

    const aggiungiEmoji = (e: EmojiClickData) => {
        const el = textRef.current;
        const start = el?.selectionStart ?? testo.length;
        const end = el?.selectionEnd ?? testo.length;
        setTesto(testo.slice(0, start) + e.emoji + testo.slice(end));
        setEmojiOpen(false);
        requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(start + e.emoji.length, start + e.emoji.length); });
    };

    const manda = async () => {
        if (!selected || (!testo.trim() && !file) || sending) return;
        // Il messaggio compare subito come «in invio» e il campo si svuota: non si aspetta WhatsApp per scrivere il prossimo
        const testoInviato = testo;
        const fileInviato = file;
        const citato = replying;
        setPending({ text: testoInviato.trim(), fileName: fileInviato?.name });
        setTesto('');
        setFile(null);
        setReplying(null);
        setSending(true);
        const ripristina = () => { setTesto(testoInviato); setFile(fileInviato); setReplying(citato); };
        try {
            let attachment: { url: string; kind: string; mimeType: string; fileName: string } | undefined;
            if (fileInviato) {
                const safe = fileInviato.name.replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 100);
                const snap = await uploadBytes(ref(getStorage(), `whatsapp-out/${selected.id}/${Date.now()}_${safe}`), fileInviato, { contentType: fileInviato.type || 'application/octet-stream' });
                attachment = { url: await getDownloadURL(snap.ref), kind: waKindForMime(fileInviato.type), mimeType: fileInviato.type, fileName: fileInviato.name };
            }
            const res = await authFetch('/api/whatsapp/send', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ conversationId: selected.id, text: testoInviato, attachment, replyTo: citato?.waId }) });
            const json = await res.json().catch(() => ({}));
            if (!res.ok) { toast.error(json.error || 'Invio non riuscito.'); ripristina(); return; }
        } catch {
            toast.error(fileInviato ? 'Non sono riuscito a caricare il file.' : 'Invio non riuscito.');
            ripristina();
        } finally {
            setSending(false);
            setPending(null);
        }
    };

    const aperta = selected ? canReplyFreely(selected.lastLiveInboundAt) : false;

    return (
        <div className="flex h-[100dvh] min-h-0 bg-[#F3F1EA]">
            {/* Elenco */}
            <aside className={cn('flex w-full min-w-0 flex-col border-r border-[#DEDAD0] bg-[#FAF9F5] md:w-[360px] md:shrink-0', selected && 'hidden md:flex')}>
                <div className="flex flex-col gap-3 border-b border-[#ECE9E1] p-4">
                    <div className="flex items-baseline justify-between gap-2">
                        <h1 className="text-lg font-semibold text-[#0F0F0D]">WhatsApp</h1>
                        <Link href="/admin?tab=whatsapp" className="text-[12px] font-semibold text-[#5A5850] hover:text-[#0F0F0D]">Collegamento</Link>
                    </div>
                    <label className="flex h-9 items-center gap-2 rounded-full border border-[#DEDAD0] bg-white px-3 focus-within:border-[#0F0F0D]">
                        <Search className="h-4 w-4 text-[#77746B]" aria-hidden="true" />
                        <input value={cerca} onChange={(e) => setCerca(e.target.value)} placeholder="Cerca nome, numero o cliente" aria-label="Cerca conversazioni" className="min-w-0 flex-1 bg-transparent text-[13px] outline-none" />
                    </label>
                    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtra le conversazioni">
                        {([
                            ['tutte', 'Tutte', 0],
                            ['da-rispondere', 'Da rispondere', conteggi.daRispondere],
                            ['non-lette', 'Non lette', conteggi.nonLette],
                            ['da-assegnare', 'Da assegnare', conteggi.daAssegnare],
                            ['mie', 'Mie', 0],
                        ] as [Filtro, string, number][]).map(([v, label, n]) => (
                            <button key={v} type="button" onClick={() => setFiltro(v)} aria-pressed={filtro === v}
                                className={cn('inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-full border px-2.5 text-[12px] font-semibold transition-colors focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-[#FFD21F]', filtro === v ? 'border-[#0F0F0D] bg-[#0F0F0D] text-white' : 'border-[#DEDAD0] bg-white text-[#5A5850] hover:text-[#0F0F0D]')}>
                                {label}{n > 0 && <span className={cn('rounded-full px-1.5 text-[11px]', filtro === v ? 'bg-white/20' : v === 'da-rispondere' ? 'bg-[#FFF4C2] text-[#6B5300]' : 'bg-[#ECE9E1]')}>{n}</span>}
                            </button>
                        ))}
                    </div>
                </div>
                <ul className="min-h-0 flex-1 overflow-y-auto">
                    {convs === null && <li className="flex justify-center p-6"><Loader2 className="h-5 w-5 animate-spin text-[#77746B]" /></li>}
                    {convs !== null && visibili.length === 0 && <li className="p-6 text-[13px] text-[#5A5850]">{convs.length ? 'Nessuna conversazione con questi filtri.' : 'Ancora nessun messaggio. Quando un cliente scrive al numero dell\'agenzia, la conversazione compare qui.'}</li>}
                    {visibili.map((c) => {
                        const clientObj = c.clientId ? clientsById[c.clientId] : undefined;
                        const on = c.id === selectedId;
                        const unread = isUnreadFor(c, uid);
                        const reply = needsReply(c);
                        const late = reply && (Date.now() - new Date(c.lastInboundAt || 0).getTime()) > 4 * 3_600_000;
                        return (
                            <li key={c.id}>
                                <button type="button" onClick={() => setSelectedId(c.id)} aria-current={on ? 'true' : undefined}
                                    className={cn('flex w-full gap-3 border-b border-[#ECE9E1] px-4 py-3 text-left transition-colors focus-visible:outline focus-visible:outline-[3px] focus-visible:-outline-offset-[3px] focus-visible:outline-[#FFD21F]', on ? 'bg-white' : 'hover:bg-white/70')}>
                                    <ClientMark client={clientObj} name={nameOf(c)} size={34} className="mt-0.5" />
                                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                                        <span className="flex items-baseline justify-between gap-2">
                                            <span className={cn('truncate text-[15px] text-[#0F0F0D]', unread ? 'font-bold' : 'font-semibold')}>{nameOf(c)}</span>
                                            <span className={cn('shrink-0 text-[11px]', unread ? 'font-semibold text-[#1F8A5B]' : 'text-[#77746B]')}>{listTime(c.lastMessageAt)}</span>
                                        </span>
                                        <span className="flex items-center justify-between gap-2">
                                            <span className={cn('truncate text-[14px]', unread ? 'font-semibold text-[#0F0F0D]' : 'text-[#5A5850]')}>{c.lastDirection === 'out' ? 'Noi: ' : ''}{systemNote(c.lastMessagePreview) ? (/Reaction/i.test(c.lastMessagePreview || '') ? 'Reazione' : /Edit message/i.test(c.lastMessagePreview || '') ? 'Messaggio modificato' : 'Messaggio non visibile') : (displayText(c.lastMessagePreview, /attached \(/i.test(c.lastMessagePreview || '')) || 'Allegato')}</span>
                                            {unread && <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#1F8A5B]" aria-label="Non letta" />}
                                        </span>
                                        <span className="flex flex-wrap gap-1.5 pt-0.5">
                                            {reply && <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-semibold', late ? 'bg-[#FBE3E1] text-[#B3261E]' : 'bg-[#FFF4C2] text-[#6B5300]')}>Da rispondere · {waitingFor(c.lastInboundAt)}</span>}
                                            <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-semibold', clientObj || kindLabel(c.contactKind) ? 'bg-[#ECE9E1] text-[#0F0F0D]' : 'bg-[#F3F1EA] text-[#5A5850]')}>{clientObj?.name || kindLabel(c.contactKind) || 'Da assegnare'}</span>
                                            {c.assigneeId && <span className="rounded-full bg-[#ECE9E1] px-2 py-0.5 text-[11px] text-[#5A5850]">{usersById[c.assigneeId]?.name?.split(' ')[0] || 'Assegnata'}</span>}
                                        </span>
                                    </span>
                                </button>
                            </li>
                        );
                    })}
                </ul>
            </aside>

            {/* Conversazione */}
            <section className={cn('min-w-0 flex-1 flex-col', selected ? 'flex' : 'hidden md:flex')}>
                {!selected ? (
                    <div className="m-auto max-w-sm p-6 text-center text-sm text-[#5A5850]">Scegli una conversazione a sinistra. Qui la leggi, la abbini al cliente, la assegni a chi la segue e rispondi.</div>
                ) : (
                    <>
                        <header className="flex flex-wrap items-center gap-3 border-b border-[#DEDAD0] bg-white px-4 py-3">
                            <button type="button" className="text-[13px] font-semibold text-[#5A5850] md:hidden" onClick={() => setSelectedId(null)}>← Indietro</button>
                            <ClientMark client={selected.clientId ? clientsById[selected.clientId] : undefined} name={nameOf(selected)} size={38} />
                            <div className="min-w-0 flex-1">
                                {renaming !== null ? (
                                    <form className="flex items-center gap-1.5" onSubmit={(e) => { e.preventDefault(); void rinomina(); }}>
                                        <input autoFocus value={renaming} onChange={(e) => setRenaming(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') setRenaming(null); }}
                                            placeholder={selected.contactName || 'Nome del contatto'} aria-label="Nome del contatto"
                                            className="h-8 min-w-0 flex-1 rounded-full border border-[#DEDAD0] px-3 text-sm outline-none focus:border-[#0F0F0D]" />
                                        <button type="submit" className={paperBtn.icon} aria-label="Salva il nome"><Check className="h-4 w-4" /></button>
                                        <button type="button" className={paperBtn.icon} aria-label="Annulla" onClick={() => setRenaming(null)}><X className="h-4 w-4" /></button>
                                    </form>
                                ) : (
                                    <p className="flex items-center gap-1.5">
                                        <span className="truncate text-base font-semibold text-[#0F0F0D]">{nameOf(selected)}</span>
                                        {canEditConv && (
                                            <button type="button" className="rounded-full p-1 text-[#77746B] hover:bg-[#ECE9E1] hover:text-[#0F0F0D]" aria-label="Rinomina il contatto" title="Rinomina" onClick={() => setRenaming(selected.customName || selected.contactName || '')}>
                                                <Pencil className="h-3.5 w-3.5" />
                                            </button>
                                        )}
                                    </p>
                                )}
                                <p className="text-[12px] text-[#77746B]">{formatPhone(selected.contactPhone)}{selected.customName && selected.contactName && selected.customName !== selected.contactName ? ` · su WhatsApp «${selected.contactName}»` : ''}</p>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                                {needsReply(selected) && (
                                    <button type="button" className={paperBtn.secondary} onClick={() => void segnaGestita()} title="Hai risposto dal telefono o non serve rispondere">
                                        <CircleCheck className="h-4 w-4" /> Gestita
                                    </button>
                                )}
                                <button type="button" className={paperBtn.icon} onClick={() => void segnaNonLetta()} aria-label="Segna come non letta" title="Segna come non letta (solo per te)">
                                    <EyeOff className="h-4 w-4" />
                                </button>
                                {canEditConv ? (
                                    <>
                                    <div className="w-[220px]"><SearchSelect value={selected.clientId || (kindLabel(selected.contactKind) ? `${KIND_PREFIX}${selected.contactKind}` : NONE)} onChange={assegnaCliente} groups={clientiGroups} placeholder="Cliente" searchPlaceholder="Cerca un cliente" emptyText="Nessun cliente" /></div>
                                    <div className="w-[180px]"><SearchSelect value={selected.assigneeId || NONE} onChange={assegnaPersona} groups={personeGroups} placeholder="Chi la segue" searchPlaceholder="Cerca una persona" emptyText="Nessuno" /></div>
                                    </>
                                ) : (
                                    <>
                                        <span className="inline-flex h-9 items-center rounded-full bg-[#ECE9E1] px-3 text-[13px] text-[#5A5850]" title="Lo cambia solo l'amministratrice">
                                            {(selected.clientId && clientsById[selected.clientId]?.name) || kindLabel(selected.contactKind) || 'Nessun cliente'}
                                        </span>
                                        <span className="inline-flex h-9 items-center rounded-full bg-[#ECE9E1] px-3 text-[13px] text-[#5A5850]" title="Lo cambia solo l'amministratrice">
                                            {selected.assigneeId ? `Segue ${usersById[selected.assigneeId]?.name?.split(' ')[0] || '—'}` : 'Nessuno la segue'}
                                        </span>
                                    </>
                                )}
                            </div>
                        </header>

                        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
                            <div className="mx-auto flex max-w-3xl flex-col gap-2">
                                {visibleMsgs.map((m, i) => {
                                    const day = dayLabel(m.timestamp);
                                    const showDay = i === 0 || dayLabel(visibleMsgs[i - 1].timestamp) !== day;
                                    const atts = m.attachments || [];
                                    const text = displayText(m.text, atts.length > 0);
                                    const out = m.direction === 'out';
                                    const note = atts.length ? null : systemNote(m.text, m.type);
                                    if (note) {
                                        return (
                                            <div key={m.id} className="flex flex-col gap-2">
                                                {showDay && <span className="mx-auto my-2 rounded-full bg-[#ECE9E1] px-3 py-1 text-[11px] font-semibold capitalize text-[#5A5850]">{day}</span>}
                                                <p className={cn('max-w-[80%] text-[13px] italic text-[#77746B]', out ? 'self-end text-right' : 'self-start')}>{out ? 'Noi · ' : ''}{note} · {time(m.timestamp)}</p>
                                            </div>
                                        );
                                    }
                                    const reazioni = [m.reactions?.in, m.reactions?.out].filter(Boolean);
                                    const citato = m.replyTo ? msgById.get(docIdOf(m.replyTo)) : undefined;
                                    const eliminato = !!m.deletedAt;
                                    return (
                                        <div key={m.id} className="flex flex-col gap-2">
                                            {showDay && <span className="mx-auto my-2 rounded-full bg-[#ECE9E1] px-3 py-1 text-[11px] font-semibold capitalize text-[#5A5850]">{day}</span>}
                                            <div className={cn('group flex max-w-[85%] items-center gap-1', out ? 'flex-row-reverse self-end' : 'self-start')}>
                                                <div id={`wa-msg-${m.id}`} className={cn('relative flex min-w-0 flex-col gap-1.5 rounded-2xl px-3 py-2 shadow-[0_1px_0_rgba(15,15,13,0.06)] transition-shadow', out ? 'rounded-br-md bg-[#FFF4C2]' : 'rounded-bl-md bg-white', reazioni.length > 0 && 'mb-3', flash === m.id && 'ring-2 ring-[#FFD21F]')}>
                                                    {m.forwarded && (
                                                        <span className="inline-flex items-center gap-1 text-[12px] italic text-[#77746B]">
                                                            <Forward className="h-3.5 w-3.5" aria-hidden="true" /> {m.forwarded === 'many' ? 'Inoltrato molte volte' : 'Inoltrato'}
                                                        </span>
                                                    )}
                                                    {m.replyTo && (
                                                        <button type="button" onClick={() => citato && vaiA(citato.id)} disabled={!citato}
                                                            className={cn('flex min-w-0 flex-col items-start rounded-lg border-l-4 px-2.5 py-1.5 text-left', out ? 'border-[#B8962E] bg-[#0F0F0D]/[0.06]' : 'border-[#1F8A5B] bg-[#F3F1EA]', citato && 'hover:brightness-95')}>
                                                            <span className={cn('text-[12px] font-semibold', citato?.direction === 'out' ? 'text-[#6B5300]' : 'text-[#1E6B3A]')}>
                                                                {citato ? (citato.direction === 'out' ? 'Noi' : nameOf(selected)) : 'Risposta a un messaggio'}
                                                            </span>
                                                            <span className="line-clamp-2 break-words text-[13px] text-[#5A5850]">{citato ? snippetOf(citato) : 'Messaggio più vecchio, non presente qui'}</span>
                                                        </button>
                                                    )}
                                                    {eliminato ? (
                                                        <p className="text-[14px] italic text-[#77746B]">{out ? 'Hai eliminato questo messaggio' : 'Il cliente ha eliminato questo messaggio'}</p>
                                                    ) : (
                                                        <>
                                                            {atts.map((a, j) => <Attachment key={j} a={a} recover={a.url ? undefined : () => recupera(m.id, j)} />)}
                                                            {text && (
                                                                <p className="whitespace-pre-wrap break-words text-[15.5px] leading-relaxed text-[#0F0F0D]">
                                                                    {splitLinks(text).map((p, k) => p.href
                                                                        ? <a key={k} href={p.href} target="_blank" rel="noopener noreferrer" className="font-medium text-[#2E63E8] underline underline-offset-2 hover:text-[#1D4ED8]">{p.text}</a>
                                                                        : <span key={k}>{p.text}</span>)}
                                                                </p>
                                                            )}
                                                        </>
                                                    )}
                                                    <span className="flex items-center justify-end gap-1 text-[12px] text-[#77746B]">
                                                        {out && m.sentByName && <span>{m.sentByName.split(' ')[0]} ·</span>}
                                                        {m.editedAt && !eliminato && <span>Modificato ·</span>}
                                                        {time(m.timestamp)}
                                                        {out && <Ticks status={m.status} />}
                                                    </span>
                                                    {m.status === 'failed' && <span className="text-[12px] text-[#B3261E]">{deliveryError(m.error)}</span>}
                                                    {reazioni.length > 0 && (
                                                        <span className={cn('absolute -bottom-3 rounded-full border border-[#DEDAD0] bg-white px-1.5 text-[13px] leading-5 shadow-sm', out ? 'right-2' : 'left-2')} title={[m.reactions?.in && 'Cliente', m.reactions?.out && 'Noi'].filter(Boolean).join(' e ')}>{reazioni.join(' ')}</span>
                                                    )}
                                                </div>
                                                {aperta && !eliminato && (
                                                    <div className="wa-msg-actions flex shrink-0 items-center gap-0.5 transition-opacity">
                                                        <button type="button" onClick={() => rispondiA(m)} className="rounded-full p-1.5 text-[#77746B] hover:bg-[#ECE9E1] hover:text-[#0F0F0D] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FFD21F]" aria-label="Rispondi a questo messaggio" title="Rispondi">
                                                            <CornerUpLeft className="h-4 w-4" />
                                                        </button>
                                                        <Popover>
                                                            <PopoverTrigger asChild>
                                                                <button type="button" className="rounded-full p-1.5 text-[#77746B] hover:bg-[#ECE9E1] hover:text-[#0F0F0D] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FFD21F]" aria-label="Metti una reazione" title="Reazione">
                                                                    <SmilePlus className="h-4 w-4" />
                                                                </button>
                                                            </PopoverTrigger>
                                                            <PopoverContent side="top" align={out ? 'end' : 'start'} className="flex w-auto items-center gap-0.5 rounded-full p-1">
                                                                {QUICK_REACTIONS.map((e) => (
                                                                    <button key={e} type="button" onClick={() => void reagisci(m, e)} aria-label={m.reactions?.out === e ? `Togli ${e}` : `Reagisci con ${e}`} aria-pressed={m.reactions?.out === e}
                                                                        className={cn('rounded-full px-1.5 py-1 text-[20px] leading-none transition-transform hover:scale-110', m.reactions?.out === e && 'bg-[#ECE9E1]')}>
                                                                        {e}
                                                                    </button>
                                                                ))}
                                                            </PopoverContent>
                                                        </Popover>
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    );
                                })}
                                {pending && (
                                    <div className="flex max-w-[80%] flex-col gap-1 self-end rounded-2xl rounded-br-md bg-[#FFF4C2] px-3 py-2 opacity-70" aria-live="polite">
                                        {pending.fileName && <span className="inline-flex items-center gap-1.5 text-[13px] text-[#5A5850]"><Paperclip className="h-3.5 w-3.5" /> {pending.fileName}</span>}
                                        {pending.text && <p className="whitespace-pre-wrap break-words text-[15.5px] leading-relaxed text-[#0F0F0D]">{pending.text}</p>}
                                        <span className="flex items-center justify-end gap-1 text-[12px] text-[#77746B]"><Loader2 className="h-3 w-3 animate-spin" /> In invio…</span>
                                    </div>
                                )}
                                <div ref={endRef} />
                            </div>
                        </div>

                        <footer className="border-t border-[#DEDAD0] bg-white px-4 py-3">
                            {aperta ? (
                                <form className="mx-auto flex max-w-3xl flex-col gap-2" onSubmit={(e) => { e.preventDefault(); void manda(); }}>
                                    {replying && (
                                        <div className="flex items-start gap-2 rounded-xl border-l-4 border-[#1F8A5B] bg-[#F3F1EA] py-1.5 pl-3 pr-1.5">
                                            <CornerUpLeft className="mt-0.5 h-4 w-4 shrink-0 text-[#5A5850]" aria-hidden="true" />
                                            <span className="flex min-w-0 flex-1 flex-col">
                                                <span className="text-[12px] font-semibold text-[#1E6B3A]">Rispondi a {replying.direction === 'out' ? 'un nostro messaggio' : nameOf(selected)}</span>
                                                <span className="truncate text-[13px] text-[#5A5850]">{snippetOf(replying)}</span>
                                            </span>
                                            <button type="button" className="rounded-full p-1 hover:bg-[#ECE9E1]" aria-label="Annulla la risposta" onClick={() => setReplying(null)}><X className="h-3.5 w-3.5" /></button>
                                        </div>
                                    )}
                                    {file && (
                                        <span className="inline-flex max-w-full items-center gap-2 self-start rounded-full border border-[#DEDAD0] bg-[#FAF9F5] py-1 pl-3 pr-1 text-[13px] text-[#0F0F0D]">
                                            <Paperclip className="h-3.5 w-3.5 text-[#5A5850]" />
                                            <span className="truncate">{file.name}</span>
                                            <span className="shrink-0 text-[11px] text-[#77746B]">{(file.size / 1024 / 1024).toFixed(1)} MB</span>
                                            <button type="button" className="rounded-full p-1 hover:bg-[#ECE9E1]" aria-label="Togli il file" onClick={() => setFile(null)}><X className="h-3.5 w-3.5" /></button>
                                        </span>
                                    )}
                                    <div className="flex items-end gap-2">
                                        <Popover open={emojiOpen} onOpenChange={setEmojiOpen}>
                                            <PopoverTrigger asChild>
                                                <button type="button" className={paperBtn.icon} aria-label="Emoji"><Smile className="h-4 w-4" /></button>
                                            </PopoverTrigger>
                                            <PopoverContent side="top" align="start" className="w-auto border-0 p-0 shadow-lg">
                                                <EmojiPicker onEmojiClick={aggiungiEmoji} emojiStyle={'native' as unknown as EmojiStyle} searchPlaceHolder="Cerca un'emoji" lazyLoadEmojis />
                                            </PopoverContent>
                                        </Popover>
                                        <button type="button" className={paperBtn.icon} aria-label="Allega un file" title="Foto, video, audio o documento" onClick={() => fileRef.current?.click()}><Paperclip className="h-4 w-4" /></button>
                                        <input ref={fileRef} type="file" className="hidden" onChange={(e) => { scegliFile(e.target.files?.[0] ?? null); e.target.value = ''; }} />
                                        <textarea
                                            ref={textRef}
                                            value={testo} onChange={(e) => setTesto(e.target.value)} rows={Math.min(5, Math.max(1, testo.split('\n').length))}
                                            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void manda(); } if (e.key === 'Escape' && replying) setReplying(null); }}
                                            onPaste={(e) => { const f = e.clipboardData.files?.[0]; if (f) { e.preventDefault(); scegliFile(f); } }}
                                            placeholder={file ? 'Aggiungi una didascalia (facoltativa)' : 'Scrivi una risposta (Invio per mandare, Maiusc+Invio per andare a capo)'} aria-label="Risposta"
                                            className="min-h-[44px] flex-1 resize-none rounded-2xl border border-[#DEDAD0] bg-[#FAF9F5] px-4 py-2.5 text-[15px] text-[#0F0F0D] outline-none focus:border-[#0F0F0D]"
                                        />
                                        <button type="submit" className={paperBtn.primary} disabled={(!testo.trim() && !file) || sending} aria-label="Manda">
                                            {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Manda
                                        </button>
                                    </div>
                                </form>
                            ) : (
                                <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3">
                                    <p className="min-w-0 flex-1 text-[13px] text-[#5A5850]">
                                        Da qui si risponde entro 24 ore da un messaggio del cliente arrivato da quando WhatsApp è collegato all&apos;Hub. Per scrivergli adesso apri la chat su WhatsApp: il messaggio comparirà anche qui.
                                    </p>
                                    <a href={`https://web.whatsapp.com/send?phone=${selected.contactPhone}`} target="_blank" rel="noopener noreferrer" className={paperBtn.primary}>
                                        <ExternalLink className="h-4 w-4" /> Apri su WhatsApp
                                    </a>
                                </div>
                            )}
                        </footer>
                    </>
                )}
            </section>
        </div>
    );
}
