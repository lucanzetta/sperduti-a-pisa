// Sperduti a Pisa: server di gioco. Nessuna dipendenza, basta Node 20+.
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomBytes, randomInt } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { distanza, direzione, comuneDi, punti } from './geo.mjs';

const QUI = path.dirname(fileURLToPath(import.meta.url));
const PORTA = +(process.env.PORT || 4321);
const leggi = f => JSON.parse(fs.readFileSync(path.join(QUI, 'dati', f), 'utf8'));
const COMUNI = leggi('comuni.json');
// Il centro storico, grosso modo dentro le mura e fino alla stazione. Lo copre solo Street View.
const CENTRO = { nome: 'Pisa centro', centro: [43.7165, 10.4010], poli: [[[10.3915, 43.7243], [10.4000, 43.7247], [10.4085, 43.7232], [10.4118, 43.7165], [10.4098, 43.7118], [10.4035, 43.7092], [10.3960, 43.7090], [10.3918, 43.7125], [10.3905, 43.7175]]] };
const LUOGHI = leggi('luoghi.json');
const fileChiave = path.join(QUI, 'chiave-google.txt');
const CHIAVE = (process.env.GOOGLE_MAPS_KEY || (fs.existsSync(fileChiave) ? fs.readFileSync(fileChiave, 'utf8') : '')).trim();
const PROVA_GOOGLE = process.env.PROVA_GOOGLE === '1'; // solo sviluppo: Google senza chiave
const COLORI = ['#e4572e', '#2e86ab', '#f2b134', '#7a5cc0', '#3f9b57', '#d1478f', '#13a89e', '#8a5a34', '#5b6c8f', '#a3b020'];
const MAX_GIOCATORI = COLORI.length, MAX_STANZE = 200;

/* ---------- indice spaziale dei panorami ---------- */
const LATO = 0.0004, griglia = new Map();
const cella = (la, lo) => Math.floor(la / LATO) + ',' + Math.floor(lo / LATO);
LUOGHI.forEach((l, i) => { const k = cella(l.lat, l.lon); griglia.has(k) ? griglia.get(k).push(i) : griglia.set(k, [i]); });

// Una freccia per direzione: il panorama più vicino a circa 12 m.
function vicini(i) {
  const l = LUOGHI[i];
  const cy = Math.floor(l.lat / LATO), cx = Math.floor(l.lon / LATO), trovati = [];
  for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) for (const j of griglia.get((cy + y) + ',' + (cx + x)) || []) {
    const v = LUOGHI[j], d = distanza(l.lat, l.lon, v.lat, v.lon);
    if (d >= 7 && d <= 32) trovati.push({ j, d, dir: direzione(l.lat, l.lon, v.lat, v.lon) });
  }
  trovati.sort((a, b) => Math.abs(a.d - 12) - Math.abs(b.d - 12));
  const scelti = [];
  for (const t of trovati) if (scelti.every(s => Math.abs((s.dir - t.dir + 540) % 360 - 180) > 50)) scelti.push(t);
  return scelti;
}

