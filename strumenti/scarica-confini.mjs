// Confini comunali da OpenStreetMap (ODbL).
import fs from 'node:fs';
const nomi = ['Pisa','San Giuliano Terme','Vecchiano','Cascina','Calci','Vicopisano','Buti','Calcinaia','Pontedera','Fauglia','Crespina Lorenzana'];
const out = [];
for (const n of nomi) {
  const u = `https://nominatim.openstreetmap.org/search?format=jsonv2&city=${encodeURIComponent(n)}&county=Pisa&country=Italia&polygon_geojson=1&polygon_threshold=0.0004&limit=5`;
  const r = await (await fetch(u, { headers: { 'User-Agent': 'family-map-game-build/1.0' } })).json();
  const x = r.find(x => x.category === 'boundary' && /Polygon/.test(x.geojson?.type));
  if (!x) { console.log('MANCA', n); continue; }
  const poli = x.geojson.type === 'Polygon' ? [x.geojson.coordinates] : x.geojson.coordinates;
  out.push({ nome: n, centro: [+x.lat, +x.lon], poli: poli.map(p => p[0].map(c => c.map(v => +v.toFixed(5)))) });
  console.log(n, x.display_name, x.lat, x.lon, poli.map(p => p[0].length).join());
  await new Promise(s => setTimeout(s, 1200));
}
fs.writeFileSync('dati/comuni.json', JSON.stringify(out));
