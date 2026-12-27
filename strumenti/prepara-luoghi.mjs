// Dall'indice grezzo ai soli panorami a 360° in cui si può camminare.
import fs from 'node:fs';
import { comuneDi, distanza } from '../geo.mjs';
const leggi = f => JSON.parse(fs.readFileSync('dati/' + f)), comuni = leggi('comuni.json');
// La fotocamera era montata di lato sull'auto: il centro della foto guarda 90° a destra della marcia
// dichiarata. Verificato con la posizione del sole in 15 foto di percorsi diversi.
const MONTAGGIO = 90, MINIMO = 40;
const pp = [];
for (const f of leggi('indice-grezzo.json')) {
  if (f.fov !== 360 || f.stato !== 'ready' || new URL(f.sd).host !== 'panoramax.openstreetmap.fr') continue;
  const c = comuneDi(f.lat, f.lon, comuni); if (c) pp.push({ id: f.id, lat: +f.lat.toFixed(6), lon: +f.lon.toFixed(6), az: (Math.round(f.az) + MONTAGGIO) % 360, c: c.nome, aut: f.aut, data: f.data });
}
// Si tengono i punti collegati ad almeno altri 39: niente vicoli ciechi di pochi passi.
const L = 0.0004, g = new Map(), k = p => [Math.floor(p.lat / L), Math.floor(p.lon / L)];
pp.forEach((p, i) => { const q = k(p).join(); g.has(q) ? g.get(q).push(i) : g.set(q, [i]); });
const gruppo = new Int32Array(pp.length).fill(-1), conta = [];
pp.forEach((_, i) => {
  if (gruppo[i] >= 0) return; const n = conta.length, pila = [i]; gruppo[i] = n; let c = 0;
  while (pila.length) { const p = pp[pila.pop()], [y, x] = k(p); c++; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const j of g.get([y + a, x + b].join()) || []) if (gruppo[j] < 0 && distanza(p.lat, p.lon, pp[j].lat, pp[j].lon) <= 32) { gruppo[j] = n; pila.push(j); } }
  conta.push(c);
});
const buoni = pp.filter((_, i) => conta[gruppo[i]] >= MINIMO);
fs.writeFileSync('dati/luoghi.json', JSON.stringify(buoni));
const n = {}; for (const l of buoni) n[l.c] = (n[l.c] || 0) + 1; console.log(n, 'scartati', pp.length - buoni.length);