// Le strade fotografate fitte non devono uscire più spesso: si sorteggia prima un isolato, poi la foto.
const isolati = {};
LUOGHI.forEach((l, i) => { const k = Math.floor(l.lat / 0.003) + ',' + Math.floor(l.lon / 0.003), m = isolati[l.c] ??= new Map(); m.has(k) ? m.get(k).push(i) : m.set(k, [i]); });
const aCaso = a => a[randomInt(a.length)];
function sorteggia(zona, usati) {
  const altri = Object.keys(isolati).filter(c => c !== 'Pisa');
  for (let n = 0; n < 600; n++) {
    const c = zona === 'pisa' || randomInt(100) < 45 ? 'Pisa' : aCaso(altri), i = aCaso(aCaso([...isolati[c].values()])), l = LUOGHI[i];
    if (usati.every(u => distanza(LUOGHI[u].lat, LUOGHI[u].lon, l.lat, l.lon) >= (n < 300 ? 400 : 60)) && vicini(i).length) return i;
  }
  return randomInt(LUOGHI.length);
}
// Punti da proporre a Street View: metà attorno ai centri abitati, metà ovunque nel territorio.
function candidati(zona, quanti) {
  const cs = zona === 'centro' ? [CENTRO] : zona === 'pisa' ? COMUNI.filter(c => c.nome === 'Pisa') : COMUNI, out = [];
  while (out.length < quanti) {
    const c = zona === 'dintorni' && randomInt(100) < 35 ? COMUNI.find(c => c.nome === 'Pisa') : aCaso(cs);
    let lat, lon;
    if (zona !== 'centro' && randomInt(2)) {
      const r = (c.nome === 'Pisa' ? 0.018 : 0.010) * Math.sqrt(Math.random()), a = Math.random() * 2 * Math.PI;
      lat = c.centro[0] + r * Math.sin(a); lon = c.centro[1] + r * Math.cos(a) / 0.72;
    } else {
      const p = c.poli.flat(), x = p.map(v => v[0]), y = p.map(v => v[1]);
      lon = Math.min(...x) + Math.random() * (Math.max(...x) - Math.min(...x));
      lat = Math.min(...y) + Math.random() * (Math.max(...y) - Math.min(...y));
    }
    if (comuneDi(lat, lon, [c])) out.push([+lat.toFixed(6), +lon.toFixed(6)]);
  }
  return out;
}

/* ---------- stanze ---------- */
const stanze = new Map();
const id = n => randomBytes(n).toString('base64url');
function codiceNuovo() {
  const L = 'ABCDEFGHJKLMNPQRSTUVZ';
  for (;;) { const c = Array.from({ length: 4 }, () => L[randomInt(L.length)]).join(''); if (!stanze.has(c)) return c; }
}
const presenti = s => s.giocatori.filter(g => g.flussi.size);
// Nella partita singola gioca solo chi guida; gli altri guardano in diretta.
const guarda = (s, g) => s.opz.modo === 'uno' && g.id !== (s.attore ?? s.capo);
const totale = g => g.storico.reduce((a, r) => a + r.punti, 0);

