const RAD = Math.PI / 180;
export function distanza(la1, lo1, la2, lo2) {
  const a = Math.sin((la2 - la1) * RAD / 2) ** 2 + Math.cos(la1 * RAD) * Math.cos(la2 * RAD) * Math.sin((lo2 - lo1) * RAD / 2) ** 2;
  return 12742000 * Math.asin(Math.min(1, Math.sqrt(a)));
}
export function direzione(la1, lo1, la2, lo2) {
  const y = Math.sin((lo2 - lo1) * RAD) * Math.cos(la2 * RAD);
  const x = Math.cos(la1 * RAD) * Math.sin(la2 * RAD) - Math.sin(la1 * RAD) * Math.cos(la2 * RAD) * Math.cos((lo2 - lo1) * RAD);
  return (Math.atan2(y, x) / RAD + 360) % 360;
}
function dentro(lat, lon, p) {
  let r = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++)
    if ((p[i][1] > lat) !== (p[j][1] > lat) && lon < (p[j][0] - p[i][0]) * (lat - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) r = !r;
  return r;
}
export const comuneDi = (lat, lon, comuni) => comuni.find(c => c.poli.some(p => dentro(lat, lon, p)));
// Metri entro i quali il punteggio scende a circa un terzo.
export const SCALA = { centro: 400, pisa: 2000, dintorni: 4000 };
export function punti(metri, zona) {
  return metri <= 25 ? 5000 : Math.round(5000 * Math.exp(-(metri - 25) / SCALA[zona]));
}
