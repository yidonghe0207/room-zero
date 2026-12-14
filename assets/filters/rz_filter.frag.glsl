// Room Zero filter shader - one parametric post-process for every filter look.
// WebGL1 / GLSL ES 1.0. Input: display-referred (sRGB) image in `img`. Shared by filter_lab.html and
// the experience page. Uniform declarations (one `uniform float u_<param>;` per parameter in
// filter_params.json) are prepended by the host page; this file only uses them.
//
//  pipeline: camera geometry (frame, half-frame diptych, fisheye) -> uv effects (pixelate, warp, glitch,
//            rain) -> sampling (blur / painterly / chroma, tilt-shift) -> bloom, glow, sparkle, ink edges
//            -> grade() [pointwise, baked into the .cube LUT] -> fog, posterize + dither, halftone
//            -> overlays (light leak, petals) -> vignette, gate, grain, dust, scanlines, date stamp,
//            letterbox -> instant-film frame
//  The camera group follows how Dazz-style camera apps build a look: LUT + grain + halation + light leak
//  textures + date stamp + frame; here every part is procedural so it stays one shader.
precision highp float;
uniform sampler2D img;
uniform vec2 res;          // output size in pixels
uniform float time;        // seconds (animation: rain, petals, glitch, grain)
uniform float lutMode;     // 1 = output grade(input) only (LUT baking)
uniform float bypass;      // 1 = show the unfiltered image
varying vec2 vUv;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec2 hash2(vec2 p) { return vec2(hash(p), hash(p + 19.19)); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y);
}
vec3 hue(float h) { h = fract(h / 360.0); return clamp(abs(mod(h * 6.0 + vec3(0, 4, 2), 6.0) - 3.0) - 1.0, 0.0, 1.0); }
vec3 hsv(float h, float s, float v) { return v * mix(vec3(1.0), hue(h), s); }
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float px() { return res.y / 720.0; }                     // pixel sizes are given for a 720 px tall frame
vec3 tex(vec2 u) { return texture2D(img, clamp(u, 0.5 / res, 1.0 - 0.5 / res)).rgb; }
float bayer2(vec2 a) { a = floor(a); return fract(dot(a, vec2(0.5, a.y * 0.75))); }
float bayer4(vec2 a) { return bayer2(0.5 * a) * 0.25 + bayer2(a); }

// ---------------------------------------------------------------- pointwise colour grade (LUT part)
vec3 grade(vec3 c) {
  c *= exp2(u_exposure);
  c *= vec3(1.0 + 0.22 * u_temperature + 0.08 * u_tint, 1.0 - 0.12 * u_tint, 1.0 - 0.22 * u_temperature + 0.08 * u_tint);
  c = (c - 0.45) * u_contrast + 0.45;
  c -= u_highlights * 0.55 * max(c - 0.55, 0.0);
  float l = luma(c);
  c = mix(vec3(l), c, u_saturation);
  c = mix(c, vec3(luma(c)), u_mono);                      // black & white first, so split toning can tint it
  float sh = 1.0 - smoothstep(0.0, 0.55, l), hi = smoothstep(0.45, 1.0, l);
  vec3 ts = hue(u_shadow_hue), th = hue(u_highlight_hue);
  c += (ts - luma(ts)) * u_shadow_tint * sh * 0.45 + (th - luma(th)) * u_highlight_tint * hi * 0.45;
  c = u_fade + c * (1.0 - u_fade);
  return clamp(c, 0.0, 1.0);
}

