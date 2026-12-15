/**
 * lib/report-access.ts
 *
 * Chi vede i report dei clienti (Andamento clienti, i numeri nella scheda cliente). Pura.
 *  - Amministratore: tutti i clienti.
 *  - Account (mansione): solo i clienti di cui è referente (responsabile o social manager; il backup no), in Andamento
 *    clienti, KPI per profilo e KPI concessionari.
 *  - Graphic designer e Content creator: nessun report.
 *  - Chiunque altro: nessun report (com'era prima: pagine riservate agli amministratori).
 */
import { isAdminUser } from './roles';
import { mansioneOf } from './mansioni';

export type ReportScope = 'all' | 'mine' | 'none';

export function reportScope(user: { role?: string; status?: string; mansione?: unknown; extraRoles?: string[] } | null | undefined): ReportScope {
    if (!user || user.status === 'Inattivo') return 'none';
    if (isAdminUser(user as any)) return 'all';
    return mansioneOf(user) === 'Account' ? 'mine' : 'none';
}

/** Le pagine dei report: chi ha scope «none» e non è amministratore non ci entra (e non le vede nel menu). */
export const REPORT_PATHS = ['/reports', '/analytics', '/andamento-clienti', '/kpi-profili', '/kpi-concessionari', '/admin/report-mensile', '/site-monitor', '/outreach'];

/** Le Account (non amministratori) non vedono «Ore e team»: nei report hanno solo i KPI dei loro clienti. */
export function hidesTimeReport(user: { role?: string; mansione?: unknown; extraRoles?: string[] } | null | undefined): boolean {
    return !!user && !isAdminUser(user as any) && mansioneOf(user) === 'Account';
}

/** Graphic designer e Content creator: niente report, nemmeno «Ore e team». */
export function hidesReports(user: { mansione?: unknown } | null | undefined): boolean {
    const m = mansioneOf(user);
    return m === 'Graphic designer' || m === 'Content creator';
}

export function isReportPath(pathname: string): boolean {
    return REPORT_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/** La persona è referente del cliente (responsabile o social manager)? Il PM di backup non conta. */
export function followsClient(client: { managedBy?: string[]; socialManagerId?: string | null; backupManagerId?: string | null }, userId: string): boolean {
    return (client.managedBy ?? []).includes(userId) || client.socialManagerId === userId;
}
