// Room Zero · how the room is seen.
// scene -> lens (depth of field, exposure, tone) -> film look (Yidong's rz_filter shader, 50 fitted looks)
// -> paper (the image develops out of, and dissolves back into, the page).
import * as THREE from 'three';
import { EMO } from './emotion.js';

const PAPER_LIGHT = [1, 1, 1];     // v3: the page is white
// the black / white toggle (theme.js): the page the room develops out of, and dissolves into, follows it
const PAPER_DARK = [11 / 255, 11 / 255, 11 / 255];
export const PAPER = [...PAPER_LIGHT];
const paperNow = () => { const p = window.RZTheme && window.RZTheme.dark() ? PAPER_DARK : PAPER_LIGHT; PAPER[0] = p[0]; PAPER[1] = p[1]; PAPER[2] = p[2]; };
paperNow(); addEventListener('rz-theme', paperNow);
const QUAD_V = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';

const LENS_F = `
uniform sampler2D tCol, tDep; uniform vec2 res; uniform float near, far, focus, aperture, base, exposure, taps;
varying vec2 vUv;
float lin(float d){ float z=d*2.-1.; return 2.*near*far/(far+near-z*(far-near)); }
float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float coc(float d){ return clamp(abs(d-focus)/max(d,.2)*aperture,0.,1.); }
void main(){
  float px=res.y/720.;
  float rMax=(base+16.)*px;
  vec3 acc=vec3(0.); float ws=0.; float rot=h(vUv*res)*6.2831;
  float c0=coc(lin(texture2D(tDep,vUv).r));
  float n=clamp(taps,8.,48.);       // v7: the number of taps follows the quality level
  for(int i=0;i<48;i++){
    float fi=float(i); if(fi>=n) break;
    float rr=sqrt((fi+.5)/n)*rMax; float an=fi*2.39996+rot;
    vec2 uv=vUv+vec2(cos(an),sin(an))*rr/res;
    vec3 c=texture2D(tCol,uv).rgb; c=(c.r+c.g+c.b<1e3)?max(c,vec3(0.)):vec3(0.);
    float cs=(base+coc(lin(texture2D(tDep,uv).r))*16.)*px;
    float own=(base+c0*16.)*px;
    float w=smoothstep(rr-px,rr+px,max(cs,.35*own))+(i==0?1.:0.);
    float l=dot(c,vec3(.2126,.7152,.0722));
    w*=1.+1.2*l*l;
    acc+=c*w; ws+=w;
  }
  vec3 c=ws>0.?acc/ws:texture2D(tCol,vUv).rgb;
  c*=exposure;
  c=clamp(c*(2.51*c+.03)/(c*(2.43*c+.59)+.14),0.,1.);
  c=pow(c,vec3(1./2.2));
  gl_FragColor=vec4(c,1.);
}`;

const PAPER_F = `
uniform sampler2D t, tDep; uniform vec2 res; uniform float vis, seed, time, edgeW, mask; uniform vec3 paper;
varying vec2 vUv;
float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y); }
float fbm(vec2 p){ float s=0.,a=.5; for(int i=0;i<5;i++){ s+=a*vn(p); p*=2.03; a*=.5; } return s; }
void main(){
  vec3 c=texture2D(t,vUv).rgb;
  vec2 q=vUv*vec2(res.x/res.y,1.);
  float n=fbm(q*2.3+seed)*.7+fbm(q*9.-seed)*.3;
  vec2 e=min(vUv,1.-vUv)*vec2(res.x/res.y,1.);
  float edge=smoothstep(.005*edgeW/.09,edgeW,min(e.x,e.y)+(n-.5)*.025*edgeW/.09);
  float m=smoothstep(0.,1.,clamp(vis*1.75-.38+(n-.5)*.9,0.,1.))*edge;
  c=mix(c,mix(c,paper,.55),1.-edge); vec3 o=mix(paper,c,m);
  o=mix(o,paper,mask*step(.99999,texture2D(tDep,vUv).r));     // v5: where nothing was drawn, the page
  o+=(h(vUv*res+fract(time*7.3))-.5)*.018;
  gl_FragColor=vec4(o,1.);
}`;