// ---------------------------------------------------------------- spatial helpers
vec3 disk(vec2 u, float r) {                              // 32-tap golden-angle disc blur, r in px
  if (r < 0.5) return tex(u);
  vec3 a = vec3(0.0); float rot = hash(u * res) * 6.2831;
  for (int i = 0; i < 32; i++) {
    float fi = float(i), rr = sqrt((fi + 0.5) / 32.0) * r, an = fi * 2.39996 + rot;
    a += tex(u + vec2(cos(an), sin(an)) * rr / res);
  }
  return a / 32.0;
}
vec3 bright(vec2 u, float r, float thr) {                 // thresholded disc = bloom source
  vec3 a = vec3(0.0); float rot = hash(u * res + 3.1) * 6.2831;
  for (int i = 0; i < 32; i++) {
    float fi = float(i), rr = sqrt((fi + 0.5) / 32.0) * r, an = fi * 2.39996 + rot;
    vec3 c = tex(u + vec2(cos(an), sin(an)) * rr / res);
    a += max(c - thr, 0.0) / max(1.0 - thr, 0.05);
  }
  return a / 32.0;
}
vec3 kuwahara(vec2 u, float R, float step) {              // 4-sector Kuwahara = painterly flattening
  vec3 m0 = vec3(0.0), m1 = vec3(0.0), m2 = vec3(0.0), m3 = vec3(0.0);
  vec3 s0 = vec3(0.0), s1 = vec3(0.0), s2 = vec3(0.0), s3 = vec3(0.0);
  float n = 0.0;
  for (int j = 0; j <= 8; j++) for (int i = 0; i <= 8; i++) {
    if (float(i) > R || float(j) > R) continue;
    vec2 o = vec2(float(i), float(j)) * step / res;
    vec3 a = tex(u + vec2(-o.x, -o.y)), b = tex(u + vec2(o.x, -o.y)), c = tex(u + vec2(-o.x, o.y)), d = tex(u + o);
    m0 += a; s0 += a * a; m1 += b; s1 += b * b; m2 += c; s2 += c * c; m3 += d; s3 += d * d; n += 1.0;
  }
  m0 /= n; m1 /= n; m2 /= n; m3 /= n;
  float v0 = dot(s0 / n - m0 * m0, vec3(1)), v1 = dot(s1 / n - m1 * m1, vec3(1));
  float v2 = dot(s2 / n - m2 * m2, vec3(1)), v3 = dot(s3 / n - m3 * m3, vec3(1));
  vec3 c = m0; float v = v0;
  if (v1 < v) { v = v1; c = m1; } if (v2 < v) { v = v2; c = m2; } if (v3 < v) { c = m3; }
  return c;
}
float sobel(vec2 u) {
  vec2 e = vec2(1.0, 1.0) * max(1.0, px()) / res;
  float tl = luma(tex(u + e * vec2(-1, 1))), t = luma(tex(u + e * vec2(0, 1))), tr = luma(tex(u + e * vec2(1, 1)));
  float l = luma(tex(u + e * vec2(-1, 0))), r = luma(tex(u + e * vec2(1, 0)));
  float bl = luma(tex(u + e * vec2(-1, -1))), b = luma(tex(u + e * vec2(0, -1))), br = luma(tex(u + e * vec2(1, -1)));
  float gx = tr + 2.0 * r + br - tl - 2.0 * l - bl, gy = tl + 2.0 * t + tr - bl - 2.0 * b - br;
  return length(vec2(gx, gy));
}

// ---------------------------------------------------------------- overlays
float raindrops(vec2 u, out vec2 off, out float rim) {
  vec2 asp = vec2(res.x / res.y, 1.0);
  float mask = 0.0; off = vec2(0.0); rim = 0.0;
  for (int L = 0; L < 3; L++) {
    float fl = float(L), sc = (9.0 + fl * 9.0) / u_rain_size;
    vec2 p = u * asp * sc + vec2(fl * 3.7, -time * 0.02 * fl);
    vec2 id = floor(p), f = fract(p) - 0.5, rnd = hash2(id + fl * 7.0);
    if (rnd.x > u_rain * (0.9 - fl * 0.2)) continue;
    vec2 c = (hash2(id + 4.1) - 0.5) * 0.55;
    float r = 0.1 + 0.2 * hash(id + 3.3);
    vec2 d = f - c; d.y *= 1.0 + 0.35 * hash(id + 8.8);
    float dist = length(d), m = smoothstep(r, r * 0.75, dist);
    off += -d * m * 2.2 / sc / asp;
    rim += smoothstep(r * 0.55, r, dist) * m;
    mask = max(mask, m);
  }
  return mask;
}
float petal(vec2 u, out float shade) {
  vec2 asp = vec2(res.x / res.y, 1.0);
  float m = 0.0; shade = 0.0;
  for (int L = 0; L < 3; L++) {
    float fl = float(L), sc = (4.0 + fl * 4.0) / u_petal_size;
    vec2 p = u * asp * sc + vec2(time * 0.05 * (1.0 + fl), time * 0.12 * (1.0 + fl * 0.5));
    vec2 id = floor(p), f = fract(p) - 0.5;
    if (hash(id + fl * 11.0) > u_petals * 0.8) continue;
    vec2 c = (hash2(id + 2.0) - 0.5) * 0.6;
    float a = hash(id + 5.0) * 6.2831 + time * 0.6;
    vec2 d = f - c; d = mat2(cos(a), -sin(a), sin(a), cos(a)) * d;
    float e = length(d / vec2(0.16, 0.08)) ;
    float soft = 0.15 + 0.25 * (2.0 - fl);                 // nearer layers are larger and blurrier
    float k = smoothstep(1.0, 1.0 - soft, e) * (0.65 + 0.35 * fl / 2.0);
    if (k > m) { m = k; shade = d.x * 3.0; }
  }
  return m;
}

