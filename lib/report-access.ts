/**
 * lib/report-access.ts
 *
 * Chi vede i report dei clienti (Andamento clienti, i numeri nella scheda cliente). Pura.
 *  - Amministratore: tutti i clienti.
 *  - Account (mansione): solo i clienti che segue (responsabile, social manager o PM di backup).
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

/** Graphic designer e Content creator: niente report, nemmeno «Ore e team». */
export function hidesReports(user: { mansione?: unknown } | null | undefined): boolean {
    const m = mansioneOf(user);
    return m === 'Graphic designer' || m === 'Content creator';
}

export function isReportPath(pathname: string): boolean {
    return REPORT_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/** Il cliente è tra quelli che la persona segue? */
export function followsClient(client: { managedBy?: string[]; socialManagerId?: string | null; backupManagerId?: string | null }, userId: string): boolean {
    return (client.managedBy ?? []).includes(userId) || client.socialManagerId === userId || client.backupManagerId === userId;
}