function gettone(s, i) {
  let t = s.perIndice.get(i);
  if (!t) { t = id(12); s.perIndice.set(i, t); s.gettoni.set(t, i); }
  return t;
}
function crediti(l, svela) {
  return { fonte: 'Panoramax', aut: l.aut, lic: 'CC BY-SA 4.0', licUrl: 'https://creativecommons.org/licenses/by-sa/4.0/', ...(svela ? { pagina: `https://api.panoramax.xyz/#focus=pic&pic=${l.id}`, data: l.data } : {}) };
}
function vista(s, i) {
  const l = LUOGHI[i];
  return { gettone: gettone(s, i), tipo: 'pano', az: l.az, crediti: crediti(l), frecce: s.opz.muovi ? vicini(i).map(v => ({ dir: Math.round(v.dir), g: gettone(s, v.j) })) : [] };
}
function stato(s, io) {
  const r = s.round, svela = s.fase === 'risultato' || s.fase === 'finale';
  return {
    codice: s.codice, fase: s.fase, opz: s.opz, io: io.id, capo: s.capo, n: s.n, avviso: s.avviso,
    google: !!(CHIAVE || PROVA_GOOGLE),
    giocatori: s.giocatori.map(g => ({ id: g.id, nome: g.nome, colore: g.colore, online: g.flussi.size > 0, risposto: !!g.risposta, guarda: guarda(s, g), totale: totale(g), storico: svela ? g.storico : undefined })),
    restano: s.fase === 'gioco' && s.scade ? Math.max(0, s.scade - Date.now()) : null,
    vista: s.fase === 'gioco' && r ? (r.pano ? { tipo: 'google', pano: r.pano, inizio: s.n } : { ...vista(s, r.i), inizio: s.n }) : null,
    miaRisposta: io.risposta, miaBozza: io.bozza,
    candidati: s.fase === 'ricerca' && io.id === s.capo ? s.candidati : undefined,
    svelati: svela ? s.svelati : undefined
  };
}
function invia(s) {
  s.vivo = Date.now();
  for (const g of s.giocatori) { const m = `data: ${JSON.stringify(stato(s, g))}\n\n`; for (const f of g.flussi) f.write(m); }
}
function avviaRound(s) {
  s.n++; s.fase = 'gioco'; s.avviso = null; s.round = s.programma[s.n - 1];
  for (const g of s.giocatori) { g.risposta = null; g.bozza = null; }
  s.sguardo = null;
  clearTimeout(s.timer); s.scade = null;
  if (s.opz.tempo) { s.scade = Date.now() + s.opz.tempo * 1000 + 1500; s.timer = setTimeout(() => chiudiRound(s), s.opz.tempo * 1000 + 1500); }
  invia(s);
}
function chiudiRound(s) {
  if (s.fase !== 'gioco') return;
  clearTimeout(s.timer);
  const r = s.round, l = r.pano ? r : LUOGHI[r.i];
  for (const g of s.giocatori) {
    const p = g.risposta || g.bozza;
    const m = p ? distanza(l.lat, l.lon, p[0], p[1]) : null;
    g.storico[s.n - 1] = { p, metri: m === null ? null : Math.round(m), punti: m === null ? 0 : punti(m, s.opz.zona) };
  }
  s.svelati.push({ lat: l.lat, lon: l.lon, comune: comuneDi(l.lat, l.lon, COMUNI)?.nome || '', crediti: r.pano ? null : crediti(l, true) });
  s.fase = 'risultato'; invia(s);
}
function forseChiudi(s) { const p = presenti(s).filter(g => !guarda(s, g)); if (s.fase === 'gioco' && p.length && p.every(g => g.risposta)) chiudiRound(s); }
function mostraSguardo(s, soloA) {
  if (!s.sguardo || s.fase !== 'gioco') return; const m = `event: sguardo\ndata: ${JSON.stringify(s.sguardo)}\n\n`;
  if (soloA) return soloA.write(m); for (const g of s.giocatori) if (guarda(s, g)) for (const f of g.flussi) f.write(m);
}
function inizia(s) {
  s.attore = s.opz.modo === 'uno' ? s.capo : null;
  Object.assign(s, { n: 0, svelati: [], programma: [], gettoni: new Map(), perIndice: new Map(), avviso: null });
  for (const g of s.giocatori) g.storico = [];
  s.giocatori = s.giocatori.filter(g => g.flussi.size);
  if (s.opz.fonte === 'google') {
    s.fase = 'ricerca'; s.candidati = candidati(s.opz.zona, s.opz.round * 14);
    clearTimeout(s.timer);
    s.timer = setTimeout(() => { if (s.fase === 'ricerca') annullaRicerca(s); }, 45000);
    return invia(s);
  }
  const usati = [], visti = s.visti ??= []; // nella stessa stanza i luoghi non si ripetono da una partita all'altra
  for (let k = 0; k < s.opz.round; k++) { const i = sorteggia(s.opz.zona, [...visti, ...usati]); usati.push(i); s.programma.push({ i }); }
  s.visti = [...visti, ...usati].slice(-60);
  avviaRound(s);
}
function annullaRicerca(s) { clearTimeout(s.timer); s.fase = 'attesa'; s.avviso = 'Street View non ha risposto. Controlla la chiave Google oppure usa le foto libere.'; invia(s); }

class Errore extends Error { constructor(c, m) { super(m); this.codice = c; } }
const coordinate = p => {
  if (!Array.isArray(p) || p.length !== 2 || !p.every(Number.isFinite) || Math.abs(p[0]) > 90 || Math.abs(p[1]) > 180) throw new Errore(400, 'Punto non valido');
  return [+p[0].toFixed(6), +p[1].toFixed(6)];
};
const nomePulito = n => { const x = String(n ?? '').replace(/[\p{C}<>]/gu, '').trim().slice(0, 18); if (!x) throw new Errore(400, 'Scrivi il tuo nome'); return x; };
function entra(s, nome) {
  nome = nomePulito(nome);
  if (s.giocatori.length >= MAX_GIOCATORI) {
    const via = s.giocatori.findIndex(g => !g.flussi.size && s.fase === 'attesa');
    if (via < 0) throw new Errore(409, 'La stanza è piena'); s.giocatori.splice(via, 1);
  }
  if (s.giocatori.some(g => g.nome.toLowerCase() === nome.toLowerCase())) throw new Errore(409, 'Questo nome è già preso nella stanza');
  const g = { id: id(6), segreto: id(18), nome, colore: COLORI.find(c => !s.giocatori.some(g => g.colore === c)), flussi: new Set(), storico: [], risposta: null, bozza: null };
  // Chi arriva a partita iniziata parte da zero nei round già giocati.
  for (let k = 0; k < s.svelati.length; k++) g.storico.push({ p: null, metri: null, punti: 0 });
  s.giocatori.push(g); s.capo ??= g.id;
  return { codice: s.codice, segreto: g.segreto, id: g.id };
}
const scegli = (v, ammessi, prima) => ammessi.includes(v) ? v : prima;

