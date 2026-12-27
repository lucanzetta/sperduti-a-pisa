import { Panorama } from '/panorama.js';
const $ = i => document.getElementById(i);
const el = (tag, cl, testo) => { const e = document.createElement(tag); if (cl) e.className = cl; if (testo != null) e.textContent = testo; return e; };
const num = n => n.toLocaleString('it-IT', { useGrouping: 'always' });
const metri = m => m == null ? 'nessuna risposta' : m < 1000 ? `${m} m` : `${(m / 1000).toLocaleString('it-IT', { maximumFractionDigits: 1 })} km`;
const conf = await (await fetch('/api/config')).json();
const mem = { get: k => { try { return JSON.parse(localStorage.getItem('sperduti-' + k)); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem('sperduti-' + k, JSON.stringify(v)); } catch {} } };
// La sessione sta nella scheda: due schede dello stesso browser sono due giocatori.
let sess = null; try { sess = JSON.parse(sessionStorage.getItem('sperduti')); } catch {}
let S = null, flusso = null, scadenza = null, ultimaChiave = '', corrente = null, inizio = null;

function avvisa(t) { const m = $('messaggio'); m.textContent = t; m.classList.add('si'); clearTimeout(avvisa.t); avvisa.t = setTimeout(() => m.classList.remove('si'), 3500); }
async function manda(azione, dati = {}) {
  let r; try { r = await fetch('/api/' + azione, { method: 'POST', body: JSON.stringify({ stanza: sess?.codice, segreto: sess?.segreto, ...dati }) }); } catch { avvisa('Connessione assente, riprova'); throw new Error('rete'); }
  const d = await r.json(); if (!r.ok) { avvisa(d.errore); throw new Error(d.errore); } return d;
}
const prova = f => async (...a) => { try { await f(...a); } catch (e) { console.warn(e.message); } };

/* ---------- ingresso ---------- */
$('nome').value = mem.get('nome') || '';
$('codice').value = (new URLSearchParams(location.search).get('stanza') || '').toUpperCase().slice(0, 4);
if ($('codice').value) { $('entra').className = 'primo'; $('entra').style.width = 'auto'; $('solo').hidden = true; }
let partiSubito = false;
async function dentro(azione, solo = false) {
  if (!$('formEntra').reportValidity()) return;
  sess = await manda(azione, { nome: $('nome').value, codice: $('codice').value, solo }); partiSubito = solo; mem.set('nome', $('nome').value.trim());
  sessionStorage.setItem('sperduti', JSON.stringify(sess)); history.replaceState(null, '', '/'); ascolta();
}
$('formEntra').onsubmit = e => { e.preventDefault(); prova(dentro)($('codice').value.trim().length === 4 ? 'entra' : 'crea'); };
$('crea').onclick = e => { e.preventDefault(); prova(dentro)('crea'); };
$('solo').onclick = () => prova(dentro)('crea', true);
$('entra').onclick = () => prova(dentro)('entra');
function fuori() { flusso?.close(); flusso = null; sess = S = null; ultimaChiave = ''; sessionStorage.removeItem('sperduti'); document.body.dataset.fase = 'ingresso'; }
document.querySelectorAll('.esci').forEach(b => b.onclick = prova(async () => { if (S.fase !== 'attesa' && S.fase !== 'finale' && !confirm('Vuoi uscire dalla partita?')) return; await manda('esci').finally(fuori); }));

function ascolta() {
  flusso?.close(); flusso = new EventSource(`/api/flusso?stanza=${sess.codice}&segreto=${sess.segreto}`);
  flusso.onmessage = e => { S = JSON.parse(e.data); if (partiSubito && S.fase === 'attesa') { partiSubito = false; prova(manda)('inizia'); } mostra(); };
  flusso.addEventListener('sguardo', e => { segui(JSON.parse(e.data)); });
  flusso.onerror = async () => { // stanza scaduta o solo rete instabile?
    if (flusso?.readyState !== EventSource.CLOSED) return;
    const r = await fetch(`/salute`).catch(() => null);
    if (r?.ok) { avvisa('La stanza non esiste più'); fuori(); } else setTimeout(() => sess && ascolta(), 2000);
  };
}

