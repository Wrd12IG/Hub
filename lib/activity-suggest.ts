/**
 * Tipi di attività da suggerire nel form del task, a partire dal titolo che si sta scrivendo e dai task già fatti.
 * Un tipo sale se: il suo nome contiene parole del titolo; task con titolo simile (parole in comune) l'hanno usato,
 * soprattutto per lo stesso cliente; è molto usato per quel cliente. Pura, così si testa.
 */
const STOP = new Set(['per', 'con', 'del', 'della', 'delle', 'dei', 'degli', 'nel', 'nella', 'sul', 'sulla', 'una', 'uno', 'gli', 'le', 'la', 'il', 'lo', 'di', 'da', 'in', 'su', 'e', 'ed', 'a', 'al', 'alla', 'ai', 'agli', 'the', 'and', 'nuovo', 'nuova', 'mese']);

export function paroleDi(s: string | null | undefined): string[] {
    return (s ?? '')
        .toLowerCase()
        .normalize('NFD').replace(/[̀-ͯ]/g, '')
        .replace(/[^a-z0-9]+/g, ' ')
        .split(' ')
        .filter((w) => w.length >= 3 && !STOP.has(w) && !/^\d+$/.test(w));
}

type TaskLike = { title?: string | null; activityType?: string | null; clientId?: string | null };

export function suggestActivities(opts: { title: string; clientId?: string | null; tasks: readonly TaskLike[]; available: readonly string[]; max?: number }): string[] {
    const { title, clientId, tasks, available } = opts;
    const max = opts.max ?? 3;
    const allowed = new Set(available);
    const words = new Set(paroleDi(title));
    const score = new Map<string, number>();
    const add = (name: string | null | undefined, v: number) => {
        if (!name || !allowed.has(name) || v <= 0) return;
        score.set(name, (score.get(name) ?? 0) + v);
    };

    if (words.size) {
        for (const name of available) {
            const nw = paroleDi(name);
            const hit = nw.filter((w) => Array.from(words).some((t) => t.startsWith(w.slice(0, 5)) || w.startsWith(t.slice(0, 5)))).length;
            add(name, hit * 4);
        }
        for (const t of tasks) {
            if (!t.activityType) continue;
            const tw = paroleDi(t.title);
            if (!tw.length) continue;
            const common = tw.filter((w) => words.has(w)).length;
            if (!common) continue;
            add(t.activityType, (common / Math.max(tw.length, words.size)) * (t.clientId && t.clientId === clientId ? 3 : 1.5));
        }
    }
    // Senza titolo (o in aggiunta, con poco peso): i tipi più usati per questo cliente
    if (clientId) {
        const perCliente = tasks.filter((t) => t.clientId === clientId && t.activityType);
        const tot = perCliente.length || 1;
        for (const t of perCliente) add(t.activityType, (words.size ? 0.5 : 2) / tot);
    }
    return Array.from(score.entries())
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'it'))
        .slice(0, max)
        .map(([n]) => n);
}