const azioni = {
  crea(b) {
    if (stanze.size >= MAX_STANZE) throw new Errore(503, 'Troppe stanze aperte, riprova tra poco');
    nomePulito(b.nome);
    const s = { codice: codiceNuovo(), fase: 'attesa', capo: null, giocatori: [], n: 0, svelati: [], programma: [], gettoni: new Map(), perIndice: new Map(), vivo: Date.now(), opz: { modo: b.solo ? 'uno' : 'tutti', zona: CHIAVE ? 'centro' : 'pisa', round: 5, tempo: b.solo ? 0 : 120, muovi: true, fonte: CHIAVE ? 'google' : 'libere' } };
    stanze.set(s.codice, s); return entra(s, b.nome);
  },
  entra(b) {
    const s = stanze.get(String(b.codice || '').toUpperCase().trim()); if (!s) throw new Errore(404, 'Non esiste una stanza con questo codice');
    const r = entra(s, b.nome); invia(s); return r;
  }
};
const soloCapo = f => (s, g, b) => { if (s.capo !== g.id) throw new Errore(403, 'Può farlo solo chi guida la stanza'); return f(s, g, b); };
const inStanza = {
  opzioni: soloCapo((s, g, b) => {
    if (s.fase !== 'attesa') return;
    s.opz = { modo: scegli(b.modo, ['tutti', 'uno'], s.opz.modo), zona: scegli(b.zona, CHIAVE || PROVA_GOOGLE ? ['centro', 'pisa', 'dintorni'] : ['pisa', 'dintorni'], s.opz.zona), round: scegli(b.round, [3, 5, 10], s.opz.round), tempo: scegli(b.tempo, [0, 30, 60, 120, 180, 300], s.opz.tempo), muovi: typeof b.muovi === 'boolean' ? b.muovi : s.opz.muovi, fonte: scegli(b.fonte, CHIAVE || PROVA_GOOGLE ? ['libere', 'google'] : ['libere'], s.opz.fonte) };
    if (s.opz.zona === 'centro' && s.opz.fonte !== 'google') { if (b.fonte === 'libere') s.opz.zona = 'pisa'; else s.opz.fonte = 'google'; }
    invia(s);
  }),
  inizia: soloCapo(s => { if (s.fase === 'attesa') inizia(s); }),
  trovati: soloCapo((s, g, b) => {
    if (s.fase !== 'ricerca') return;
    const ok = [];
    for (const l of Array.isArray(b.luoghi) ? b.luoghi.slice(0, 60) : []) {
      if (typeof l?.pano !== 'string' || l.pano.length > 200) continue;
      const [lat, lon] = coordinate([l.lat, l.lon]), c = comuneDi(lat, lon, COMUNI);
      if (!c || (s.opz.zona === 'pisa' && c.nome !== 'Pisa') || (s.opz.zona === 'centro' && !comuneDi(lat, lon, [CENTRO])) || ok.some(o => distanza(o.lat, o.lon, lat, lon) < 150)) continue;
      ok.push({ pano: l.pano, lat, lon }); if (ok.length === s.opz.round) break;
    }
    if (ok.length < s.opz.round) return annullaRicerca(s);
    s.programma = ok; avviaRound(s);
  }),
  bozza(s, g, b) { if (s.fase === 'gioco' && b.n === s.n && !g.risposta && !guarda(s, g)) g.bozza = coordinate(b.p); },
  sguardo(s, g, b) {
    if (s.fase !== 'gioco' || b.n !== s.n || s.opz.modo !== 'uno' || guarda(s, g)) return;
    if (![b.yaw, b.pitch, b.fov].every(Number.isFinite) || typeof b.dove !== 'string' || b.dove.length > 200 || !(s.round.pano || s.gettoni.has(b.dove))) throw new Errore(400, 'Sguardo non valido');
    s.sguardo = { n: s.n, dove: b.dove, yaw: b.yaw, pitch: b.pitch, fov: b.fov, p: b.p ? coordinate(b.p) : null }; mostraSguardo(s);
  },
  rispondi(s, g, b) { if (guarda(s, g) || s.fase !== 'gioco' || b.n !== s.n || g.risposta) return; g.risposta = coordinate(b.p); forseChiudi(s); if (s.fase === 'gioco') invia(s); },
  chiudi: soloCapo((s, g, b) => { if (b.n === s.n) chiudiRound(s); }),
  avanti: soloCapo((s, g, b) => { if (s.fase !== 'risultato' || b.n !== s.n) return; if (s.n >= s.programma.length) { s.fase = 'finale'; invia(s); } else avviaRound(s); }),
  rivincita: soloCapo(s => { if (s.fase !== 'finale') return; s.fase = 'attesa'; s.attore = null; s.n = 0; s.svelati = []; for (const g of s.giocatori) g.storico = []; invia(s); }),
  esci(s, g) {
    for (const f of g.flussi) f.end();
    s.giocatori = s.giocatori.filter(x => x !== g);
    if (!s.giocatori.length) { clearTimeout(s.timer); stanze.delete(s.codice); return; }
    if (s.capo === g.id) s.capo = (presenti(s)[0] || s.giocatori[0]).id;
    if (s.fase === 'ricerca') return annullaRicerca(s);
    if (s.attore === g.id) { clearTimeout(s.timer); Object.assign(s, { fase: 'attesa', attore: null, n: 0, svelati: [], avviso: `${g.nome} ha lasciato la partita.` }); for (const x of s.giocatori) x.storico = []; return invia(s); }
    forseChiudi(s); invia(s);
  }
};
function chi(codice, segreto) {
  const s = stanze.get(codice), g = s?.giocatori.find(g => g.segreto === segreto);
  if (!g) throw new Errore(404, 'La stanza non esiste più'); return [s, g];
}
setInterval(() => { for (const s of stanze.values()) { if (!presenti(s).length && Date.now() - s.vivo > 3600e3) { clearTimeout(s.timer); stanze.delete(s.codice); } for (const g of s.giocatori) for (const f of g.flussi) f.write(': eccomi\n\n'); } }, 20000).unref();

