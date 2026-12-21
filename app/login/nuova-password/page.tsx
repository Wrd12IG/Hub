'use client';

import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { confirmPasswordReset, verifyPasswordResetCode } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import '../login.css';

/**
 * Pagina del link «imposta la nuova password». All'apertura il codice si controlla soltanto (verifyPasswordResetCode non lo
 * consuma): così un antivirus che apre il link prima della persona non lo brucia. Si usa solo premendo «Salva».
 */
type Stato = 'controllo' | 'pronto' | 'scaduto' | 'salvata';

function NuovaPassword() {
    const params = useSearchParams();
    const code = params.get('oobCode') ?? '';
    const [stato, setStato] = useState<Stato>('controllo');
    const [email, setEmail] = useState('');
    const [pw, setPw] = useState('');
    const [pw2, setPw2] = useState('');
    const [errore, setErrore] = useState('');
    const [salvo, setSalvo] = useState(false);

    useEffect(() => {
        if (!code) { setStato('scaduto'); return; }
        verifyPasswordResetCode(auth, code).then((e) => { setEmail(e); setStato('pronto'); }).catch(() => setStato('scaduto'));
    }, [code]);

    const salva = async (e: React.FormEvent) => {
        e.preventDefault();
        setErrore('');
        if (pw.length < 6) { setErrore('La password deve avere almeno 6 caratteri.'); return; }
        if (pw !== pw2) { setErrore('Le due password non coincidono.'); return; }
        setSalvo(true);
        try {
            await confirmPasswordReset(auth, code, pw);
            setStato('salvata');
        } catch (err: any) {
            const c = String(err?.code ?? '');
            if (c.includes('weak-password')) setErrore('Password troppo debole: usane una più lunga.');
            else if (c.includes('expired') || c.includes('invalid-action-code')) setStato('scaduto');
            else setErrore('Salvataggio non riuscito. Riprova fra un momento.');
        } finally {
            setSalvo(false);
        }
    };

    return (
        <section className="lg-card" aria-label="Nuova password">
            {stato === 'controllo' && <p className="lg-sub">Controllo il link…</p>}
            {stato === 'scaduto' && (
                <>
                    <h2>Link non più valido</h2>
                    <p className="lg-sub">Il link è scaduto (vale un&apos;ora) oppure è già stato usato. Torna all&apos;accesso, scrivi la tua email e premi «Password dimenticata?» per riceverne uno nuovo. Usa sempre l&apos;ultima email arrivata.</p>
                    <a className="lg-btn" href="/login">Torna all&apos;accesso</a>
                </>
            )}
            {stato === 'salvata' && (
                <>
                    <h2>Password salvata</h2>
                    <p className="lg-sub">Ora puoi entrare con {email || 'la tua email'} e la nuova password.</p>
                    <a className="lg-btn" href="/login">Vai all&apos;accesso</a>
                </>
            )}
            {stato === 'pronto' && (
                <>
                    <h2>Nuova password</h2>
                    <p className="lg-sub">Scegli la nuova password per {email}.</p>
                    <form onSubmit={salva}>
                        <label className="lg-field" htmlFor="pw">
                            <span className="lg-label">Nuova password</span>
                            <input className="lg-input" id="pw" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} required minLength={6} disabled={salvo} />
                        </label>
                        <label className="lg-field" htmlFor="pw2">
                            <span className="lg-label">Ripeti la password</span>
                            <input className="lg-input" id="pw2" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} required minLength={6} disabled={salvo} />
                        </label>
                        {errore && <p className="lg-note" role="alert">{errore}</p>}
                        <button type="submit" className="lg-btn" disabled={salvo}>{salvo ? 'Salvo…' : 'Salva la password'}</button>
                    </form>
                </>
            )}
        </section>
    );
}

export default function NuovaPasswordPage() {
    return (
        <div className="lg-page">
            <span className="lg-mark" aria-hidden="true">[r]</span>
            <header className="lg-top">
                <a className="lg-logo" href="https://www.wrdigital.it">W<b>[r]</b>Digital</a>
                <a className="lg-back" href="/login">← <span>Torna all&apos;</span>accesso</a>
            </header>
            <main className="lg-main">
                <section>
                    <p className="lg-eyebrow">Area clienti · W[r]Digital Hub</p>
                    <h1 className="lg-title">Nuova password<span className="lg-y">.</span></h1>
                </section>
                <Suspense fallback={<section className="lg-card"><p className="lg-sub">Controllo il link…</p></section>}>
                    <NuovaPassword />
                </Suspense>
            </main>
        </div>
    );
}
