'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/**
 * Disegna i figli direttamente in <body>. Serve alle finestre fatte a mano con `fixed inset-0`: dentro un contenitore
 * con un'animazione (transform) `fixed` si aggancia a quel contenitore invece che allo schermo, e la finestra scorre
 * con la pagina, resta tagliata e lo sfondo scuro copre solo un pezzo (così si «buggava» l'Audit SEO nella scheda).
 */
export function Portal({ children }: { children: ReactNode }) {
    const [mounted, setMounted] = useState(false);
    useEffect(() => setMounted(true), []);
    return mounted ? createPortal(children, document.body) : null;
}
