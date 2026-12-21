/**
 * Reimpostazione della password con una pagina del Hub.
 *
 * Il link standard di Firebase porta a una pagina che consuma il codice appena si apre: gli antivirus delle caselle aziendali
 * (Microsoft Safe Links e simili) aprono il link prima della persona e lei si ritrova «richiesta scaduta o già usata».
 * Qui il codice viaggia verso /login/nuova-password, che lo controlla soltanto (verifyPasswordResetCode non lo consuma) e lo
 * usa solo quando la persona scrive la nuova password e preme «Salva».
 */

export const RESET_PATH = '/login/nuova-password';

/** Il codice (`oobCode`) dentro il link generato da Firebase, o null se manca. */
export function extractOobCode(firebaseLink: string): string | null {
    try {
        const code = new URL(firebaseLink).searchParams.get('oobCode');
        return code && code.trim() ? code.trim() : null;
    } catch {
        return null;
    }
}

export function hubResetLink(origin: string, oobCode: string): string {
    return `${origin.replace(/\/+$/, '')}${RESET_PATH}?oobCode=${encodeURIComponent(oobCode)}`;
}

export const isEmail = (s: string) => /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]{2,}$/.test(s);

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));

export function buildResetEmail(link: string, name?: string): { subject: string; html: string; text: string } {
    const hello = name && name.trim() ? `Ciao ${name.trim()},` : 'Ciao,';
    const subject = 'Imposta la nuova password del W[r]Digital Hub';
    const text = [
        hello,
        '',
        'hai chiesto di reimpostare la password del W[r]Digital Hub. Apri questo link e scegli la nuova password:',
        link,
        '',
        'Il link vale un\'ora e si usa una volta sola. Se non sei stato tu, ignora questa email: la password resta quella di prima.',
        '',
        'W[r]Digital',
    ].join('\n');
    const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#0F0F0D;max-width:520px">
<p>${esc(hello)}</p>
<p>hai chiesto di reimpostare la password del W[r]Digital Hub. Premi il pulsante e scegli la nuova password.</p>
<p style="margin:24px 0"><a href="${esc(link)}" style="background:#FFD21F;color:#0F0F0D;text-decoration:none;font-weight:bold;padding:12px 20px;border-radius:8px;display:inline-block">Imposta la nuova password</a></p>
<p style="font-size:13px;color:#5A5850">Se il pulsante non funziona, copia questo indirizzo nel browser:<br><a href="${esc(link)}" style="color:#5A5850">${esc(link)}</a></p>
<p style="font-size:13px;color:#5A5850">Il link vale un'ora e si usa una volta sola. Se non sei stato tu, ignora questa email: la password resta quella di prima.</p>
<p>W[r]Digital</p>
</div>`;
    return { subject, html, text };
}
