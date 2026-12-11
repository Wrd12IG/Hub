import { describe, expect, it } from 'vitest';
import { decodeEntities, htmlToPlain, looksLikeHtml, textToHtml } from '@/lib/html-plain';

describe('html-plain', () => {
    it('le entità tornano caratteri, anche se codificate due volte', () => {
        expect(decodeEntities('MONTAGNA --&gt; CHIUSO')).toBe('MONTAGNA --> CHIUSO');
        expect(decodeEntities('A &amp;gt; B')).toBe('A > B');
        expect(decodeEntities('perch&#232; &euro; 5 &#x2192;')).toBe('perchè € 5 →');
        expect(decodeEntities('&nonesiste;')).toBe('&nonesiste;');
    });
    it('paragrafi e a capo, niente tag', () => {
        expect(htmlToPlain('<p>IG, IGS carosello</p><p>DELEBIO --&gt; CHIUSO 24</p>')).toBe('IG, IGS carosello\nDELEBIO --> CHIUSO 24');
        expect(htmlToPlain('riga 1<br>riga&nbsp;2<ul><li>uno</li><li>due</li></ul>')).toBe('riga 1\nriga 2\n• uno\n• due');
        expect(htmlToPlain(undefined)).toBe('');
    });
});

describe('html o testo', () => {
    it('riconosce l\'HTML dell\'editor', () => {
        expect(looksLikeHtml('<p><strong>ciao</strong></p>')).toBe(true);
        expect(looksLikeHtml('A --> B e 3 < 5')).toBe(false);
    });
    it('il testo semplice diventa paragrafi con gli a capo, escapato', () => {
        expect(textToHtml('uno\ndue\n\ntre <b>')).toBe('<p>uno<br>due</p><p>tre &lt;b&gt;</p>');
    });
});