/* ---------- schermate ---------- */
const capo = () => S.io === S.capo, io = () => S.giocatori.find(g => g.id === S.io);
const guardo = () => !!io()?.guarda, attore = () => guardo() ? S.giocatori.find(g => !g.guarda) || io() : io(); // chi guarda vede i dati di chi gioca
function pallino(g, cl = '') { const p = el('i', 'pallino ' + cl); p.style.background = g.colore; p.title = g.nome; return p; }
function mostra() {
  const prima = document.body.dataset.fase; document.body.dataset.fase = S.fase; document.body.classList.toggle('guarda', guardo());
  scadenza = S.restano == null ? null : performance.now() + S.restano; orologio();
  if (S.fase === 'attesa') attesa();
  if (S.fase === 'ricerca' && S.candidati && prima !== 'ricerca') cercaGoogle(S.candidati);
  if (S.fase === 'gioco') gioco();
  if (S.fase === 'risultato' || S.fase === 'finale') esito();
}
const OPZ = [
  ['modo', 'Chi gioca', [['tutti', 'Tutti contro tutti'], ['uno', 'Solo chi guida, gli altri guardano']]],
  ['zona', 'Dove', [['centro', 'Pisa centro'], ['pisa', 'Tutto il comune di Pisa'], ['dintorni', 'Pisa e dintorni']]],
  ['round', 'Round', [[3, '3'], [5, '5'], [10, '10']]],
  ['tempo', 'Tempo per round', [[0, 'Senza limite'], [30, '30 secondi'], [60, '1 minuto'], [120, '2 minuti'], [180, '3 minuti'], [300, '5 minuti']]],
  ['muovi', 'Movimento', [[true, 'Ci si può muovere'], [false, 'Fermi sul posto']]],
  ['fonte', 'Immagini', [['libere', 'Panorami liberi'], ['google', 'Street View']]]
];
let qrFatto = '';
const suPC = /^(localhost|127\.|\[::1\])/.test(location.hostname), baseLink = () => suPC && conf.rete[0] ? conf.rete[0] : location.origin;
function attesa() {
  const locale = suPC, link = `${baseLink()}/?stanza=${S.codice}`;
  $('codiceStanza').textContent = S.codice; $('indirizzo').textContent = link; $('indirizzo').href = link;
  $('notaRete').textContent = locale || conf.rete.includes(location.origin) ? 'I dispositivi devono essere sullo stesso Wi-Fi di questo computer.' : '';
  if (qrFatto !== link) { qrFatto = link; QR.toCanvas($('qr'), link, { width: 148, margin: 1, color: { dark: '#12433f', light: '#ffffff' } }); }
  $('listaAttesa').replaceChildren(...S.giocatori.map(g => { const l = el('li', g.online ? '' : 'assente'); l.append(pallino(g), g.nome + (g.id === S.capo ? ' (guida)' : g.guarda ? ' (guarda)' : '')); return l; }));
  $('opzioni').replaceChildren(...OPZ.filter(o => o[0] !== 'fonte' || S.google).map(([k, nome, vv]) => {
    const l = el('label', '', nome), s = el('select'); s.disabled = !capo();
    vv.forEach(([v, t], i) => { if (v === 'centro' && !S.google) return; const o = el('option', '', t); o.value = i; o.selected = S.opz[k] === v; s.append(o); });
    s.onchange = () => prova(manda)('opzioni', { [k]: vv[s.value][0] }); l.append(s); return l;
  }));
  $('avviso').textContent = S.avviso || ''; $('inizia').hidden = !capo(); $('attendi').hidden = capo();
}
$('inizia').onclick = () => prova(manda)('inizia');