// ---------------------------------------------------------------- date stamp (7-segment, like a film camera)
float segd(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)); }
float bitOf(float n, float i) { return mod(floor(n / pow(2.0, i)), 2.0); }
float digit(vec2 p, float d) {                            // p in a 0.5 x 1 cell; bits = a b c d e f g (6..0)
  float code = d < 0.5 ? 126.0 : d < 1.5 ? 48.0 : d < 2.5 ? 109.0 : d < 3.5 ? 121.0 : d < 4.5 ? 51.0 :
               d < 5.5 ? 91.0 : d < 6.5 ? 95.0 : d < 7.5 ? 112.0 : d < 8.5 ? 127.0 : 123.0;
  p.x -= p.y * 0.12;                                      // italic, like the LCD stamps
  float m = 1e3;
  if (bitOf(code, 6.0) > 0.5) m = min(m, segd(p, vec2(0.0, 1.0), vec2(0.5, 1.0)));
  if (bitOf(code, 5.0) > 0.5) m = min(m, segd(p, vec2(0.5, 1.0), vec2(0.5, 0.5)));
  if (bitOf(code, 4.0) > 0.5) m = min(m, segd(p, vec2(0.5, 0.5), vec2(0.5, 0.0)));
  if (bitOf(code, 3.0) > 0.5) m = min(m, segd(p, vec2(0.0, 0.0), vec2(0.5, 0.0)));
  if (bitOf(code, 2.0) > 0.5) m = min(m, segd(p, vec2(0.0, 0.0), vec2(0.0, 0.5)));
  if (bitOf(code, 1.0) > 0.5) m = min(m, segd(p, vec2(0.0, 0.5), vec2(0.0, 1.0)));
  if (bitOf(code, 0.0) > 0.5) m = min(m, segd(p, vec2(0.0, 0.5), vec2(0.5, 0.5)));
  return m;
}
float stamp(vec2 uv, float aspect) {                      // "26 12 12" in the lower right corner -> distance
  float hgt = 0.042, adv = 0.82;                          // digit height (frame heights), advance (heights)
  vec2 p = (uv - vec2(1.0 - 0.05 / aspect, 0.06)) * vec2(aspect, 1.0) / hgt;
  p.x += 8.0 * adv;                                       // 8 characters wide, right aligned
  float m = 1e3;
  for (int i = 0; i < 8; i++) {
    float fi = float(i);
    if (fi == 2.0 || fi == 5.0) continue;                 // spaces
    float d = fi == 0.0 ? 2.0 : fi == 1.0 ? 6.0 : fi == 3.0 ? 1.0 : fi == 4.0 ? 2.0 : fi == 6.0 ? 1.0 : 2.0;
    m = min(m, digit(p - vec2(fi * adv, 0.0), d));
  }
  return m;
}

