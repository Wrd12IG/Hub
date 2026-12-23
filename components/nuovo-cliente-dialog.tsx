'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ClientMark } from '@/components/client-mark';
import { useToast } from '@/hooks/use-toast';
import { addClient } from '@/lib/actions';
import { normalizeUrl } from '@/lib/client-sites';
import { buildNewClient, PROFILES, type Profile } from '@/lib/nuovo-cliente';
import { PROFILE_LABEL } from '@/lib/clienti';
import type { Client, User } from '@/lib/data';
import { cn } from '@/lib/utils';

/*
 * Nuovo cliente in un passo, dalla lista Clienti. Prima il bottone portava alla vecchia griglia, da lì ad Admin → Clienti
 * e poi a un modulo lungo (budget, colore, note, una casella per ogni persona e per ogni attività). Qui solo ciò che serve
 * per cominciare: nome, sito (da cui arriva il logo), tipo, referente e backup. Il resto si completa dalla scheda.
 */


const field = 'h-10 w-full rounded-[10px] border border-[#DEDAD0] bg-white px-3 text-sm outline-none focus:border-[#FFD21F] focus:ring-[3px] focus:ring-[#FFD21F]/40';
const labelCls = 'mb-1.5 block text-[13px] font-semibold text-[#0F0F0D]';

export function NuovoClienteDialog({ open, onOpenChange, users, currentUserId }: { open: boolean; onOpenChange: (v: boolean) => void; users: User[]; currentUserId?: string }) {
    const router = useRouter();
    const { toast } = useToast();
    const [name, setName] = useState('');
    const [site, setSite] = useState('');
    const [email, setEmail] = useState('');
    const [profile, setProfile] = useState<Profile | null>(null);
    const [referenteId, setReferenteId] = useState(currentUserId ?? '');
    const [backupId, setBackupId] = useState('');
    const [saving, setSaving] = useState(false);

    const staff = useMemo(() => users.filter((u) => u.role !== 'Cliente' && u.status !== 'Inattivo').sort((a, b) => (a.name || '').localeCompare(b.name || '')), [users]);
    const url = normalizeUrl(site);
    const siteInvalid = site.trim() !== '' && !url;

    const reset = () => { setName(''); setSite(''); setEmail(''); setProfile(null); setReferenteId(currentUserId ?? ''); setBackupId(''); };

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!name.trim() || siteInvalid || saving) return;
        setSaving(true);
        try {
            const id = await addClient(buildNewClient({ name, site, email, profile, referenteId, backupId }) as Omit<Client, 'id'>);
            toast({ title: 'Cliente creato', description: `${name.trim()} è nella lista. Completa la scheda quando vuoi.` });
            onOpenChange(false);
            reset();
            router.push(`/clienti/${id}`);
        } catch (err) {
            toast({ title: 'Cliente non creato', description: err instanceof Error ? err.message : 'Riprova tra poco.', variant: 'destructive' });
        } finally {
            setSaving(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={(v) => { if (!saving) onOpenChange(v); }}>
            <DialogContent className="max-w-[520px] border-[#DEDAD0] bg-[#FAF9F5] p-6 sm:rounded-2xl">
                <DialogHeader>
                    <DialogTitle className="text-xl font-semibold tracking-[-0.3px]">Nuovo cliente</DialogTitle>
                    <DialogDescription className="text-[#5A5850]">Il minimo per cominciare. Collegamenti, servizi e il resto si aggiungono dalla scheda.</DialogDescription>
                </DialogHeader>
                <form onSubmit={submit} className="mt-2 flex flex-col gap-4">
                    <div className="flex items-end gap-3">
                        <ClientMark client={{ name: name || '?', websiteUrl: url || null }} size={40} />
                        <div className="flex-1">
                            <label htmlFor="nc-name" className={labelCls}>Nome</label>
                            <input id="nc-name" autoFocus required value={name} onChange={(e) => setName(e.target.value)} placeholder="Es. Autostriatto Srl" className={field} />
                        </div>
                    </div>
                    <div>
                        <label htmlFor="nc-site" className={labelCls}>Sito</label>
                        <input id="nc-site" value={site} onChange={(e) => setSite(e.target.value)} placeholder="esempio.it" inputMode="url" aria-invalid={siteInvalid} aria-describedby="nc-site-hint" className={cn(field, siteInvalid && 'border-[#C4442A]')} />
                        <p id="nc-site-hint" className={cn('mt-1 text-xs', siteInvalid ? 'text-[#C4442A]' : 'text-[#5A5850]')}>
                            {siteInvalid ? 'Non sembra un indirizzo: scrivilo come esempio.it' : 'Il logo arriva da qui. Facoltativo.'}
                        </p>
                    </div>
                    <div>
                        <label htmlFor="nc-email" className={labelCls}>Email</label>
                        <input id="nc-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="info@esempio.it (facoltativa)" className={field} />
                    </div>
                    <fieldset>
                        <legend className={labelCls}>Tipo</legend>
                        <div className="flex flex-wrap gap-2">
                            {PROFILES.map((p) => (
                                <button key={p} type="button" aria-pressed={profile === p} onClick={() => setProfile(profile === p ? null : p)}
                                    className={cn('h-9 rounded-full border px-3.5 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FFD21F]', profile === p ? 'border-[#0F0F0D] bg-[#0F0F0D] text-white' : 'border-[#DEDAD0] bg-white hover:bg-[#F3F1EA]')}>
                                    {PROFILE_LABEL[p]}
                                </button>
                            ))}
                        </div>
                        <p className="mt-1 text-xs text-[#5A5850]">Decide quali KPI guardare nei report.</p>
                    </fieldset>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                            <label htmlFor="nc-ref" className={labelCls}>Referente</label>
                            <select id="nc-ref" value={referenteId} onChange={(e) => setReferenteId(e.target.value)} className={field}>
                                <option value="">Da assegnare</option>
                                {staff.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                            </select>
                        </div>
                        <div>
                            <label htmlFor="nc-backup" className={labelCls}>Backup</label>
                            <select id="nc-backup" value={backupId} onChange={(e) => setBackupId(e.target.value)} className={field}>
                                <option value="">Nessuno</option>
                                {staff.filter((u) => u.id !== referenteId).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                            </select>
                        </div>
                    </div>
                    <div className="mt-1 flex justify-end gap-2">
                        <button type="button" onClick={() => onOpenChange(false)} disabled={saving} className="h-10 rounded-[10px] px-3.5 text-sm font-semibold text-[#5A5850] hover:bg-[#ECE9E1]">Annulla</button>
                        <button type="submit" disabled={!name.trim() || siteInvalid || saving} className="h-10 rounded-[10px] bg-[#FFD21F] px-4 text-sm font-semibold text-[#0F0F0D] hover:bg-[#F5C800] disabled:opacity-50">
                            {saving ? 'Creo…' : 'Crea cliente'}
                        </button>
                    </div>
                </form>
            </DialogContent>
        </Dialog>
    );
}