/* ---------- mappe ---------- */
const TESSERE = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', CRED = '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';
function nuovaMappa(dove) { const m = L.map(dove, { zoomControl: false, zoomSnap: .5 }); L.tileLayer(TESSERE, { maxZoom: 19, attribution: CRED }).addTo(m); m.attributionControl.setPrefix(''); return m; }
// Leaflet sposta i segni con "transform": la goccia ruotata sta quindi in un elemento interno.
const goccia = (colore, vero) => L.divIcon({ className: '', iconSize: [26, 26], iconAnchor: [13, 31], html: `<div class="segno${vero ? ' vero' : ''}" style="${vero ? '' : 'background:' + colore}"></div>` });
const inGioco = () => S.opz.zona === 'centro' ? [conf.centro] : conf.comuni.filter(c => c.nome === 'Pisa' || S.opz.zona === 'dintorni' && (S.opz.fonte === 'google' || c.libere));
const limiti = () => L.latLngBounds(inGioco().flatMap(c => c.poli.flat().map(p => [p[1], p[0]])));
let mappa, mio, confine;
function preparaMappa() {
  if (!mappa) {
    mappa = nuovaMappa('mappa');
    mappa.on('click', e => { if (S.fase !== 'gioco' || S.miaRisposta || guardo()) return; const w = e.latlng.wrap(); S.miaBozza = [w.lat, w.lng]; segnaMio(); racconta(); prova(manda)('bozza', { n: S.n, p: S.miaBozza }); });
    // Finché il giocatore non tocca la mappa, resta inquadrata tutta la zona; poi si conserva il suo centro.
    for (const t of ['wheel', 'pointerdown']) $('mappa').addEventListener(t, () => { mappa.toccata = true; }, { capture: true, passive: true });
    new ResizeObserver(inquadra).observe($('mappa'));
  }
  confine?.remove(); confine = L.layerGroup(inGioco().flatMap(c => c.poli.map(p => L.polygon(p.map(q => [q[1], q[0]]), { color: '#12433f', weight: 2, fill: false, interactive: false })))).addTo(mappa);
  mappa.toccata = false; mappa.setView(limiti(S.opz.zona).getCenter(), 10, { animate: false }); inquadra();
}
function inquadra() { if (!$('mappa').clientWidth || !S) return; mappa.invalidateSize({ animate: false }); if (!mappa.toccata) mappa.fitBounds(limiti(S.opz.zona), { animate: false }); }
function segnaMio() {
  mio?.remove(); mio = null; const p = guardo() ? visto?.n === S.n && visto.p : S.miaRisposta || S.miaBozza;
  if (p && mappa) mio = L.marker(p, { icon: goccia(attore().colore), interactive: false }).addTo(mappa);
  const b = $('rispondi'); if (guardo()) { b.disabled = true; b.textContent = p ? `${attore().nome} pensa di essere qui` : `${attore().nome} sta ancora cercando`; return; }
  b.disabled = !p || !!S.miaRisposta; b.textContent = S.miaRisposta ? 'Risposta inviata, aspetta gli altri' : p ? 'Conferma la risposta' : 'Tocca la mappa per segnare il punto';
}
const conferma = () => { if (S?.fase === 'gioco' && S.miaBozza && !S.miaRisposta) prova(manda)('rispondi', { n: S.n, p: S.miaBozza }); };
$('rispondi').onclick = conferma;
$('apriMappa').onclick = () => { $('minimappa').classList.add('aperta'); inquadra(); };
$('chiudiMappa').onclick = () => $('minimappa').classList.remove('aperta');