/* English names for the 50 looks, for the colophon */
const LOOK_EN = {
  dreamy_haze: 'dreamy haze', orton: 'Orton glow', vaseline_lens: 'Vaseline lens', glass_reflection: 'glass reflection', moody_desat: 'moody desaturation',
  soft_focus: 'soft focus', bokeh_dream: 'bokeh', prism_flare: 'prism flare', frosted_glass: 'frosted glass', long_exposure: 'long exposure', double_exposure: 'double exposure',
  cinestill_800t: 'CineStill 800T', polaroid: 'Polaroid', instax: 'Instax', disposable_flash: 'disposable flash', portra_film: 'Portra', kodak_gold: 'Kodak Gold',
  fuji_green: 'Fuji green', slide_film: 'slide film', kodachrome: 'Kodachrome', expired_film: 'expired film', film_grain: 'film grain', light_leak: 'light leak',
  old_film_damage: 'scratched film', half_frame: 'half frame', ccd_digital: '2000s CCD', super8: 'Super 8', fisheye: 'fisheye', cctv: 'CCTV',
  cinematic: 'teal and orange', bleach_bypass: 'bleach bypass', cross_process: 'cross processing', faded_pastel: 'faded pastel', monochrome: 'monochrome',
  sepia_vintage: 'sepia', duotone: 'duotone', cyanotype: 'cyanotype', infrared: 'infrared', glitch: 'glitch', y2k_glow: 'Y2K glow', tilt_shift: 'tilt shift',
  hammershoi: 'Hammershøi', vermeer_light: 'Vermeer window light', monet: 'Monet', van_gogh: 'Van Gogh', watercolor: 'watercolour', pencil_sketch: 'pencil sketch',
  ukiyo_e: 'ukiyo-e', comic: 'comic', pixel_art: 'pixel art',
};

/* the film looks that suit the tone, and which emotion each leans to (a stand-in until the filter battles
   are in; when model.json carries filter scores they replace this table) */
const LOOKS = {
  lonely: { moody_desat: 1, hammershoi: 0.9, cinestill_800t: 0.45, fuji_green: 0.4 },
  warm: { kodak_gold: 1, portra_film: 0.8, vermeer_light: 0.7, orton: 0.4 },
  sad: { expired_film: 0.9, faded_pastel: 0.8, bleach_bypass: 0.6, hammershoi: 0.5 },
  oppress: { cinestill_800t: 1, bleach_bypass: 0.8, film_grain: 0.6 },
  calm: { soft_focus: 0.9, dreamy_haze: 0.8, portra_film: 0.6, hammershoi: 0.5 },
  joyful: { instax: 1, y2k_glow: 0.8, kodak_gold: 0.7, faded_pastel: 0.4 },
};
export const LOOK_NAMES = LOOK_EN;
const NO_FRAME = ['frame', 'frame_bottom', 'datestamp', 'halfframe', 'fisheye', 'fisheye_circle', 'letterbox', 'glitch', 'gate'];

