/**
 * lib/dealer-kpi/firestore-store.ts
 *
 * Archivio Firestore (Admin SDK, solo server):
 *  - clients/{id}/private/dealerSheet : collegamento allo Sheet e stato dell'ultima sincronizzazione
 *  - clients/{id}/dealerKpi/{AAAA-MM} : i dati di un mese (voci e totali)
 */
import { adminDb } from '@/lib/firebase-admin';
import type { CampaignRow, DealerStore, MonthDoc, SheetConfig, SyncStatus } from './sync';

const cfgRef = (clientId: string) => adminDb.collection('clients').doc(clientId).collection('private').doc('dealerSheet');
const monthsCol = (clientId: string) => adminDb.collection('clients').doc(clientId).collection('dealerKpi');

export const firestoreDealerStore: DealerStore = {
    async getConfig(clientId) {
        const s = await cfgRef(clientId).get();
        if (!s.exists) return null;
        const d = s.data() as SheetConfig & { status?: SyncStatus };
        return { spreadsheetId: d.spreadsheetId, tab: d.tab || 'Dati', status: d.status };
    },
    async saveStatus(clientId, status) {
        await cfgRef(clientId).set({ status }, { merge: true });
    },
    async replaceMonths(clientId, months: MonthDoc[]) {
        const keep = new Set(months.map((m) => m.month));
        const existing = await monthsCol(clientId).get();
        // I mesi importati da file (CSV del gestionale) non sono dello Sheet: lo Sheet non li cancella né li sovrascrive
        const imported = new Set(existing.docs.filter((d) => d.get('origin') === 'import').map((d) => d.id));
        const batch = adminDb.batch();
        for (const d of existing.docs) if (!keep.has(d.id) && !imported.has(d.id)) batch.delete(d.ref);
        for (const m of months) if (!imported.has(m.month)) batch.set(monthsCol(clientId).doc(m.month), JSON.parse(JSON.stringify(m)));
        await batch.commit();
    },
};

/** Salva i mesi importati da file: sostituiscono quello che c'era per quei mesi (anche se veniva dallo Sheet). */
export async function saveImportedMonths(clientId: string, months: MonthDoc[]): Promise<void> {
    const batch = adminDb.batch();
    for (const m of months) batch.set(monthsCol(clientId).doc(m.month), JSON.parse(JSON.stringify({ ...m, origin: 'import' })));
    await batch.commit();
}

/** Il dettaglio per campagna dei mesi importati che lo hanno. */
export async function loadCampaigns(clientId: string): Promise<Record<string, CampaignRow[]>> {
    const snap = await monthsCol(clientId).where('origin', '==', 'import').get();
    const out: Record<string, CampaignRow[]> = {};
    for (const d of snap.docs) { const c = d.get('campaigns'); if (Array.isArray(c) && c.length) out[d.id] = c as CampaignRow[]; }
    return out;
}

export async function saveSheetConfig(clientId: string, cfg: SheetConfig): Promise<void> {
    await cfgRef(clientId).set({ spreadsheetId: cfg.spreadsheetId, tab: cfg.tab, status: null });
}
export async function removeSheetConfig(clientId: string): Promise<void> {
    await cfgRef(clientId).delete();
}
export async function loadMonthTotals(clientId: string) {
    const snap = await monthsCol(clientId).get();
    return snap.docs.map((d) => d.data().totals).filter(Boolean).sort((a, b) => String(a.month).localeCompare(String(b.month)));
}