/* ---------- round ---------- */
function gioco() {
  const chiave = S.codice + S.n + (S.vista.gettone || S.vista.pano);
  if (chiave !== ultimaChiave) {
    ultimaChiave = chiave; inizio = S.vista; $('minimappa').classList.remove('aperta'); preparaMappa(); pan.fov = 75; vai(S.vista);
  }
  segnaMio();
  $('numRound').textContent = `Round ${S.n} di ${S.opz.round}`; $('mieiPunti').textContent = `${num(attore().totale)} punti`;
  const uno = S.opz.modo === 'uno', q = S.giocatori.filter(g => g.guarda && g.online).length; $('faiGuardare').hidden = !uno; $('chiHaRisposto').hidden = uno;
  $('faiGuardare').textContent = guardo() ? `Guardi ${attore().nome}` : q ? `${q} ${q === 1 ? 'guarda' : 'guardano'} · ${S.codice}` : `Fai guardare · ${S.codice}`;
  $('chiHaRisposto').replaceChildren(...S.giocatori.filter(g => g.online).map(g => { const p = pallino(g, g.risposto ? 'fatto' : ''); p.textContent = g.risposto ? '✓' : ''; return p; }));
  $('chiudiRound').hidden = !(capo() && S.miaRisposta);
}
$('chiudiRound').onclick = () => { if (confirm('Chiudere il round senza aspettare gli altri?')) prova(manda)('chiudi', { n: S.n }); };
function orologio() {
  const t = $('tempo'); if (scadenza == null) { t.textContent = ''; return; }
  const s = Math.max(0, Math.ceil((scadenza - performance.now()) / 1000)); t.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; t.classList.toggle('poco', s <= 15);
}
setInterval(orologio, 250);

