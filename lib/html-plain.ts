/**
 * Testo semplice da una descrizione salvata come HTML (editor dei task, import, mail): a capo dove finiscono paragrafi e
 * righe, niente tag, e le entità tornate caratteri («--&gt;» → «-->», «&amp;» → «&»). Alcune descrizioni sono codificate
 * due volte («&amp;gt;»): si decodifica finché cambia qualcosa (al massimo 3 giri). Pura, così si testa.
 */
const NAMED: Record<string, string> = {
    amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', egrave: 'è', eacute: 'é', agrave: 'à', ograve: 'ò',
    ugrave: 'ù', igrave: 'ì', Egrave: 'È', Eacute: 'É', Agrave: 'À', euro: '€', hellip: '…', laquo: '«', raquo: '»',
    rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', ndash: '–', mdash: '—', middot: '·', deg: '°', copy: '©', reg: '®',
};

export function decodeEntities(s: string): string {
    let out = s;
    for (let i = 0; i < 3; i++) {
        const next = out.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, code: string) => {
            if (code[0] === '#') {
                const n = code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
                return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
            }
            return NAMED[code] ?? NAMED[code.toLowerCase()] ?? m;
        });
        if (next === out) break;
        out = next;
    }
    return out;
}

export function htmlToPlain(html: string | null | undefined): string {
    if (!html) return '';
    const text = html
        .replace(/<\s*br\s*\/?>/gi, '\n')
        .replace(/<\/\s*(p|div|li|h[1-6]|tr|blockquote)\s*>/gi, '\n')
        .replace(/<\s*(ul|ol)[^>]*>/gi, '\n')
        .replace(/<\s*li[^>]*>/gi, '• ')
        .replace(/<[^>]+>/g, '');
    return decodeEntities(text)
        .replace(/ /g, ' ')
        .replace(/[ \t]+\n/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

/** Vero se il testo contiene tag HTML (descrizione scritta con l'editor) e non solo testo. */
export function looksLikeHtml(s: string | null | undefined): boolean {
    return !!s && /<\s*(p|br|ul|ol|li|strong|b|em|i|u|s|a|h[1-6]|blockquote|code|pre|div|span)\b[^>]*>/i.test(s);
}

/** Testo semplice → HTML con gli a capo (i caratteri speciali escapati), per mostrarlo come l'HTML dell'editor. */
export function textToHtml(s: string | null | undefined): string {
    if (!s) return '';
    const esc = s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    return esc.split(/\n{2,}/).map((para) => `<p>${para.replace(/\n/g, '<br>')}</p>`).join('');
}
