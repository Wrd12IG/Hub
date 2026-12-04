/**
 * lib/client-color.ts
 *
 * Il colore di un cliente, per la riga colorata a sinistra delle schede: quello scelto nella scheda cliente
 * (client.color) se c'è, altrimenti uno fisso ricavato dall'id, così lo stesso cliente ha sempre lo stesso colore.
 * La tavolozza evita il rosso puro, che nella lavagna vuol dire «in ritardo».
 */

export const CLIENT_PALETTE = [
    '#2E63E8', '#0E8A7E', '#7B4FE0', '#E0A100', '#1F8A5B', '#D63384',
    '#F97316', '#0891B2', '#4F46E5', '#65A30D', '#A16207', '#64748B',
];

const HEX = /^#[0-9a-f]{6}$/i;

export function clientColor(client: { id: string; color?: string | null } | null | undefined): string | undefined {
    if (!client) return undefined;
    if (client.color && HEX.test(client.color.trim())) return client.color.trim();
    let h = 0;
    for (let i = 0; i < client.id.length; i++) h = (h * 31 + client.id.charCodeAt(i)) >>> 0;
    return CLIENT_PALETTE[h % CLIENT_PALETTE.length];
}
