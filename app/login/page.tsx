'use client';

import { sendPasswordResetEmail } from 'firebase/auth';
import { auth } from '@/lib/firebase';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useLayoutData } from '@/app/(app)/layout-context';
import { useToast } from '@/hooks/use-toast';
import './login.css';

export default function LoginPage() {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [resetInviato, setResetInviato] = useState(false);
    const [resetInCorso, setResetInCorso] = useState(false);
    const [isLoading, setIsLoading] = useState(false);
    const router = useRouter();
    const { handleLogin } = useLayoutData();
    const { toast } = useToast();

    const onRecuperaPassword = async () => {
        const indirizzo = email.trim();
        if (!indirizzo) {
            toast({ title: 'Manca l\'email', description: 'Scrivi il tuo indirizzo qui sopra, poi premi di nuovo.', variant: 'destructive' });
            return;
        }
        setResetInCorso(true);
        try {
            await sendPasswordResetEmail(auth, indirizzo);
            // Nessuna distinzione fra email esistente e inesistente: dire "questo
            // indirizzo non esiste" permetterebbe a chiunque di scoprire chi ha
            // un account. Il messaggio e' lo stesso in entrambi i casi.
            setResetInviato(true);
        } catch (error: any) {
            if (error?.code === 'auth/invalid-email') {
                toast({ title: 'Email non valida', description: "Controlla l'indirizzo e riprova.", variant: 'destructive' });
            } else if (error?.code === 'auth/too-many-requests') {
                toast({ title: 'Troppi tentativi', description: 'Aspetta qualche minuto e riprova.', variant: 'destructive' });
            } else {
                // Anche su utente inesistente Firebase puo' rispondere con un
                // errore: lo trattiamo come successo, per non rivelare nulla.
                setResetInviato(true);
            }
        } finally {
            setResetInCorso(false);
        }
    };

    const onSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setIsLoading(true);

        try {
            const result = await handleLogin(email, password);

            if (result.success) {
                toast({
                    title: "Login effettuato",
                    description: "Benvenuto in W[r]Digital Hub!",
                });
                router.push('/oggi');
            } else {
                toast({
                    title: "Errore di accesso",
                    description: result.error || "Credenziali non valide",
                    variant: "destructive",
                });
            }
        } catch (error) {
            toast({
                title: "Errore",
                description: "Si è verificato un errore imprevisto.",
                variant: "destructive",
            });
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <div className="lg-page">
            <span className="lg-mark" aria-hidden="true">[r]</span>
            <header className="lg-top">
                <a className="lg-logo" href="https://www.wrdigital.it">W<b>[r]</b>Digital</a>
                <a className="lg-back" href="https://www.wrdigital.it">← <span>Torna al </span>sito</a>
            </header>

            <main className="lg-main">
                <section>
                    <p className="lg-eyebrow">Area clienti · W[r]Digital Hub</p>
                    <h1 className="lg-title">Bentornato<span className="lg-y">.</span></h1>
                    <p className="lg-lead">Report, campagne, contenuti e richieste del tuo progetto, tutto in un posto e sempre aggiornato.</p>
                    <ul className="lg-list">
                        <li><i>01</i><b>Report</b><span>I numeri di sito, social e campagne, chiari.</span></li>
                        <li><i>02</i><b>Contenuti</b><span>Post e articoli da vedere e approvare.</span></li>
                        <li><i>03</i><b>Richieste</b><span>Scrivici e segui lo stato dei lavori.</span></li>
                    </ul>
                </section>

                <section className="lg-card" aria-label="Accedi">
                    <h2>Accedi</h2>
                    <p className="lg-sub">Inserisci le tue credenziali per entrare.</p>
                    <form onSubmit={onSubmit}>
                        <label className="lg-field" htmlFor="email">
                            <span className="lg-label">Email</span>
                            <input
                                className="lg-input"
                                id="email"
                                type="email"
                                autoComplete="email"
                                placeholder="nome@azienda.it"
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                required
                                disabled={isLoading}
                            />
                        </label>
                        <div className="lg-field">
                            <span className="lg-label">
                                <label htmlFor="password">Password</label>
                                <button
                                    type="button"
                                    onClick={onRecuperaPassword}
                                    disabled={resetInCorso || isLoading}
                                    className="lg-link"
                                >
                                    {resetInCorso ? 'Invio…' : 'Password dimenticata?'}
                                </button>
                            </span>
                            <input
                                className="lg-input"
                                id="password"
                                type="password"
                                autoComplete="current-password"
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                required
                                disabled={isLoading}
                            />
                        </div>
                        {resetInviato && (
                            <p className="lg-note">
                                Se quell&apos;indirizzo ha un account, ti abbiamo inviato il link per reimpostare la password. Controlla anche la posta indesiderata.
                            </p>
                        )}

                        <button type="submit" className="lg-btn" disabled={isLoading}>
                            {isLoading ? 'Accesso in corso…' : <>Accedi <span aria-hidden="true">→</span></>}
                        </button>
                    </form>
                    <p className="lg-help">
                        Problemi di accesso? Scrivici a <a href="mailto:info@wrdigital.it">info@wrdigital.it</a>
                    </p>
                </section>
            </main>

            <footer className="lg-foot">
                <span>WRDigital S.r.l. · Nova Milanese (MB)</span>
                <span>Accesso riservato</span>
            </footer>
        </div>
    );
}