void main() {
  vec2 u = vUv;
  if (lutMode > 0.5) { gl_FragColor = vec4(grade(texture2D(img, u).rgb), 1.0); return; }
  if (bypass > 0.5) { gl_FragColor = vec4(tex(u), 1.0); return; }
  float P = px();
  float aspect = res.x / res.y;

  // ---- camera geometry: instant-film frame -> content uv, half-frame diptych, fisheye
  vec2 lo = vec2(u_frame / aspect, u_frame + u_frame_bottom), hi = vec2(1.0 - u_frame / aspect, 1.0 - u_frame);
  bool inFrame = u_frame + u_frame_bottom <= 0.0 || (u.x > lo.x && u.x < hi.x && u.y > lo.y && u.y < hi.y);
  vec2 uv0 = u;                                            // content coordinates (used by the overlays)
  if (u_frame + u_frame_bottom > 0.0) {                    // photo fills the window, cropped, not stretched
    uv0 = (u - lo) / (hi - lo);
    float ac = aspect * (hi.x - lo.x) / (hi.y - lo.y);
    u = uv0;
    if (ac < aspect) u.x = 0.5 + (u.x - 0.5) * ac / aspect; else u.y = 0.5 + (u.y - 0.5) * aspect / ac;
    aspect = ac;
  }
  float gapMask = 0.0;
  if (u_halfframe > 0.5) {                                 // two vertical frames on one 35 mm frame
    float g = 0.012, side = step(0.5, u.x);
    float lx = side < 0.5 ? u.x / (0.5 - g) : (u.x - 0.5 - g) / (0.5 - g);
    gapMask = step(0.5 - g, u.x) * step(u.x, 0.5 + g);
    u.x = (side < 0.5 ? 0.08 : 0.42) + clamp(lx, 0.0, 1.0) * 0.5;
  }
  if (u_fisheye > 0.0) {                                   // barrel distortion, corners stay corners
    vec2 d = (u - 0.5) * 2.0 * vec2(aspect, 1.0) / sqrt(aspect * aspect + 1.0);
    float k = u_fisheye * 1.6;
    d *= (1.0 + k * dot(d, d)) / (1.0 + k);
    u = 0.5 + d * sqrt(aspect * aspect + 1.0) / (2.0 * vec2(aspect, 1.0));
  }

  // ---- uv effects
  vec2 cellPx = vec2(max(u_pixelate * P, 1.0));
  if (u_pixelate >= 1.0) u = (floor(u * res / cellPx) + 0.5) * cellPx / res;
  if (u_warp > 0.0) {
    vec2 q = u * vec2(aspect, 1.0) * u_warp_scale;
    float a = vnoise(q) * 6.2831 * 2.0;
    u += vec2(cos(a), sin(a)) * u_warp * 0.006 * (0.6 + vnoise(q * 2.3 + 7.0));
  }
  if (u_glitch > 0.0) {
    float tt = floor(time * 8.0);
    float rows = 6.0 + 30.0 * hash(vec2(tt, 1.0));
    float row = floor(u.y * rows);
    float r = hash(vec2(row, tt));
    if (r < u_glitch * 0.45) u.x += (hash(vec2(row, tt + 3.1)) - 0.5) * 0.18 * u_glitch;
    vec2 blk = floor(u * vec2(12.0, 7.0) + tt);
    if (hash(blk) < u_glitch * 0.12) u = fract(u + (hash2(blk + 9.0) - 0.5) * 0.08 * u_glitch);
  }
  vec2 roff = vec2(0.0); float rrim = 0.0, rmask = 0.0;
  if (u_rain > 0.0) rmask = raindrops(u, roff, rrim);

  // ---- sampling
  vec2 dir = (u - 0.5) * vec2(aspect, 1.0);
  vec2 ca = dir * (u_chroma + u_glitch * 6.0) * P / res.y * 1.2;
  vec3 c;
  if (u_painterly >= 1.0) {
    c = kuwahara(u, floor(u_painterly), 1.0 + u_blur * 0.25);
    if (u_chroma > 0.0) { c.r = mix(c.r, tex(u + ca).r, 0.6); c.b = mix(c.b, tex(u - ca).b, 0.6); }
  } else if (u_blur * P >= 0.5) {
    float r = u_blur * P;
    c = disk(u, r);
    if (length(ca) > 0.0) { c.r = disk(u + ca, r).r; c.b = disk(u - ca, r).b; }
  } else {
    c = tex(u);
    if (length(ca) > 0.0) { c.r = tex(u + ca).r; c.b = tex(u - ca).b; }
  }
  if (u_tiltshift > 0.0) {                                 // miniature look: blur outside a horizontal band
    float dd = abs(uv0.y - u_tiltshift_pos) - u_tiltshift_width * 0.5;
    float tsa = smoothstep(0.0, 0.22, dd) * u_tiltshift;
    if (tsa > 0.0) c = mix(c, disk(u, 14.0 * P * u_tiltshift), tsa);
  }
  if (u_edgeblur > 0.0) {                                  // smeared edges, sharp centre (vaseline on the lens)
    float dd = length((uv0 - 0.5) * vec2(aspect, 1.0)) - 0.22;
    float eba = smoothstep(0.0, 0.35, dd) * u_edgeblur;
    if (eba > 0.0) c = mix(c, disk(u, 16.0 * P * u_edgeblur), eba);
  }
  if (u_ghost > 0.0) {                                     // a mirrored, enlarged, soft second image (screen)
    vec2 gu = vec2(1.0 - u.x, u.y);
    gu = 0.5 + (gu - 0.5) / 1.18 + vec2(0.04, -0.02);
    vec3 gc = disk(gu, 5.0 * P);
    c = 1.0 - (1.0 - c) * (1.0 - gc * u_ghost * 0.7);
  }
  if (u_rain > 0.0) {                                      // drops show a sharp, inverted view
    vec3 drop = tex(u + roff);
    c = mix(c, drop * 1.05, rmask);
    c += rrim * 0.25 * u_rain;
  }

  // ---- light
  if (u_bloom > 0.0) {
    vec3 b = bright(u, u_bloom_radius * P, u_bloom_threshold);
    c += b * u_bloom * mix(vec3(1.0), hue(u_bloom_hue) * 1.4, u_bloom_tint);
  }
  if (u_glow > 0.0) {
    vec3 g = disk(u, max(u_blur * 2.0, 10.0) * P);
    c = mix(c, 1.0 - (1.0 - c) * (1.0 - g), u_glow);
  }
  if (u_sparkle > 0.0) {
    vec3 s = vec3(0.0);
    for (int k = 0; k < 4; k++) {
      float an = 0.785 + float(k) * 1.5708;
      vec2 d = vec2(cos(an), sin(an)) * 2.0 * P / res;
      for (int i = 1; i <= 12; i++) {
        vec3 t = tex(u + d * float(i));
        s += max(t - 0.82, 0.0) * (1.0 - float(i) / 13.0);
      }
    }
    c += s * u_sparkle * 0.9;
  }
  if (u_edges > 0.0) {
    float ink = smoothstep(0.12, 0.45, sobel(u)) * u_edges;
    c = mix(c, vec3(0.06, 0.05, 0.05), ink);
  }

  // ---- colour
  c = grade(c);

  if (u_fog > 0.0) {
    float w = clamp(1.0 + u_fog_gradient * (u.y - 0.5) * 2.0, 0.0, 2.0);
    float a = clamp(u_fog * w * (0.75 + 0.25 * (1.0 - luma(c))), 0.0, 1.0);
    c = mix(c, hsv(u_fog_hue, u_fog_sat, u_fog_value), a);
  }
  if (u_posterize >= 2.0) {
    float n = floor(u_posterize) - 1.0;
    vec2 dp = u_pixelate >= 1.0 ? floor(u * res / cellPx) : floor(gl_FragCoord.xy / max(P, 1.0));
    c = floor(c * n + 0.5 + (bayer4(dp) - 0.5) * u_dither) / n;
  }
  if (u_halftone > 0.0) {
    float s = u_halftone_size * P;
    vec2 g = mat2(0.7071, -0.7071, 0.7071, 0.7071) * gl_FragCoord.xy / s;
    float d = length(fract(g) - 0.5);
    float r = sqrt(clamp(1.0 - luma(c), 0.0, 1.0)) * 0.62;
    float inside = smoothstep(r + 0.06, r - 0.06, d);
    c = mix(c, mix(c * 1.12 + 0.04, c * 0.3, inside), u_halftone);
  }

  // ---- overlays
  if (u_leak > 0.0) {
    vec2 ld = vec2(cos(radians(u_leak_angle)), sin(radians(u_leak_angle)));
    float t = dot((uv0 - 0.5) * vec2(aspect, 1.0), ld) / (0.5 * aspect + 0.5) * 0.5 + 0.5;
    t += (vnoise(uv0 * 3.0 + time * 0.05) - 0.5) * 0.25;
    float m = smoothstep(1.0 - u_leak_size, 1.05, t);
    vec3 lc = mix(hue(u_leak_hue), vec3(1.0, 0.95, 0.85), smoothstep(0.6, 1.0, m));
    c = 1.0 - (1.0 - c) * (1.0 - lc * m * u_leak);
  }
  if (u_petals > 0.0) {
    float sh; float m = petal(uv0, sh);
    vec3 pc = hsv(u_petal_hue, 0.35, 1.0) * (0.85 + 0.15 * sh);
    c = mix(c, pc, m);
  }

  // ---- lens / film
  vec2 vc = (uv0 - 0.5) * vec2(aspect, 1.0) / sqrt(aspect * aspect * 0.25 + 0.25);
  c *= 1.0 - u_vignette * smoothstep(0.35, 1.05, length(vc));
  if (u_gate > 0.0) {                                      // rounded film gate (Super 8 / old projector)
    vec2 q = abs(uv0 - 0.5) * 2.0 - vec2(1.0 - 0.16 / aspect, 0.84);
    float sd = length(max(q * vec2(aspect, 1.0), 0.0)) - 0.16;
    c *= 1.0 - u_gate * smoothstep(-0.04, 0.03, sd);
  }
  if (u_fisheye_circle > 0.0) {                            // circular fisheye image
    float rr = length((uv0 - 0.5) * vec2(aspect, 1.0));
    c *= 1.0 - u_fisheye_circle * smoothstep(0.49, 0.5, rr);
  }
  if (u_halfframe > 0.5) c = mix(c, vec3(0.04), gapMask);
  if (u_grain > 0.0) {
    vec2 g = floor(gl_FragCoord.xy / max(u_grain_size * P, 1.0));
    float tt = floor(time * 24.0);
    vec3 n = vec3(hash(g + tt), hash(g + tt + 17.0), hash(g + tt + 41.0)) - 0.5;
    n = mix(vec3(n.r), n, u_grain_color);
    float l = luma(c);
    c += n * u_grain * 0.32 * (0.35 + 2.6 * l * (1.0 - l));
  }
  if (u_dust > 0.0) {                                      // dust specks + vertical scratches, re-rolled per frame
    float tt = floor(time * 12.0);
    vec2 g = uv0 * vec2(aspect, 1.0) * 26.0;
    vec2 id = floor(g), f = fract(g) - (hash2(id + tt) * 0.6 + 0.2);
    float h = hash(id + tt * 1.7);
    if (h < u_dust * 0.07) {
      float r = (0.04 + 0.1 * hash(id + 5.0)) * (1.0 + step(0.8, hash(id + 9.0)) * 1.5);
      float dm = smoothstep(r, r * 0.4, length(f * vec2(1.0, 0.6 + hash(id + 2.0))));
      c = mix(c, hash(id + 3.0) < 0.75 ? vec3(0.06) : vec3(0.95), dm * 0.85);
    }
    for (int k = 0; k < 3; k++) {
      float fk = float(k);
      if (hash(vec2(tt, fk + 0.5)) > u_dust * 0.8) continue;
      float x = hash(vec2(tt * 0.37, fk)) + sin(uv0.y * 9.0 + fk) * 0.002;
      float w = (0.6 + hash(vec2(fk, tt))) * P / res.x;
      c *= 1.0 - 0.45 * u_dust * smoothstep(w * 1.5, 0.0, abs(uv0.x - x));
    }
  }
  if (u_scanlines > 0.0) c *= 1.0 - u_scanlines * 0.35 * (0.5 + 0.5 * sin(gl_FragCoord.y * 3.14159 / max(1.5 * P, 1.0)));
  if (u_datestamp > 0.0) {                                 // orange LCD date (white with sat 0, e.g. CCTV)
    float d = stamp(uv0, aspect);
    vec3 sc = hsv(u_datestamp_hue, u_datestamp_sat, 1.0);
    float core = smoothstep(0.075, 0.035, d), halo = smoothstep(0.32, 0.0, d);
    c = 1.0 - (1.0 - c) * (1.0 - sc * halo * 0.35 * u_datestamp);
    c = mix(c, sc, core * u_datestamp);
  }
  if (abs(uv0.y - 0.5) > 0.5 - u_letterbox) c = vec3(0.0);
  if (!inFrame) {                                          // instant-film border, slightly uneven paper
    vec3 paper = mix(vec3(u_frame_value), vec3(u_frame_value) * vec3(1.0, 0.96, 0.86), u_frame_warm);
    c = paper * (0.97 + 0.03 * vnoise(vUv * res / (6.0 * max(P, 1.0))));
  }
  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}
