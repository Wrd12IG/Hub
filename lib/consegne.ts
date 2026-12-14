/**
 * lib/consegne.ts
 *
 * Le consegne al cliente dei task nati da un brief (lib/brief-flow.ts): cosa vede il cliente e la mail che riceve.
 * Pura, così si testa; la usano /api/tasks/[id]/consegna (mail) e /api/clients/[id]/consegne (area cliente).
 */
import type { Attachment, Task } from './data';

export interface ConsegnaItem {
    taskId: string;
    title: string;
    briefTitle: string;
    status: 'da-approvare' | 'approvata';
    sentAt: string | null;
    files: { name: string; url: string }[];
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

/** I file del task da mostrare al cliente: solo quelli con un indirizzo http(s). */
export function filesOf(attachments: readonly Attachment[] | undefined): { name: string; url: string }[] {
    return (attachments ?? [])
        .map((a: any) => ({ name: String(a?.name || a?.fileName || 'File'), url: String(a?.url || '') }))
        .filter((f) => /^https?:\/\//.test(f.url));
}

/** Cosa vede il cliente in «Consegne»: i task del brief da approvare, poi quelli approvati negli ultimi 60 giorni. */
export function consegneDelCliente(tasks: readonly (Task & { id: string })[], briefTitles: Record<string, string>, now: Date): ConsegnaItem[] {
    const limite = now.getTime() - 60 * 86_400_000;
    return tasks
        .filter((t) => t.briefId && (t.status === 'In Approvazione Cliente' || (t.status === 'Approvato' && t.isPost === false && Date.parse(t.statusChangedAt || '') >= limite)))
        .map((t) => ({
            taskId: t.id,
            title: t.title,
            briefTitle: briefTitles[t.briefId!] || '',
            status: (t.status === 'In Approvazione Cliente' ? 'da-approvare' : 'approvata') as ConsegnaItem['status'],
            sentAt: t.deliverySentAt || t.statusChangedAt || null,
            files: filesOf(t.attachments),
        }))
        .sort((a, b) => (a.status === b.status ? String(b.sentAt).localeCompare(String(a.sentAt)) : a.status === 'da-approvare' ? -1 : 1));
}

/** La mail «è pronto» per il cliente. In prova (`prova`) dice a chi l'ha approvata cosa arriverebbe al cliente. */
export function consegnaEmail(opts: { taskTitle: string; briefTitle: string; clientName: string; link: string; files: { name: string; url: string }[]; prova?: { destinatari: string[] } }): { subject: string; html: string } {
    const { taskTitle, briefTitle, clientName, link, files, prova } = opts;
    const subject = `${prova ? '[Prova] ' : ''}È pronto: ${taskTitle}`;
    const fileList = files.length
        ? `<ul style="padding-left:18px;margin:12px 0">${files.map((f) => `<li style="margin:4px 0"><a href="${escapeHtml(f.url)}" style="color:#8A6A00">${escapeHtml(f.name)}</a></li>`).join('')}</ul>`
        : '';
    const banner = prova
        ? `<div style="background:#FFF6D6;border:1px solid #F2DFA0;border-radius:12px;padding:12px 16px;margin-bottom:16px;font-size:13px;color:#5C4700">Prova: il cliente non riceve ancora questa mail. Quando le consegne saranno attive arriverà a ${escapeHtml(prova.destinatari.join(', ') || 'nessuno: il cliente non ha un indirizzo')}.</div>`
        : '';
    const html = `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;color:#0F0F0D;font-size:15px;line-height:1.55">
${banner}<p>Ciao,</p>
<p>è pronto <strong>${escapeHtml(taskTitle)}</strong>${briefTitle ? `, per la richiesta «${escapeHtml(briefTitle)}»` : ''}.</p>
${fileList}<p>Lo trovi nell'area clienti di ${escapeHtml(clientName)}, in «Consegne»: puoi approvarlo o chiederci delle modifiche.</p>
<p style="margin:24px 0"><a href="${escapeHtml(link)}" style="background:#FFD21F;color:#0F0F0D;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:999px;display:inline-block">Apri le consegne</a></p>
<p style="color:#77746B;font-size:13px">W[r]Digital</p></div>`;
    return { subject, html };
}
