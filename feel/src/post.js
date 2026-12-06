// FEEL — the post-process shader (WebGL). The game draws at its native resolution into offscreen
// canvases: the scene (with a 1 px margin all round), a light map, and the HUD. This pass:
//   * lights the scene with the light map (ambient + torches + flashes + a faint light on the knight),
//     with headroom so torch-lit ground can glow brighter than its own colours
//   * keeps hot pixels hot: flames, eyes, sparks, slashes and spores are self-lit, not darkened
//   * blooms what's bright (a small blur chain at half resolution)
//   * grades: cool deep shadows, warm light, a touch more contrast and saturation, a vignette,
//     (no film grain)
//   * scales up to the screen with nearest sampling, shifted by the camera's fraction of a pixel, so
//     the world scrolls smoothly instead of jumping a whole art pixel at a time
// If WebGL isn't there, the game falls back to the plain 2D path.
'use strict';

const Post = {
  ok: false, on: true, sat: 1, fade: 0, punch: 0,       // sat: colour (1 normal, 0 grey); fade: 0..1 toward black. The game may drive these (low health, death).
  init(canvas) {
    let gl = null;
    try { gl = canvas.getContext('webgl', { alpha: false, antialias: false, premultipliedAlpha: false, preserveDrawingBuffer: true }); } catch (e) { gl = null; }
    if (!gl) return false;
    this.gl = gl; this.cv = canvas;
    this.SW = W + 2; this.SH = H + 2; this.BW = Math.ceil(this.SW / 2); this.BH = Math.ceil(this.SH / 2);
    const vs = 'attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }';
    const head = 'precision highp float;\n';
    const LIT = `
      uniform sampler2D scene, light; uniform vec2 ssz;
      // hot: bright and strongly coloured (flames, eyes, cracks, spores, sparks), or almost pure white (slash cores).
      // Pale steel and bone are neither, so the knight's armour doesn't glow.
      float hotness(vec3 c) {
        float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b));
        return clamp(smoothstep(0.6, 0.88, mx) * smoothstep(0.3, 0.55, mx - mn) + smoothstep(0.9, 0.99, mn), 0.0, 1.0);
      }
      vec3 lit(vec2 tc) {                       // tc: scene pixel coordinates, top-down
        vec3 c = texture2D(scene, tc / ssz).rgb;
        vec3 L = texture2D(light, tc / ssz).rgb * 2.0;   // the map is stored at half, for headroom
        return mix(c * L, c * 1.06, hotness(c));        // hot pixels light themselves and keep their own colour
      }
      vec3 glow(vec2 tc) { vec3 c = texture2D(scene, tc / ssz).rgb; return lit(tc) * hotness(c); }`;
    this.pBright = this.prog(vs, head + LIT + `
      uniform vec2 bsz;
      void main() {
        vec2 tc = vec2(gl_FragCoord.x, bsz.y - gl_FragCoord.y) * 2.0;
        vec3 s = (glow(tc) + glow(tc + vec2(1.0, 0.0)) + glow(tc + vec2(0.0, 1.0)) + glow(tc + vec2(1.0, 1.0))) * 0.25;
        gl_FragColor = vec4(s, 1.0);
      }`);
    this.pBlur = this.prog(vs, head + `
      uniform sampler2D src; uniform vec2 bsz, dir;
      void main() {
        vec2 uv = gl_FragCoord.xy / bsz, d = dir / bsz;
        vec3 c = texture2D(src, uv).rgb * 0.227;
        c += (texture2D(src, uv + d * 1.385).rgb + texture2D(src, uv - d * 1.385).rgb) * 0.316;
        c += (texture2D(src, uv + d * 3.231).rgb + texture2D(src, uv - d * 3.231).rgb) * 0.070;
        gl_FragColor = vec4(c, 1.0);
      }`);
    this.pFinal = this.prog(vs, head + LIT + `
      uniform sampler2D bloom, hud; uniform vec2 osz, frac, hsz; uniform float t, bloomK, sat, fade, punch;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233)) + t * 0.0) * 43758.5453); }
      void main() {
        vec2 sp = vec2(gl_FragCoord.x, osz.y - gl_FragCoord.y) / osz * hsz;      // screen point in art pixels
        vec2 tc = floor(sp + vec2(1.0) + frac) + vec2(0.5);                       // the art pixel under it, camera sub-pixel shift applied
        vec3 c = lit(tc);
        if (punch > 0.004) {                                                      // a heavy blow: red and blue pull apart toward the edges for a few frames
          vec2 off = floor((sp / hsz - 0.5) * punch * 4.0 + 0.5);
          c.r = lit(tc + off).r; c.b = lit(tc - off).b;
        }
        vec2 buv = vec2((sp.x + 1.0 + frac.x) / ssz.x, 1.0 - (sp.y + 1.0 + frac.y) / ssz.y);
        c += texture2D(bloom, buv).rgb * bloomK;
        // over-bright light rolls off to white (keeping its hue), then the grade: a gentle S-curve, cool deep shadows and warm light, a little more colour
        float over = max(c.r, max(c.g, c.b));
        if (over > 1.0) c = mix(c / over, vec3(1.0), clamp((over - 1.0) * 0.6, 0.0, 0.7));
        c = c * (1.0 + c * 0.18) / (1.0 + c * 0.24) * 1.045;                    // a soft shoulder: highlights ease off instead of clipping
        float l = dot(c, vec3(0.3, 0.55, 0.15));
        c = mix(c, c * c * (3.0 - 2.0 * c), 0.22);
        c += vec3(-0.012, -0.006, 0.022) * (1.0 - smoothstep(0.0, 0.35, l)) + vec3(0.028, 0.012, -0.018) * smoothstep(0.45, 1.0, l);
        c = clamp(mix(vec3(l), c, 1.12 * sat), 0.0, 1.0) * (1.0 - fade);
        // a soft vignette (no grain: the picture stays clean)
        vec2 q = sp / hsz - 0.5; q.x *= hsz.x / hsz.y;
        c *= mix(1.0, 0.76, smoothstep(0.46, 1.05, length(q) * 1.15));
        vec4 h = texture2D(hud, vec2(floor(sp.x) + 0.5, floor(sp.y) + 0.5) / hsz);
        gl_FragColor = vec4(mix(clamp(c, 0.0, 1.0), h.rgb, h.a), 1.0);
      }`);
    if (!this.pBright || !this.pBlur || !this.pFinal) return false;
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    this.tScene = this.tex(gl.NEAREST); this.tLight = this.tex(gl.LINEAR); this.tHud = this.tex(gl.NEAREST);
    this.fA = this.fbo(this.BW, this.BH); this.fB = this.fbo(this.BW, this.BH);
    // the canvases the game draws into
    this.scene = makeCanvas(this.SW, this.SH); this.sctx = this.scene.getContext('2d'); this.sctx.imageSmoothingEnabled = false;
    this.light = makeCanvas(this.SW, this.SH); this.lctx = this.light.getContext('2d');
    this.hud = makeCanvas(W, H); this.hctx = this.hud.getContext('2d'); this.hctx.imageSmoothingEnabled = false;
    this.ok = true; return true;
  },
  prog(vs, fs) {
    const gl = this.gl, mk = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.warn(gl.getShaderInfoLog(s)); return null; } return s; };
    const v = mk(gl.VERTEX_SHADER, vs), f = mk(gl.FRAGMENT_SHADER, fs); if (!v || !f) return null;
    const p = gl.createProgram(); gl.attachShader(p, v); gl.attachShader(p, f); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.warn(gl.getProgramInfoLog(p)); return null; }
    p.u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i); p.u[a.name] = gl.getUniformLocation(p, a.name); }
    p.a = gl.getAttribLocation(p, 'p');
    return p;
  },
  tex(filter) {
    const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  },
  fbo(w, h) {
    const gl = this.gl, t = this.tex(gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { f, t, w, h };
  },
  upload(t, cv) { const gl = this.gl; gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv); },
  run(p, target, w, h, setup) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.f : null); gl.viewport(0, 0, w, h);
    gl.useProgram(p); gl.enableVertexAttribArray(p.a); gl.vertexAttribPointer(p.a, 2, gl.FLOAT, false, 0, 0);
    setup(p.u); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  },
  bind(unit, t, loc) { const gl = this.gl; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(loc, unit); },
  // fx, fy: the camera's fraction of an art pixel (0..1)
  draw(fx, fy, t) {
    const gl = this.gl;
    this.upload(this.tScene, this.scene); this.upload(this.tLight, this.light); this.upload(this.tHud, this.hud);
    const litU = u => { this.bind(0, this.tScene, u.scene); this.bind(1, this.tLight, u.light); gl.uniform2f(u.ssz, this.SW, this.SH); };
    this.run(this.pBright, this.fA, this.BW, this.BH, u => { litU(u); gl.uniform2f(u.bsz, this.BW, this.BH); });
    for (let k = 0; k < 3; k++) {                 // three widening passes: a tight glow with a broad soft halo under it
      this.run(this.pBlur, this.fB, this.BW, this.BH, u => { this.bind(0, this.fA.t, u.src); gl.uniform2f(u.bsz, this.BW, this.BH); gl.uniform2f(u.dir, 1 + k * 1.4, 0); });
      this.run(this.pBlur, this.fA, this.BW, this.BH, u => { this.bind(0, this.fB.t, u.src); gl.uniform2f(u.bsz, this.BW, this.BH); gl.uniform2f(u.dir, 0, 1 + k * 1.4); });
    }
    // the jolt is taken from the effects and let go over a few drawn frames (in real time: it does not hang through a hit-stop)
    if (typeof FX !== 'undefined' && FX.punch > 0) { this.punch = Math.max(this.punch, FX.punch); FX.punch = 0; }
    const ow = this.cv.width, oh = this.cv.height;
    this.run(this.pFinal, null, ow, oh, u => {
      litU(u); this.bind(2, this.fA.t, u.bloom); this.bind(3, this.tHud, u.hud);
      gl.uniform2f(u.osz, ow, oh); gl.uniform2f(u.frac, fx, fy); gl.uniform2f(u.hsz, W, H); gl.uniform1f(u.t, t); gl.uniform1f(u.bloomK, 1.0); gl.uniform1f(u.sat, this.sat === undefined ? 1 : this.sat); gl.uniform1f(u.fade, this.fade || 0); gl.uniform1f(u.punch, this.punch * this.punch);
    });
    this.punch = Math.max(0, this.punch - 0.17);
  },
};
