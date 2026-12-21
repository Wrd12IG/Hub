// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { buildResetEmail, extractOobCode, hubResetLink, isEmail } from '@/lib/password-reset';

describe('reimpostazione password', () => {
    it('estrae il codice dal link di Firebase', () => {
        expect(extractOobCode('https://x.firebaseapp.com/__/auth/action?mode=resetPassword&oobCode=ABC-123_x&apiKey=k&lang=it')).toBe('ABC-123_x');
        expect(extractOobCode('https://x.firebaseapp.com/__/auth/action?mode=resetPassword')).toBeNull();
        expect(extractOobCode('non un link')).toBeNull();
    });
    it('costruisce il link verso la pagina del Hub', () => {
        expect(hubResetLink('https://hub.wrdigital.it/', 'a b')).toBe('https://hub.wrdigital.it/login/nuova-password?oobCode=a%20b');
    });
    it('la mail contiene il link e il nome, senza html iniettato', () => {
        const m = buildResetEmail('https://hub.wrdigital.it/login/nuova-password?oobCode=Z', '<b>JF</b>');
        expect(m.html).toContain('href="https://hub.wrdigital.it/login/nuova-password?oobCode=Z"');
        expect(m.html).toContain('&lt;b&gt;JF&lt;/b&gt;');
        expect(m.text).toContain('oobCode=Z');
    });
    it('valida le email', () => {
        expect(isEmail('jf@centrocarcazzaro.it')).toBe(true);
        expect(isEmail('jf@')).toBe(false);
    });
});