/* ---------- immagini: il gioco conosce solo un gettone, il server rimanda alla foto su Panoramax ---------- */
function indirizzoFoto(id, hd) {
  const [a, b] = [id.slice(0, 8).match(/../g).join('/'), id.slice(9)];
  return `https://panoramax.openstreetmap.fr/${hd ? `images/${a}/${b}.jpg` : `derivates/${a}/${b}/sd.jpg`}`;
}

/* ---------- http ---------- */
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
function indirizziRete() {
  return Object.entries(os.networkInterfaces()).flatMap(([n, a]) => (a || []).filter(x => x.family === 'IPv4' && !x.internal && !x.address.startsWith('169.254')).map(x => ({ n, ip: x.address })))
    .sort((a, b) => /vEthernet|virtual|vpn|tailscale|docker|wsl/i.test(a.n) - /vEthernet|virtual|vpn|tailscale|docker|wsl/i.test(b.n)).map(x => `http://${x.ip}:${PORTA}`);
}
async function corpo(q) {
  let t = ''; for await (const c of q) { t += c; if (t.length > 20000) throw new Errore(413, 'Richiesta troppo grande'); }
  try { const b = JSON.parse(t || '{}'); if (b && typeof b === 'object') return b; } catch {} throw new Errore(400, 'Richiesta non valida');
}
const json = (r, c, o) => { r.writeHead(c, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); r.end(JSON.stringify(o)); };

