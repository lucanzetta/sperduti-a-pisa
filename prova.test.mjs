import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { punti, distanza } from './geo.mjs';
const B = 'http://localhost:4377', post = async (a, d) => { const r = await fetch(`${B}/api/${a}`, { method: 'POST', body: JSON.stringify(d) }); return { stato: r.status, ...(await r.json()) }; };
const pausa = ms => new Promise(r => setTimeout(r, ms));
async function segui(g) {
  const c = new AbortController(), r = await fetch(`${B}/api/flusso?stanza=${g.codice}&segreto=${g.segreto}`, { signal: c.signal }); g.chiudi = () => c.abort();
  (async () => { let t = ''; try { for await (const x of r.body.pipeThrough(new TextDecoderStream())) { t += x; const p = t.split('\n\n'); t = p.pop(); for (const m of p) if (m.startsWith('event: sguardo')) g.sguardo = JSON.parse(m.split('data: ')[1]); else if (m.startsWith('data:')) g.s = JSON.parse(m.slice(5)); } } catch {} })();
}
test('punteggio', () => { assert.equal(punti(0, 'pisa'), 5000); assert.ok(punti(1000, 'pisa') > punti(3000, 'pisa')); assert.ok(punti(1000, 'centro') < punti(1000, 'pisa')); assert.ok(punti(3000, 'dintorni') > punti(3000, 'pisa')); assert.ok(Math.abs(distanza(43.7230, 10.3966, 43.7086, 10.3985) - 1608) < 15); });
test('partita', async t => {
  const p = spawn(process.execPath, ['server.mjs'], { env: { ...process.env, PORT: '4377', GOOGLE_MAPS_KEY: '' } }); t.after(() => p.kill());
  for (let k = 0; k < 40 && !(await fetch(B + '/salute').catch(() => null)); k++) await pausa(250);
  const a = await post('crea', { nome: 'Anna' }); await segui(a);
  const b = await post('entra', { nome: 'Bea', codice: a.codice }); await segui(b);
  const A = (x, d) => post(x, { stanza: a.codice, segreto: a.segreto, ...d }), Z = (x, d) => post(x, { stanza: a.codice, segreto: b.segreto, ...d });
  assert.equal((await post('entra', { nome: 'anna', codice: a.codice })).stato, 409);
  assert.equal((await post('entra', { nome: 'X', codice: 'IIII' })).stato, 404);
  assert.equal((await Z('inizia')).stato, 403);
  await A('opzioni', { zona: 'dintorni', round: 3, tempo: 30 }); await A('inizia'); await pausa(200);
  assert.equal(a.s.fase, 'gioco'); assert.equal(a.s.vista.gettone, b.s.vista.gettone, 'stesso luogo per tutti');
  assert.ok(!/"(lat|lon|pagina|titolo|sd|hd)"/.test(JSON.stringify(a.s)), 'il luogo non trapela');
  assert.equal((await A('rispondi', { n: 1, p: [999, 1] })).stato, 400);
  await A('rispondi', { n: 1, p: [43.7, 10.4] }); await pausa(150);
  assert.equal(b.s.fase, 'gioco'); assert.equal(b.s.giocatori[0].risposto, true); assert.equal(b.s.giocatori[0].storico, undefined);
  await Z('bozza', { n: 1, p: [43.72, 10.39] });
  await pausa(32500); // scade il tempo: vale il punto segnato ma non confermato
  assert.equal(b.s.fase, 'risultato'); assert.ok(b.s.giocatori[1].storico[0].metri !== null);
  await A('avanti', { n: 1 }); await pausa(150); await A('avanti', { n: 1 }); await pausa(100); assert.equal(a.s.n, 2, 'un doppio tocco non salta un round');
  // chi guida perde la connessione: il gioco va avanti e la guida passa
  a.chiudi(); await Z('rispondi', { n: 2, p: [43.7, 10.4] }); await pausa(9000);
  assert.equal(b.s.fase, 'risultato'); assert.equal(b.s.capo, b.id);
  await segui(a); await pausa(200); assert.equal(a.s.n, 2, 'chi rientra ritrova la partita');
  await Z('avanti', { n: 2 }); await A('rispondi', { n: 3, p: [43.7, 10.4] }); await Z('rispondi', { n: 3, p: [43.7, 10.4] }); await pausa(100); await Z('avanti', { n: 3 }); await pausa(150);
  assert.equal(a.s.fase, 'finale'); assert.equal(a.s.svelati.length, 3); a.chiudi(); b.chiudi();
});

test('uno gioca, gli altri guardano', async t => {
  const p = spawn(process.execPath, ['server.mjs'], { env: { ...process.env, PORT: '4377', GOOGLE_MAPS_KEY: '' } }); t.after(() => p.kill());
  for (let k = 0; k < 40 && !(await fetch(B + '/salute').catch(() => null)); k++) await pausa(250);
  const a = await post('crea', { nome: 'Anna', solo: true }); await segui(a); const A = (x, d) => post(x, { stanza: a.codice, segreto: a.segreto, ...d }); await A('inizia');
  const b = await post('entra', { nome: 'Bea', codice: a.codice }); await segui(b); const Z = (x, d) => post(x, { stanza: a.codice, segreto: b.segreto, ...d }); await pausa(150);
  assert.equal(b.s.fase, 'gioco'); assert.equal(b.s.giocatori.find(g => g.nome === 'Bea').guarda, true);
  const v = { n: 1, dove: a.s.vista.gettone, yaw: 90, pitch: 0, fov: 75, p: [43.7, 10.4] };
  await Z('sguardo', v); await Z('rispondi', { n: 1, p: [43.7, 10.4] }); await pausa(100); assert.equal(b.s.fase, 'gioco', 'chi guarda non può rispondere'); assert.equal(b.sguardo, undefined);
  assert.equal((await A('sguardo', { ...v, dove: 'inventato' })).stato, 400);
  await A('sguardo', v); await pausa(100); assert.equal(b.sguardo.yaw, 90); assert.equal(a.sguardo, undefined);
  await A('rispondi', { n: 1, p: [43.7, 10.4] }); await pausa(100); assert.equal(b.s.fase, 'risultato', 'non si aspetta chi guarda');
  await A('esci'); await pausa(100); assert.equal(b.s.fase, 'attesa'); assert.equal(b.s.capo, b.id); b.chiudi();
});