export class Pipeline {
  constructor(canvas) {
    const R = this.R = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    // v12: do not ask the driver for every shader's log (that waits for each compile to finish: seconds per new room)
    R.debug.checkShaderErrors = false;
    R.setPixelRatio(1); R.shadowMap.enabled = true; R.shadowMap.autoUpdate = false; R.shadowMap.type = THREE.PCFSoftShadowMap;
    R.toneMapping = THREE.NoToneMapping; R.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.qs = new THREE.Scene(); this.qs.add(this.quad); this.qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.lens = new THREE.ShaderMaterial({ uniforms: { tCol: { value: null }, tDep: { value: null }, res: { value: new THREE.Vector2() }, near: { value: 0.05 }, far: { value: 40 }, focus: { value: 2 }, aperture: { value: 0.6 }, base: { value: 2 }, exposure: { value: 1 }, taps: { value: 48 } }, vertexShader: QUAD_V, fragmentShader: LENS_F, depthTest: false, depthWrite: false });
    this.paper = new THREE.ShaderMaterial({ uniforms: { t: { value: null }, res: { value: new THREE.Vector2() }, vis: { value: 0 }, seed: { value: 0 }, time: { value: 0 }, edgeW: { value: 0.09 }, tDep: { value: null }, mask: { value: 0 }, paper: { value: new THREE.Vector3(...PAPER) } }, vertexShader: QUAD_V, fragmentShader: PAPER_F, depthTest: false, depthWrite: false });
    this.copy = new THREE.ShaderMaterial({ uniforms: { t: { value: null } }, vertexShader: QUAD_V, fragmentShader: 'uniform sampler2D t; varying vec2 vUv; void main(){ gl_FragColor=vec4(texture2D(t,vUv).rgb,1.); }', depthTest: false, depthWrite: false });
    this.w = 0; this.h = 0; this.bypass = false;
    addEventListener('rz-theme', () => this.paper.uniforms.paper.value.set(...PAPER));
    this.msaa = 4;      // v7: multisampling and lens taps are set by the quality level (setQuality)
  }
  async init() {
    const [src, params, looks] = await Promise.all([
      fetch('../assets/filters/rz_filter.frag.glsl').then(r => r.text()),
      fetch('../assets/filters/filter_params.json').then(r => r.json()),
      fetch('../assets/filters/roomzero_filters.json').then(r => r.json()),
    ]);
    this.params = params.groups.flatMap(g => g.params);
    this.looks = Object.fromEntries(looks.map(f => [f.id, f]));
    const decl = this.params.map(p => `uniform float u_${p.key};`).join('\n');
    const uniforms = { img: { value: null }, res: { value: new THREE.Vector2() }, time: { value: 0 }, lutMode: { value: 0 }, bypass: { value: 0 } };
    for (const p of this.params) uniforms['u_' + p.key] = { value: p.def };
    this.filter = new THREE.RawShaderMaterial({
      uniforms,
      vertexShader: 'precision highp float; attribute vec3 position; attribute vec2 uv; varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }',
      fragmentShader: src.replace('precision highp float;', 'precision highp float;\n' + decl),
      depthTest: false, depthWrite: false,
    });
    this.filter.uniforms.res.value.set(this.w, this.h);    // the canvas may have been sized before the shader arrived
  }
  /* v7: one quality level = how many lens taps and how much multisampling; resolution is set by resize() */
  setQuality({ taps = 48, msaa = 4 } = {}) {
    this.lens.uniforms.taps.value = taps;
    if (msaa !== this.msaa) { this.msaa = msaa; const w = this.w, h = this.h; this.w = 0; if (w) this.resize(w, h); }
  }
  resize(w, h) {
    if (w === this.w && h === this.h) return;
    this.w = w; this.h = h; this.R.setSize(w, h, false);
    for (const k of ['rtS', 'rtL', 'rtF']) if (this[k]) this[k].dispose();
    this.rtS = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: this.msaa });
    this.rtS.depthTexture = new THREE.DepthTexture(w, h); this.rtS.depthTexture.type = THREE.UnsignedIntType;
    this.rtL = new THREE.WebGLRenderTarget(w, h); this.rtF = new THREE.WebGLRenderTarget(w, h);
    for (const m of [this.lens, this.paper, this.filter]) if (m) m.uniforms.res.value.set(w, h);
  }

  /* blend the parameters of the two best-matching looks, then ease them toward neutral a little */
  chooseLook(w, model) {
    const scored = new Map();
    const fromModel = model && Array.isArray(model.filter) && model.filter.some(f => f.scores && this.looks[f.id]);
    if (fromModel) {
      for (const f of model.filter) if (this.looks[f.id] && f.scores) scored.set(f.id, EMO.reduce((s, [ax]) => s + (w[ax] || 0) * (f.scores[ax] || 0), 0));
    } else {
      for (const [ax] of EMO) for (const [id, a] of Object.entries(LOOKS[ax])) if (this.looks[id]) scored.set(id, (scored.get(id) || 0) + a * Math.pow(w[ax] || 0, 2));
    }
    const ranked = [...scored.entries()].sort((a, b) => b[1] - a[1]), top = ranked.slice(0, 2);
    const tot = top.reduce((s, [, v]) => s + Math.max(v, 1e-3), 0);
    const mix = top.map(([id, v]) => [id, Math.max(v, 1e-3) / tot]);
    const out = {};
    for (const p of this.params) {
      let v = 0; for (const [id, k] of mix) v += k * (this.looks[id].params[p.key] ?? p.def);
      out[p.key] = p.def + (v - p.def) * 0.85;
    }
    for (const k of NO_FRAME) out[k] = 0;
    this.look = { params: out, mix: mix.map(([id, k]) => ({ id, zh: this.looks[id].zh, en: LOOK_EN[id] || id.replace(/_/g, ' '), k, src: fromModel ? 'model' : 'table' })) };
    // for the process sheet: the ranking, and which of the shader's parameters moved furthest from neutral
    this.look.ranked = ranked.slice(0, 8).map(([id, v]) => ({ id, en: LOOK_EN[id] || id, score: v }));
    this.look.pool = scored.size;
    this.look.deltas = this.params.map(p => ({ key: p.key, zh: p.zh, def: p.def, val: out[p.key], d: Math.abs(out[p.key] - p.def) / Math.max(1e-6, (p.max ?? 1) - (p.min ?? 0)) }))
      .filter(q => q.d > 0.005).sort((a, b) => b.d - a.d).slice(0, 8);
    for (const [k, v] of Object.entries(out)) this.filter.uniforms['u_' + k].value = v;
    return this.look;
  }

  /* v11: the shader parameters of a blend of looks, [[id, weight], ...], eased toward neutral a little (as chooseLook) */
  lookParams(mix) {
    const out = {};
    for (const p of this.params) {
      let v = 0; for (const [id, k] of mix) v += k * (this.looks[id].params[p.key] ?? p.def);
      out[p.key] = p.def + (v - p.def) * 0.85;
    }
    for (const k of NO_FRAME) out[k] = 0;
    return out;
  }
  /* v11: a look chosen by the judge: [[id, weight, match], ...] -> the same object chooseLook makes */
  makeLook(mix, ranked = [], pool = 0) {
    const params = this.lookParams(mix.map(([id, k]) => [id, k]));
    const look = { params, mix: mix.map(([id, k]) => ({ id, zh: this.looks[id].zh, en: LOOK_EN[id] || id.replace(/_/g, ' '), k, src: 'judge' })) };
    look.ranked = ranked.slice(0, 8).map(([id, v]) => ({ id, en: LOOK_EN[id] || id, score: v }));
    look.pool = pool;
    look.deltas = this.params.map(p => ({ key: p.key, zh: p.zh, def: p.def, val: params[p.key], d: Math.abs(params[p.key] - p.def) / Math.max(1e-6, (p.max ?? 1) - (p.min ?? 0)) }))
      .filter(q => q.d > 0.005).sort((a, b) => b.d - a.d).slice(0, 8);
    return look;
  }
  /* v11: one small view through the lens, then through each of several looks; RGBA bottom-up, like thumb().
     looks: [{id, params}]. For the judge to choose the film look. looks = null: the view as developed by the lens
     only (no film look) -- what the judge sees of every candidate room. All of it off screen. */
  rawThumb(scene, cam, w, h, exposure) { return this.lookThumbs(scene, cam, w, h, exposure, null)[0]; }
  lookThumbs(scene, cam, w, h, exposure, looks) {
    const R = this.R;
    // v12: one set of small targets per size, kept (v11 remade them whenever the size changed, twice per room)
    this.smBy = this.smBy || new Map();
    let sm = this.smBy.get(w + 'x' + h);
    if (!sm) {
      const s = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType }); s.depthTexture = new THREE.DepthTexture(w, h); s.depthTexture.type = THREE.UnsignedIntType;
      sm = { w, h, s, l: new THREE.WebGLRenderTarget(w, h), f: new THREE.WebGLRenderTarget(w, h) };
      this.smBy.set(w + 'x' + h, sm);
    }
    const keepRes = [this.lens.uniforms.res.value.clone(), this.filter.uniforms.res.value.clone()];
    R.toneMapping = THREE.NoToneMapping; R.outputColorSpace = THREE.LinearSRGBColorSpace;
    R.setRenderTarget(sm.s); R.render(scene, cam);
    const L = this.lens.uniforms;
    L.tCol.value = sm.s.texture; L.tDep.value = sm.s.depthTexture; L.near.value = cam.near; L.far.value = cam.far; L.res.value.set(w, h);
    L.focus.value = 3; L.aperture.value = 0.12; L.base.value = 0.3; L.exposure.value = exposure;
    this.quad.material = this.lens; R.setRenderTarget(sm.l); R.render(this.qs, this.qc);
    if (!looks) {
      if (this._async) { this._async.push(this.readAsync(sm.l, 0, 0, w, h).then(data => ({ data, w, h }))); L.res.value.copy(keepRes[0]); R.setRenderTarget(null); return []; }
      const buf = new Uint8Array(w * h * 4); R.readRenderTargetPixels(sm.l, 0, 0, w, h, buf);
      L.res.value.copy(keepRes[0]); R.setRenderTarget(null);
      return [{ data: buf, w, h }];
    }
    const F = this.filter.uniforms, keep = {}; for (const p of this.params) keep[p.key] = F['u_' + p.key].value;
    F.res.value.set(w, h); F.img.value = sm.l.texture; F.time.value = 0; F.bypass.value = 0;
    const out = [];
    for (const lk of looks) {
      for (const [k, v] of Object.entries(lk.params)) if (F['u_' + k]) F['u_' + k].value = v;
      this.quad.material = this.filter; R.setRenderTarget(sm.f); R.render(this.qs, this.qc);
      if (this._async) { const id = lk.id; this._async.push(this.readAsync(sm.f, 0, 0, w, h).then(data => ({ data, w, h, id }))); continue; }
      const buf = new Uint8Array(w * h * 4); R.readRenderTargetPixels(sm.f, 0, 0, w, h, buf); out.push({ data: buf, w, h, id: lk.id });
    }
    for (const [k, v] of Object.entries(keep)) F['u_' + k].value = v;
    L.res.value.copy(keepRes[0]); F.res.value.copy(keepRes[1]);
    R.setRenderTarget(null);
    return out;
  }
  /* v11: a depth image of a view (near = white, far = black, 1 / distance, stretched to 0..1), the way Depth
     Anything draws the film stills; for a judge with a depth part. RGBA bottom-up. */
  depthThumb(scene, cam, w, h) {
    if (!this.dispMat) this.dispMat = new THREE.ShaderMaterial({
      vertexShader: 'varying float vZ; void main(){ vec4 mv=modelViewMatrix*vec4(position,1.); vZ=-mv.z; gl_Position=projectionMatrix*mv; }',
      fragmentShader: 'varying float vZ; void main(){ float d=clamp(0.4/max(vZ,0.05),0.,1.); gl_FragColor=vec4(d,d,d,1.); }',
    });
    if (!this.dRT || this.dRT.width !== w || this.dRT.height !== h) { if (this.dRT) this.dRT.dispose(); this.dRT = new THREE.WebGLRenderTarget(w, h); }
    const R = this.R, keep = scene.overrideMaterial, fog = scene.fog, bg = scene.background, cc = R.getClearColor(new THREE.Color()), ca = R.getClearAlpha();
    scene.overrideMaterial = this.dispMat; scene.fog = null; scene.background = null;
    R.setRenderTarget(this.dRT); R.setClearColor(0x000000, 1); R.clear(); R.render(scene, cam);
    const stretch = buf => {
      let lo = 255, hi = 0; for (let i = 0; i < buf.length; i += 4) { lo = Math.min(lo, buf[i]); hi = Math.max(hi, buf[i]); }
      const k = 255 / Math.max(1, hi - lo); for (let i = 0; i < buf.length; i += 4) { const v = (buf[i] - lo) * k; buf[i] = buf[i + 1] = buf[i + 2] = v; buf[i + 3] = 255; }
      return { data: buf, w, h };
    };
    if (this._async) this._async.push(this.readAsync(this.dRT, 0, 0, w, h).then(stretch));
    const buf = this._async ? null : new Uint8Array(w * h * 4); if (buf) R.readRenderTargetPixels(this.dRT, 0, 0, w, h, buf);
    R.setRenderTarget(null); R.setClearColor(cc, ca);
    scene.overrideMaterial = keep; scene.fog = fog; scene.background = bg;
    return buf ? stretch(buf) : null;
  }

  /* v12: reading pixels back without stopping the page. The copy is queued on the graphics card into a buffer
     (WebGL2 pixel-pack buffer), then the page carries on until a fence says it is done; v11 waited (readPixels) for
     every small view, which held the page still for seconds per stage. fb: a render target, or null (the canvas). */
  readAsync(fb, x, y, w, h) {
    const R = this.R, gl = R.getContext();
    R.setRenderTarget(fb);
    const pbo = gl.createBuffer();
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo); gl.bufferData(gl.PIXEL_PACK_BUFFER, w * h * 4, gl.STREAM_READ);
    gl.readPixels(x, y, w, h, gl.RGBA, gl.UNSIGNED_BYTE, 0);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush();
    return new Promise((res, rej) => {
      (this.reads || (this.reads = [])).push({ pbo, sync, w, h, res, rej });
      if (!this.polling) { this.polling = true; setTimeout(() => this.pollReads(), 0); }
    });
  }
  // every waiting read-back, in the order asked; all those whose fence has passed are collected in one go (so the
  // page meets the graphics card once per batch, not once per view)
  pollReads() {
    const gl = this.R.getContext(), q = this.reads;
    let k = 0;
    while (k < q.length) {
      const st = gl.clientWaitSync(q[k].sync, 0, 0);
      if (st === gl.TIMEOUT_EXPIRED) break;
      k++;
    }
    for (const r of q.splice(0, k)) {
      gl.deleteSync(r.sync);
      const buf = new Uint8Array(r.w * r.h * 4);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, r.pbo); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, buf); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      gl.deleteBuffer(r.pbo); r.res(buf);
    }
    if (q.length) setTimeout(() => this.pollReads(), 4); else this.polling = false;
  }
  // the same views as rawThumb / lookThumbs / depthThumb, rendered now and read back later (all queued at once)
  lookThumbsAsync(scene, cam, w, h, exposure, looks) {
    this._async = []; try { this.lookThumbs(scene, cam, w, h, exposure, looks); } finally { var q = this._async; this._async = null; }
    return Promise.all(q);
  }
  rawThumbAsync(scene, cam, w, h, exposure) { return this.lookThumbsAsync(scene, cam, w, h, exposure, null).then(a => a[0]); }
  depthThumbAsync(scene, cam, w, h) {
    this._async = []; try { this.depthThumb(scene, cam, w, h); } finally { var q = this._async; this._async = null; }
    return q[0];
  }
  /* v12: a plain view (ACES, as thumb() draws it) made off screen through the same shaders the room is shown with,
     tone-mapped by a small pass of our own (three's ACES), read back later: for metering the cover's rooms. thumb()
     drew to the canvas with three's tone mapping on, which is another set of shaders to compile for every room. */
  acesThumbAsync(scene, cam, w, h, exposure) {
    const R = this.R, key = 'aces' + w + 'x' + h;
    this.smBy = this.smBy || new Map();
    let t = this.smBy.get(key);
    if (!t) { t = { s: new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType }), o: new THREE.WebGLRenderTarget(w, h) }; this.smBy.set(key, t); }
    if (!this.aces) this.aces = new THREE.ShaderMaterial({ uniforms: { t: { value: null }, ex: { value: 1 } }, vertexShader: QUAD_V, depthTest: false, depthWrite: false,
      fragmentShader: `uniform sampler2D t; uniform float ex; varying vec2 vUv;
        vec3 rrt(vec3 v){ vec3 a = v * (v + 0.0245786) - 0.000090537; vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081; return a / b; }
        void main(){
          const mat3 I = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));
          const mat3 O = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));
          vec3 c = clamp(O * rrt(I * (texture2D(t, vUv).rgb * ex / 0.6)), 0., 1.);
          c = mix(pow(c, vec3(1. / 2.4)) * 1.055 - 0.055, c * 12.92, vec3(lessThanEqual(c, vec3(0.0031308))));
          gl_FragColor = vec4(c, 1.);
        }` });
    R.toneMapping = THREE.NoToneMapping; R.outputColorSpace = THREE.LinearSRGBColorSpace;
    R.setRenderTarget(t.s); R.render(scene, cam);
    this.aces.uniforms.t.value = t.s.texture; this.aces.uniforms.ex.value = exposure;
    this.quad.material = this.aces; R.setRenderTarget(t.o); R.render(this.qs, this.qc);
    const p = this.readAsync(t.o, 0, 0, w, h);
    R.setRenderTarget(null);
    return p;
  }
  // one plain view (ACES, no film look) drawn into a cell of the canvas, read back later
  thumbAsync(scene, cam, x, y, w, h, exposure) {
    const R = this.R;
    R.setRenderTarget(null);
    R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = exposure; R.outputColorSpace = THREE.SRGBColorSpace;
    R.setScissorTest(true); R.setViewport(x, y, w, h); R.setScissor(x, y, w, h);
    R.render(scene, cam);
    const p = this.readAsync(null, x, y, w, h);
    R.setScissorTest(false); R.setViewport(0, 0, this.w, this.h);
    R.toneMapping = THREE.NoToneMapping; R.outputColorSpace = THREE.LinearSRGBColorSpace;
    return p;
  }

  render(scene, cam, U) {
    const R = this.R;
    R.toneMapping = THREE.NoToneMapping; R.outputColorSpace = THREE.LinearSRGBColorSpace;
    R.setRenderTarget(this.rtS); R.render(scene, cam);
    const L = this.lens.uniforms;
    L.tCol.value = this.rtS.texture; L.tDep.value = this.rtS.depthTexture; L.near.value = cam.near; L.far.value = cam.far;
    L.focus.value = U.focus; L.aperture.value = U.aperture; L.base.value = U.base; L.exposure.value = U.exposure;
    this.quad.material = this.lens; R.setRenderTarget(this.rtL); R.render(this.qs, this.qc);
    const F = this.filter.uniforms; F.img.value = this.rtL.texture; F.time.value = U.time; F.bypass.value = this.bypass ? 1 : 0;
    this.quad.material = this.filter; R.setRenderTarget(this.rtF); R.render(this.qs, this.qc);
    const Pp = this.paper.uniforms; Pp.t.value = this.rtF.texture; Pp.vis.value = U.vis; Pp.seed.value = U.seed; Pp.time.value = U.time; Pp.edgeW.value = U.edge ?? 0.09; Pp.tDep.value = this.rtS.depthTexture; Pp.mask.value = U.mask ? 1 : 0;
    this.quad.material = this.paper; R.setRenderTarget(null); R.render(this.qs, this.qc);
  }

  /* eyes closed: draw a scene as it is (no lens, no film), antialiased through the multisampled target */
  drawPlain(scene, cam) {
    const R = this.R;
    R.toneMapping = THREE.NoToneMapping; R.outputColorSpace = THREE.LinearSRGBColorSpace;
    R.setRenderTarget(this.rtS); R.setClearColor(new THREE.Color(...PAPER), 1); R.clear(); R.render(scene, cam);
    this.copy.uniforms.t.value = this.rtS.texture; this.quad.material = this.copy; R.setRenderTarget(null); R.render(this.qs, this.qc);
  }

  clearToPaper() { const R = this.R; R.setRenderTarget(null); R.setScissorTest(false); R.setViewport(0, 0, this.w, this.h); R.setClearColor(new THREE.Color(...PAPER), 1); R.clear(); }

  /* draw one plain view (ACES, no film look) into a cell of the canvas and read it back */
  thumb(scene, cam, x, y, w, h, exposure) {
    const R = this.R;
    R.setRenderTarget(null);
    R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = exposure; R.outputColorSpace = THREE.SRGBColorSpace;
    R.setScissorTest(true); R.setViewport(x, y, w, h); R.setScissor(x, y, w, h);
    R.render(scene, cam);
    const gl = R.getContext(), buf = new Uint8Array(w * h * 4);
    gl.readPixels(x, y, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    R.setScissorTest(false); R.setViewport(0, 0, this.w, this.h);
    R.toneMapping = THREE.NoToneMapping; R.outputColorSpace = THREE.LinearSRGBColorSpace;
    return buf;
  }
}

