// Visore 360° in WebGL. Tiene due foto: quella attuale e la precedente, per passare dall'una all'altra con dolcezza.
const VS = 'attribute vec2 p;varying vec2 v;void main(){v=p;gl_Position=vec4(p,0.,1.);}';
const FS = `precision highp float;varying vec2 v;uniform sampler2D t0,t1;uniform float a0,a1,b,f,r,m,z0,z1;
vec3 leggi(sampler2D t,float a,float z){vec3 d=normalize(vec3(v.x*f*z*r,v.y*f*z,1.));float y=d.y*cos(b)+d.z*sin(b),q=-d.y*sin(b)+d.z*cos(b);
return texture2D(t,vec2(fract((atan(d.x,q)+a)/6.2831853+.5),.5-asin(clamp(y,-1.,1.))/3.1415927)).rgb;}
void main(){vec3 c=leggi(t1,a1,z1);if(m<1.)c=mix(leggi(t0,a0,z0),c,m);gl_FragColor=vec4(c,1.);}`;
const R = Math.PI / 180, calmo = matchMedia('(prefers-reduced-motion:reduce)').matches;
export class Panorama {
  constructor(tela) {
    Object.assign(this, { tela, yaw: 0, pitch: 0, fov: 75, az: [0, 0], att: 0, m: 1, verso: 1, vy: 0, vp: 0, pronto: false, ascolta() {} });
    this.prepara();
    tela.addEventListener('webglcontextlost', e => e.preventDefault());
    tela.addEventListener('webglcontextrestored', () => { this.prepara(); if (this.img) this.mostra(this.img, this.az[this.att]); });
    new ResizeObserver(() => this.disegna()).observe(tela);
  }
  prepara() {
    const g = this.g = this.tela.getContext('webgl', { antialias: false }); if (!g) return;
    const pr = g.createProgram();
    for (const [t, s] of [[g.VERTEX_SHADER, VS], [g.FRAGMENT_SHADER, FS]]) { const o = g.createShader(t); g.shaderSource(o, s); g.compileShader(o); g.attachShader(pr, o); }
    g.bindAttribLocation(pr, 0, 'p'); g.linkProgram(pr); g.useProgram(pr);
    g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW);
    g.enableVertexAttribArray(0); g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0);
    this.u = Object.fromEntries(['t0', 't1', 'a0', 'a1', 'b', 'f', 'r', 'm', 'z0', 'z1'].map(n => [n, g.getUniformLocation(pr, n)]));
    this.tex = [0, 1].map(() => {
      const t = g.createTexture(); g.bindTexture(g.TEXTURE_2D, t); g.texImage2D(g.TEXTURE_2D, 0, g.RGB, 1, 1, 0, g.RGB, g.UNSIGNED_BYTE, new Uint8Array([22, 33, 31]));
      for (const [k, w] of [[g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR], [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE]]) g.texParameteri(g.TEXTURE_2D, k, w);
      return t;
    });
  }
  scrivi(n, img) {
    const g = this.g, max = Math.min(g.getParameter(g.MAX_TEXTURE_SIZE), matchMedia('(pointer:coarse)').matches ? 4096 : 8192); let src = img;
    if (img.naturalWidth > max) { src = document.createElement('canvas'); src.width = max; src.height = max / 2; src.getContext('2d').drawImage(img, 0, 0, max, max / 2); }
    g.bindTexture(g.TEXTURE_2D, this.tex[n]); g.texImage2D(g.TEXTURE_2D, 0, g.RGB, g.RGB, g.UNSIGNED_BYTE, src);
  }
  // verso: 1 si avanza, -1 si arretra, 0 cambio secco
  mostra(img, az, verso = 0) {
    if (!this.g) return; this.img = img; this.att ^= 1; this.scrivi(this.att, img); this.az[this.att] = az; this.pronto = true; this.verso = verso;
    this.m = verso && !calmo ? 0 : 1; this.t0 = performance.now(); this.disegna();
  }
  dettaglio(img) { if (this.g) { this.img = img; this.scrivi(this.att, img); this.disegna(); } }
  guarda(yaw, pitch) { this.yaw = (yaw + 360) % 360; this.pitch = Math.max(-85, Math.min(85, pitch)); this.disegna(); }
  lancia(vy, vp) { if (!calmo) { this.vy = vy; this.vp = vp; this.tl = performance.now(); this.disegna(); } }
  ferma() { this.vy = this.vp = 0; }
  zoom(f) { this.fov = Math.max(25, Math.min(95, f)); this.disegna(); }
  disegna() { if (!this.attesa) this.attesa = requestAnimationFrame(t => { this.attesa = 0; this.ora(t); }); }
  ora(t) {
    const g = this.g, c = this.tela; if (!g || !c.clientWidth) return;
    if (this.vy || this.vp) {
      const dt = Math.min(50, Math.max(0, t - this.tl)); this.tl = t; const f = Math.exp(-dt / 180); this.vy *= f; this.vp *= f;
      if (Math.hypot(this.vy, this.vp) < .004) this.ferma(); else this.guarda(this.yaw + this.vy * dt, this.pitch + this.vp * dt);
    }
    if (this.m < 1) { this.m = Math.min(1, Math.max(0, (t - this.t0) / 420)); this.disegna(); }
    const q = Math.min(devicePixelRatio || 1, 2), w = Math.round(c.clientWidth * q), h = Math.round(c.clientHeight * q);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    g.viewport(0, 0, w, h);
    if (this.pronto) {
      const u = this.u, m = this.m * this.m * (3 - 2 * this.m), s = .3 * this.verso;
      [this.tex[this.att ^ 1], this.tex[this.att]].forEach((x, i) => { g.activeTexture(g.TEXTURE0 + i); g.bindTexture(g.TEXTURE_2D, x); g.uniform1i(u['t' + i], i); });
      g.uniform1f(u.a0, (this.yaw - this.az[this.att ^ 1]) * R); g.uniform1f(u.a1, (this.yaw - this.az[this.att]) * R); g.uniform1f(u.b, this.pitch * R);
      g.uniform1f(u.f, Math.tan(this.fov * R / 2)); g.uniform1f(u.r, w / h); g.uniform1f(u.m, m); g.uniform1f(u.z0, 1 - s * m); g.uniform1f(u.z1, 1 + s * (1 - m) * .6);
      g.drawArrays(g.TRIANGLES, 0, 3);
    }
    this.ascolta();
  }
  proietta(dir, alt) { // da direzione a punto sullo schermo; null se è alle spalle
    const l = (dir - this.yaw) * R, e = alt * R, b = this.pitch * R, t = Math.tan(this.fov * R / 2), y0 = Math.sin(e), z0 = Math.cos(e) * Math.cos(l);
    const x = Math.cos(e) * Math.sin(l), y = y0 * Math.cos(b) - z0 * Math.sin(b), z = y0 * Math.sin(b) + z0 * Math.cos(b); if (z < .1) return null;
    const w = this.tela.clientWidth, h = this.tela.clientHeight; return [w / 2 + x / z / t * h / 2, h / 2 - y / z / t * h / 2];
  }
  direzioneDi(px, py) { // da punto sullo schermo a [direzione, altezza]
    const w = this.tela.clientWidth, h = this.tela.clientHeight, t = Math.tan(this.fov * R / 2), b = this.pitch * R, x = (px - w / 2) / (h / 2) * t, y0 = (h / 2 - py) / (h / 2) * t;
    const y = y0 * Math.cos(b) + Math.sin(b), z = -y0 * Math.sin(b) + Math.cos(b); return [(this.yaw + Math.atan2(x, z) / R + 360) % 360, Math.atan2(y, Math.hypot(x, z)) / R];
  }
}