const pan = new Panorama($('tela')), pronte = new Map(); let passo = 0, inCammino = false;
function foto(u) { // le foto vicine si scaricano in anticipo, così il passo successivo è immediato
  if (!pronte.has(u)) { pronte.set(u, new Promise((ok, no) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = () => { pronte.delete(u); no(new Error('foto')); }; i.src = u; })); if (pronte.size > 14) pronte.delete(pronte.keys().next().value); }
  return pronte.get(u);
}
const url = g => `/api/foto/${S.codice}/${g}`;
async function vai(v, verso = 0) {
  const n = ++passo, g = v.tipo === 'google'; corrente = v; const lento = setTimeout(() => n === passo && $('carico').classList.add('si'), verso ? 350 : 0);
  $('google').style.display = g ? '' : 'none'; $('tela').style.display = $('bussola').style.display = $('piu').style.display = $('meno').style.display = g ? 'none' : ''; $('partenza').style.display = S.opz.muovi ? '' : 'none';
  crediti($('crediti'), v.crediti);
  if (!verso) { $('frecce').replaceChildren(); pan.pronto = false; pan.ferma(); }
  try {
    if (g) await vaiGoogle(v.pano);
    else {
      const i = await foto(url(v.gettone)); if (n !== passo) return;
      if (!verso) { pan.yaw = v.frecce[0]?.dir ?? v.az; pan.pitch = 0; }
      pan.mostra(i, v.az, verso); frecce(v);
      for (const f of v.frecce) foto(url(f.g)).catch(() => {});
      setTimeout(() => { if (n === passo) foto(url(v.gettone) + '/hd').then(h => { if (n === passo) pan.dettaglio(h); }).catch(() => {}); }, 450);
    }
  } catch { if (n === passo) avvisa('Il panorama non si carica. Tocca la bandierina per riprovare.'); }
  finally { clearTimeout(lento); if (n === passo) $('carico').classList.remove('si'); }
}
const scarto = (a, b) => Math.abs((a - b + 540) % 360 - 180);
async function cammina(dir, tolleranza = 60) {
  if (guardo() || inCammino || corrente?.tipo !== 'pano' || S.fase !== 'gioco') return;
  const f = [...corrente.frecce].sort((a, b) => scarto(a.dir, dir) - scarto(b.dir, dir))[0]; if (!f || scarto(f.dir, dir) > tolleranza) return;
  inCammino = true; const qui = passo;
  try { const r = await fetch(`/api/vista/${S.codice}/${f.g}`); if (r.ok) { const v = await r.json(); if (qui === passo) await vai(v, scarto(f.dir, pan.yaw) < 90 ? 1 : -1); } } catch { avvisa('Connessione assente, riprova'); } finally { inCammino = false; }
}
function crediti(dove, c, completo) {
  dove.replaceChildren(); if (!c) return;
  const lic = el('a', '', c.lic); lic.href = c.licUrl || '#'; lic.target = '_blank'; lic.rel = 'noopener';
  if (completo && c.titolo) dove.append(c.titolo + '. ');
  dove.append(`Foto: ${c.aut}, `, lic, ', ');
  if (completo && c.pagina) { const a = el('a', '', c.fonte); a.href = c.pagina; a.target = '_blank'; a.rel = 'noopener'; dove.append(a); } else dove.append(c.fonte);
}
const PUNTA = '<svg viewBox="0 0 80 80"><path d="M40 8 72 46 56 60 40 41 24 60 8 46z" fill="#fffdf8" stroke="#12433f" stroke-width="4" stroke-linejoin="round"/></svg>';
function frecce(v) { $('frecce').replaceChildren(...v.frecce.map(f => { const b = el('button'); b.setAttribute('aria-label', 'Cammina in questa direzione'); b.dir_ = f.dir; b.innerHTML = PUNTA; b.onclick = () => cammina(f.dir, 5); return b; })); posaFrecce(); }
$('nastro').replaceChildren(...Array.from({ length: 48 }, (_, k) => { const g = k * 15 - 180, p = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'][((g + 360) % 360) / 45], e = el('span', p ? p.length === 1 ? 'forte' : '' : 'tacca', p || ''); e.style.left = g * 2 + 'px'; return e; }));
function posaFrecce() {
  $('nastro').style.transform = `translateX(${-pan.yaw * 2}px)`;
  for (const b of $('frecce').children) { const p = pan.proietta(b.dir_, -20); b.style.display = p ? '' : 'none'; if (p) b.style.transform = `translate(${p[0]}px,${p[1]}px) perspective(300px) rotateX(55deg) rotate(${(b.dir_ - pan.yaw + 540) % 360 - 180}deg)`; }
}
pan.ascolta = () => { posaFrecce(); racconta(); };
/* ---------- diretta per chi guarda ---------- */
let visto = null, detto = '', dirà = 0, inseguo = 0;
function racconta() { // al massimo 8 volte al secondo, e solo se qualcosa è cambiato
  if (dirà || S?.fase !== 'gioco' || S.opz.modo !== 'uno' || guardo() || !S.giocatori.some(g => g.guarda && g.online)) return;
  dirà = setTimeout(() => {
    dirà = 0; if (S?.fase !== 'gioco' || !corrente) return; const G = corrente.tipo === 'google', pov = G && vistaG?.getPov(); if (G && !pov) return;
    const d = { n: S.n, dove: G ? vistaG.getPano() : corrente.gettone, yaw: G ? pov.heading : pan.yaw, pitch: G ? pov.pitch : pan.pitch, fov: G ? vistaG.getZoom() : pan.fov, p: S.miaRisposta || S.miaBozza || null }, t = JSON.stringify(d);
    if (t !== detto) { detto = t; fetch('/api/sguardo', { method: 'POST', body: JSON.stringify({ stanza: sess?.codice, segreto: sess?.segreto, ...d }) }).catch(() => {}); }
  }, 125);
}
async function segui(v) {
  visto = v; if (S?.fase !== 'gioco' || v.n !== S.n || !guardo()) return; segnaMio();
  if (corrente?.tipo === 'google') { if (!vistaG) return; if (vistaG.getPano() !== v.dove) vistaG.setPano(v.dove); vistaG.setPov({ heading: v.yaw, pitch: v.pitch }); vistaG.setZoom(v.fov); return; }
  if (!inseguo) inseguo = requestAnimationFrame(insegui);
  if (inCammino || corrente?.gettone === v.dove) return;
  inCammino = true;
  try { const r = await fetch(`/api/vista/${S.codice}/${v.dove}`); if (r.ok) { const d = await r.json(); if (v.n === S.n) await vai(d, 1); } } catch {} finally { inCammino = false; }
  if (visto !== v && visto.dove !== corrente?.gettone) segui(visto);
}
function insegui() { // movimento morbido tra un aggiornamento e l'altro
  inseguo = 0; if (S?.fase !== 'gioco' || visto?.n !== S.n) return;
  const dy = (visto.yaw - pan.yaw + 540) % 360 - 180, dp = visto.pitch - pan.pitch, df = visto.fov - pan.fov; pan.zoom(pan.fov + df * .2); pan.guarda(pan.yaw + dy * .2, pan.pitch + dp * .2);
  if (Math.abs(dy) + Math.abs(dp) + Math.abs(df) > .05) inseguo = requestAnimationFrame(insegui);
}
$('faiGuardare').onclick = async () => {
  if (guardo()) return; const link = `${baseLink()}/?stanza=${S.codice}`;
  try { if (navigator.share && matchMedia('(pointer:coarse)').matches) await navigator.share({ title: 'Sperduti a Pisa', text: 'Guardami giocare', url: link }); else { await navigator.clipboard.writeText(link); avvisa('Link copiato: mandalo a chi vuole guardare'); } } catch (e) { if (e.name !== 'AbortError') prompt('Manda questo link a chi vuole guardare', link); }
};
$('partenza').onclick = () => { if (inizio) vai(inizio); };
const ingrandisci = f => pan.zoom(pan.fov / f);
$('piu').onclick = () => ingrandisci(1.35); $('meno').onclick = () => ingrandisci(1 / 1.35);
const dita = new Map(), sc = $('scena'); let pizzico = 0, tratto = 0, vel = [0, 0], ultimo = 0;
sc.addEventListener('pointerdown', e => { if (guardo() || corrente?.tipo === 'google' || e.target.closest('button')) return; pan.ferma(); if (!dita.size) tratto = 0; dita.set(e.pointerId, [e.clientX, e.clientY]); sc.setPointerCapture(e.pointerId); pizzico = 0; vel = [0, 0]; ultimo = e.timeStamp; });
sc.addEventListener('pointermove', e => {
  const p = dita.get(e.pointerId); if (!p) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; tratto += Math.abs(dx) + Math.abs(dy); dita.set(e.pointerId, [e.clientX, e.clientY]);
  if (dita.size === 2) { const [a, b] = [...dita.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pizzico) ingrandisci(d / pizzico); pizzico = d; tratto = 99; return; }
  const k = pan.fov / sc.clientHeight, dt = Math.max(4, e.timeStamp - ultimo); ultimo = e.timeStamp; vel = [vel[0] * .5 - dx * k / dt * .5, vel[1] * .5 + dy * k / dt * .5]; pan.guarda(pan.yaw - dx * k, pan.pitch + dy * k);
});
sc.addEventListener('pointerup', e => {
  if (!dita.delete(e.pointerId)) return; pizzico = 0; if (dita.size) return;
  if (tratto < 7) { const r = sc.getBoundingClientRect(), [d, alt] = pan.direzioneDi(e.clientX - r.left, e.clientY - r.top); if (alt < 12) cammina(d, 50); } // tocco sulla strada: si va lì
  else if (e.timeStamp - ultimo < 60) pan.lancia(...vel);
});
sc.addEventListener('pointercancel', e => { dita.delete(e.pointerId); pizzico = 0; });
sc.addEventListener('wheel', e => { if (guardo() || corrente?.tipo === 'google') return; e.preventDefault(); ingrandisci(Math.exp(-e.deltaY * .0012)); }, { passive: false });
addEventListener('keydown', e => {
  if (S?.fase !== 'gioco' || guardo() || /INPUT|SELECT/.test(e.target.tagName) || e.target.closest?.('#mappa')) return;
  if (e.code === 'Space' && e.target.tagName !== 'BUTTON') { e.preventDefault(); return conferma(); }
  if (corrente?.tipo !== 'pano') return; const t = e.key.toLowerCase();
  if (t === 'arrowleft' || t === 'a') pan.guarda(pan.yaw - 8, pan.pitch); if (t === 'arrowright' || t === 'd') pan.guarda(pan.yaw + 8, pan.pitch);
  if (t === 'arrowup' || t === 'w') cammina(pan.yaw); if (t === 'arrowdown' || t === 's') cammina(pan.yaw + 180);
});

/* ---------- sfondo della prima schermata: un panorama che gira ---------- */
(async () => {
  try {
    const v = await (await fetch('/api/vetrina')).json(), p = new Panorama($('vetrina')), i = await foto(v.foto); p.fov = 70; p.pitch = 6; p.mostra(i, v.az); document.body.classList.add('vetrina'); crediti($('creditiVetrina'), v.crediti);
    if (!matchMedia('(prefers-reduced-motion:reduce)').matches) { let t0 = performance.now(); setInterval(() => { const t = performance.now(); if (!document.hidden && ['ingresso', 'attesa', 'ricerca'].includes(document.body.dataset.fase)) p.guarda(p.yaw + (t - t0) * .003, 6); t0 = t; }, 33); }
  } catch {}
})();

/* ---------- Street View (solo con chiave) ---------- */
let gm = null, vistaG = null;
function google() {
  return gm ??= new Promise((ok, no) => {
    window.googlePronto = () => ok(window.google.maps); window.gm_authFailure = () => { avvisa('Google ha rifiutato la chiave: controlla che sia attiva'); no(new Error('chiave')); };
    const s = el('script'); s.src = `https://maps.googleapis.com/maps/api/js?${conf.chiave ? 'key=' + encodeURIComponent(conf.chiave) + '&' : ''}v=weekly&loading=async&libraries=streetView&language=it&callback=googlePronto`; s.onerror = () => { gm = null; no(new Error('google')); }; document.head.append(s);
  });
}
async function cercaGoogle(cc) {
  const quanti = S.opz.round, trovati = [];
  try {
    await google(); const { StreetViewService, StreetViewSource } = await window.google.maps.importLibrary('streetView'), srv = new StreetViewService();
    for (let k = 0; k < cc.length && trovati.length < quanti + 4; k += 6) {
      const rr = await Promise.allSettled(cc.slice(k, k + 6).map(([lat, lng]) => srv.getPanorama({ location: { lat, lng }, radius: S.opz.zona === 'centro' ? 60 : 250, sources: [StreetViewSource?.OUTDOOR || 'outdoor'] })));
      for (const r of rr) { const d = r.value?.data; if (d?.location?.latLng && d.links?.length && /Google/.test(d.copyright || '')) trovati.push({ pano: d.location.pano, lat: d.location.latLng.lat(), lon: d.location.latLng.lng() }); }
    }
  } catch (e) { console.warn('Street View:', e.message); }
  prova(manda)('trovati', { luoghi: trovati });
}
async function vaiGoogle(pano) {
  await google(); const { StreetViewPanorama } = await window.google.maps.importLibrary('streetView');
  const o = { addressControl: false, showRoadLabels: false, fullscreenControl: false, motionTracking: false, motionTrackingControl: false, enableCloseButton: false, linksControl: S.opz.muovi, clickToGo: S.opz.muovi, zoomControl: false, panControl: true, panControlOptions: { position: window.google.maps.ControlPosition.LEFT_CENTER } };
  if (!vistaG) { vistaG = new StreetViewPanorama($('google'), o); for (const ev of ['pov_changed', 'pano_changed', 'zoom_changed']) vistaG.addListener(ev, racconta); } vistaG.setOptions(o); vistaG.setPano(pano); vistaG.setPov({ heading: 0, pitch: 0 }); vistaG.setZoom(0); vistaG.setVisible(true);
}

/* ---------- esito ---------- */
let mappaE, strato, contato = '';
function conta(e, n, coda, chiave) { // i punti salgono da zero, una volta sola per schermata
  const scrivi = v => { e.textContent = num(Math.round(v)) + coda; }; scrivi(n);
  if (contato !== chiave && !matchMedia('(prefers-reduced-motion:reduce)').matches) { contato = chiave; const t0 = performance.now(), f = t => { const k = Math.min(1, Math.max(0, (t - t0) / 900)); scrivi(n * (1 - (1 - k) ** 3)); if (k < 1 && e.isConnected) requestAnimationFrame(f); }; requestAnimationFrame(f); }
  return e;
}
function inquadraEsito() { if (!strato || !$('mappaEsito').clientWidth) return; mappaE.invalidateSize({ animate: false }); mappaE.fitBounds(strato.getBounds(), { paddingTopLeft: [40, 50], paddingBottomRight: [40, 30], maxZoom: 16, animate: false }); }
function esito() {
  const fin = S.fase === 'finale', chiave = S.codice + S.fase + S.n + S.svelati.length; const k = S.svelati.length - 1;
  const classifica = S.giocatori.filter(g => !g.guarda).sort((a, b) => b.totale - a.totale), mia = attore(), altrui = guardo();
  if (chiave !== ultimaChiave) {
    ultimaChiave = chiave; passo++; if (!mappaE) { mappaE = nuovaMappa('mappaEsito'); new ResizeObserver(inquadraEsito).observe($('mappaEsito')); } strato?.remove(); strato = L.featureGroup();
    (fin ? S.svelati.map((_, i) => i) : [k]).forEach(i => {
      const v = S.svelati[i];
      for (const g of S.giocatori) { const r = g.storico[i]; if (!r?.p) continue; L.polyline([[v.lat, v.lon], r.p], { color: g.colore, weight: 3, dashArray: '6 7' }).addTo(strato); L.marker(r.p, { icon: goccia(g.colore) }).bindTooltip(el('span', '', `${g.nome}: ${metri(r.metri)}`)).addTo(strato); }
      const a = el('a', '', 'Apri in Google Maps'); a.href = `https://www.google.com/maps?q=${v.lat},${v.lon}`; a.target = '_blank'; a.rel = 'noopener';
      L.marker([v.lat, v.lon], { icon: goccia('', true), zIndexOffset: 1000 }).bindPopup(a).bindTooltip(fin ? `Round ${i + 1}` : 'Eri qui').addTo(strato);
    });
    mappaE.setView(S.svelati[k], 12, { animate: false }); strato.addTo(mappaE); inquadraEsito();
  }
  const t = $('testoEsito'); t.replaceChildren();
  if (fin) {
    const primi = classifica.filter(g => g.totale === classifica[0].totale);
    t.append(el('h2', '', classifica.length === 1 ? 'Partita finita' : primi.length > 1 ? 'Pareggio!' : primi[0].id === S.io ? 'Hai vinto!' : `Ha vinto ${primi[0].nome}`), conta(el('div', 'punteggio'), mia.totale, '', chiave), el('p', '', `punti su ${num(S.opz.round * 5000)}`));
  } else {
    const r = mia.storico[k], b = el('div', 'barra'), i = el('i'); i.style.width = r.punti / 50 + '%'; b.append(i);
    t.append(el('h2', '', `${altrui ? mia.nome + ' era' : 'Eri'} ${S.svelati[k].comune ? 'a ' + S.svelati[k].comune : 'qui'}`), conta(el('div', 'punteggio'), r.punti, ' punti', chiave), b, el('p', '', r.metri == null ? 'Nessun punto segnato.' : `Ti sei sbagliato di ${metri(r.metri)}.`.replace('Ti sei sbagliato di', 'Distanza dal punto giusto:')));
  }
  $('classifica').replaceChildren(...classifica.map(g => { const l = el('li', g.online ? '' : 'assente'), n = el('div', '', g.nome); n.append(el('small', '', fin ? g.storico.map(r => num(r.punti)).join(' + ') : `${metri(g.storico[k]?.metri)}, +${num(g.storico[k]?.punti || 0)}`)); l.append(pallino(g), n, el('b', '', num(g.totale))); return l; }));
  crediti($('creditiEsito'), fin ? null : S.svelati[k].crediti, true);
  const a = $('avanti'); a.disabled = !capo(); a.textContent = !capo() ? 'Aspetta chi guida la partita' : fin ? 'Gioca ancora' : S.n >= S.opz.round ? 'Vedi la classifica finale' : 'Prossimo round';
}
$('avanti').onclick = () => prova(manda)(S.fase === 'finale' ? 'rivincita' : 'avanti', { n: S.n });

if (sess) ascolta();