/* the nine colour / composition features of the pilot RankNet (training/train.py), computed on a render */
export function features(buf, w, h) {
  const n = w * h, L = new Float32Array(n);
  let sL = 0, sW = 0, sS = 0, dark = 0;
  for (let i = 0; i < n; i++) {
    const r = buf[i * 4] / 255, g = buf[i * 4 + 1] / 255, b = buf[i * 4 + 2] / 255;
    const l = 0.299 * r + 0.587 * g + 0.114 * b; L[i] = l; sL += l; sW += r - b;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b); sS += mx > 0 ? (mx - mn) / mx : 0; if (l < 0.15) dark++;
  }
  const mL = sL / n; let v = 0; for (let i = 0; i < n; i++) v += (L[i] - mL) ** 2;
  let sE = 0, low = 0;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    let e = 8 * L[i] - L[i - 1] - L[i + 1] - L[i - w] - L[i + w] - L[i - w - 1] - L[i - w + 1] - L[i + w - 1] - L[i + w + 1];
    e = Math.max(0, Math.min(1, e)); sE += e; if (e < 0.04) low++;
  }
  const ne = (w - 2) * (h - 2);
  let c = 0, cn = 0, top = 0, bot = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const l = L[y * w + x];
    if (y >= h / 4 && y < 3 * h / 4 && x >= w / 4 && x < 3 * w / 4) { c += l; cn++; }
    if (y >= h / 2) top += l; else bot += l;               // readPixels rows run bottom-up
  }
  return [mL, sW / n, sS / n, Math.sqrt(v / n), dark / n, sE / ne, c / cn - mL, low / ne, (top - bot) / (n / 2)];
}
export const FEATURE_NAMES = ['brightness', 'warmth', 'saturation', 'contrast', 'dark ratio', 'clutter', 'centre vs edge', 'empty space (low texture)', 'depth (top vs bottom)'];
// the pilot model's weights are keyed by the original (Chinese) feature names from training/train.py
export const FEATURE_KEYS = ['亮度', '暖度', '饱和度', '对比度', '暗部比例', '杂乱度', '中心亮度差', '留白（低纹理面积）', '画面纵深（上下亮度差）'];
export function scoreViews(feats, weights) {
  const k = FEATURE_NAMES.length, n = feats.length, mu = new Array(k).fill(0), sd = new Array(k).fill(0);
  for (const f of feats) f.forEach((v, j) => { mu[j] += v / n; });
  for (const f of feats) f.forEach((v, j) => { sd[j] += (v - mu[j]) ** 2 / n; });
  const w = FEATURE_KEYS.map((key, j) => weights[key] ?? weights[FEATURE_NAMES[j]] ?? 0);
  return feats.map(f => f.reduce((s, v, j) => s + w[j] * (v - mu[j]) / (Math.sqrt(sd[j]) || 1), 0));
}
