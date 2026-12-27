// Scarica da Panoramax l'indice (non le immagini) delle foto stradali nella zona di Pisa.
import fs from 'node:fs';
const ZONA = [10.24, 43.60, 10.66, 43.84];
const foto = new Map();
const coda = [];
const N = 12;
for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
  const dx = (ZONA[2] - ZONA[0]) / N, dy = (ZONA[3] - ZONA[1]) / N;
  coda.push([ZONA[0] + i * dx, ZONA[1] + j * dy, ZONA[0] + (i + 1) * dx, ZONA[1] + (j + 1) * dy]);
}
let errori = 0, richieste = 0;
async function cerca(b) {
  for (let t = 0; t < 7; t++) {
    try {
      const r = await fetch(`https://api.panoramax.xyz/api/search?bbox=${b.map(x => x.toFixed(6)).join(',')}&limit=1000`);
      if (!r.ok) throw new Error(r.status);
      richieste++;
      return (await r.json()).features;
    } catch (e) { await new Promise(s => setTimeout(s, 1500 * (t + 1))); }
  }
  errori++; return [];
}
await Promise.all(Array.from({ length: 2 }, async () => {
  while (coda.length) {
    const b = coda.pop(), fs_ = await cerca(b);
    if (fs_.length >= 1000 && b[2] - b[0] > 0.0008) {
      const mx = (b[0] + b[2]) / 2, my = (b[1] + b[3]) / 2;
      coda.push([b[0], b[1], mx, my], [mx, b[1], b[2], my], [b[0], my, mx, b[3]], [mx, my, b[2], b[3]]);
      continue;
    }
    for (const f of fs_) {
      const p = f.properties, l = r => f.links.find(x => x.rel === r)?.id;
      foto.set(f.id, {
        id: f.id, s: f.collection, lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1],
        az: p['view:azimuth'] ?? 0, fov: p['pers:interior_orientation']?.field_of_view ?? null,
        prev: l('prev'), next: l('next'), sd: f.assets.sd?.href, hd: f.assets.hd?.href,
        lic: p.license, aut: p['geovisio:producer'] || f.providers?.at(-1)?.name || '', data: (p.datetime || '').slice(0, 10),
        stato: p['geovisio:status']
      });
    }
  }
}));
fs.writeFileSync('dati/indice-grezzo.json', JSON.stringify([...foto.values()]));
console.log({ foto: foto.size, a360: [...foto.values()].filter(f => f.fov === 360).length, richieste, errori });