const server = http.createServer(async (q, r) => {
  try {
    const u = new URL(q.url, 'http://x'), p = u.pathname;
    r.setHeader('X-Content-Type-Options', 'nosniff');
    if (p === '/salute') return json(r, 200, { ok: true });
    if (p === '/api/vetrina') { const l = LUOGHI[sorteggia('dintorni', [])]; return json(r, 200, { foto: indirizzoFoto(l.id), az: l.az, crediti: crediti(l) }); }
    if (p === '/api/config') return json(r, 200, { chiave: CHIAVE, google: !!(CHIAVE || PROVA_GOOGLE), centro: CENTRO, rete: process.env.RENDER ? [] : indirizziRete(), comuni: COMUNI.map(c => ({ nome: c.nome, poli: c.poli, libere: !!isolati[c.nome] })) });
    if (p === '/api/flusso') {
      const [s, g] = chi(u.searchParams.get('stanza'), u.searchParams.get('segreto'));
      r.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no' });
      r.write('retry: 1500\n\n'); g.flussi.add(r); if (s.attore === g.id) s.capo = g.id; invia(s); if (guarda(s, g)) mostraSguardo(s, r);
      return q.on('close', () => {
        g.flussi.delete(r); if (!s.giocatori.includes(g)) return;
        setTimeout(() => { // un cambio di rete non deve far perdere il comando o chiudere il round
          if (g.flussi.size || !s.giocatori.includes(g)) return;
          if (s.capo === g.id && presenti(s).length) { s.capo = presenti(s)[0].id; if (s.fase === 'ricerca') return annullaRicerca(s); }
          forseChiudi(s); invia(s);
        }, 8000).unref();
      });
    }
    let m;
    if ((m = p.match(/^\/api\/(vista|foto)\/([A-Z]{4})\/([\w-]{16})(\/hd)?$/))) {
      const s = stanze.get(m[2]), i = s?.gettoni.get(m[3]); if (i === undefined) throw new Errore(404, 'Vista non trovata');
      if (m[1] === 'vista') return json(r, 200, vista(s, i));
      r.writeHead(302, { Location: indirizzoFoto(LUOGHI[i].id, !!m[4]), 'Cache-Control': 'private, max-age=3600' }); return r.end();
    }
    if (q.method === 'POST' && (m = p.match(/^\/api\/(\w+)$/))) {
      const b = await corpo(q);
      if (Object.hasOwn(azioni, m[1])) return json(r, 200, azioni[m[1]](b));
      if (!Object.hasOwn(inStanza, m[1])) throw new Errore(404, 'Azione sconosciuta');
      const [s, g] = chi(b.stanza, b.segreto); inStanza[m[1]](s, g, b); return json(r, 200, { ok: true });
    }
    if (q.method !== 'GET' && q.method !== 'HEAD') throw new Errore(405, 'Metodo non ammesso');
    const radice = path.join(QUI, 'public'), f = path.join(radice, p === '/' ? 'index.html' : decodeURIComponent(p));
    if (!f.startsWith(radice + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) throw new Errore(404, 'Pagina non trovata');
    r.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': p.startsWith('/vendor/') ? 'public, max-age=604800' : 'no-cache' });
    fs.createReadStream(f).pipe(r);
  } catch (e) {
    if (!(e instanceof Errore) && !(e instanceof URIError)) console.error(e);
    if (!r.headersSent) json(r, e.codice >= 400 ? e.codice : 500, { errore: e instanceof Errore ? e.message : 'Qualcosa è andato storto' }); else r.end();
  }
});
server.on('error', e => { console.error(e.code === 'EADDRINUSE' ? `La porta ${PORTA} è già occupata: forse il gioco è già aperto in un'altra finestra.` : e); process.exit(1); });
server.listen(PORTA, () => {
  console.log(`\n  SPERDUTI A PISA\n\n  Su questo computer:  http://localhost:${PORTA}`);
  if (!process.env.RENDER) for (const a of indirizziRete().slice(0, 2)) console.log(`  Dagli altri dispositivi (stesso Wi-Fi):  ${a}`);
  console.log(`\n  Immagini: ${LUOGHI.length} panorami liberi${CHIAVE ? ' + Street View' : ''}\n  Per chiudere il gioco: Ctrl+C\n`);
});
