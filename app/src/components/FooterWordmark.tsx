"use client";
// Giant "Atomis" wordmark that behaves like liquid. Moving the pointer stirs a small fluid field:
// the letters bend and smear along the flow, and the city photo washes through them where it is
// stirred, then everything settles back to crisp type.
// How: WebGL. A low-res "flow" texture is carried along by its own velocity every frame (a cheap
// stable-fluids style advection) and relaxes toward rest. The final pass offsets the text and photo
// lookups by that velocity, so the glyph shapes themselves distort, not just what is inside them.
import { useEffect, useRef } from "react";

const IMG = "/footer/city-blocks.jpg"; // still, shown until the clip can play
const CLIP = "/footer/flow.mp4";       // drone clip that washes through the stirred letters
const SIM = 0.25;          // flow texture resolution vs the canvas
const RADIUS = 0.09;       // brush size (fraction of height-corrected width)
const WARP = 0.22;         // how far the flow bends the letters
const FADE = 0.985;        // per-frame settling of the flow (closer to 1 = longer swirl)

const VS = `attribute vec2 p; varying vec2 uv; void main(){ uv = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }`;

// Flow step: rg = velocity (0.5 = still), b = dye (how much photo shows).
const SIM_FS = `precision highp float; varying vec2 uv;
uniform sampler2D prev; uniform vec2 m; uniform vec2 v; uniform float r; uniform float aspect; uniform float fade; uniform float on;
void main(){
  vec4 c = texture2D(prev, uv);
  vec2 vel = c.rg - .5;
  vec4 a = texture2D(prev, uv - vel * .045);
  vec2 d = uv - m; d.x *= aspect;
  float g = exp(-dot(d, d) / (r * r)) * on;
  vec2 nv = (a.rg - .5) * fade + v * g;
  float dye = a.b * (fade - .012) + g * .9;
  gl_FragColor = vec4(clamp(nv + .5, 0., 1.), clamp(dye, 0., 1.), 1.);
}`;

const OUT_FS = `precision highp float; varying vec2 uv;
uniform sampler2D flow; uniform sampler2D text; uniform sampler2D photo; uniform vec3 ink; uniform float warp; uniform vec2 photoScale;
void main(){
  vec4 f = texture2D(flow, uv);
  vec2 vel = f.rg - .5;
  vec2 q = uv - vel * warp;
  float a = texture2D(text, vec2(q.x, 1. - q.y)).a;
  vec2 pq = (vec2(q.x, 1. - q.y) - .5) * photoScale + .5 + vel * .12;
  vec3 img = texture2D(photo, pq).rgb;
  float t = smoothstep(.04, .45, f.b);
  gl_FragColor = vec4(mix(ink, img, t) * a, a);
}`;

export default function FooterWordmark({ text = "Atomis" }: { text?: string }) {
  const wrap = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const el = wrap.current!, canvas = cv.current!;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const textCv = document.createElement("canvas");
    let w = 0, h = 0, dpr = 1, raf = 0, idle = 0;
    let mouse = { x: .5, y: .5 }, stir = 0, last: { x: number; y: number; t: number } | null = null;
    const vel = { x: 0, y: 0 };

    function layoutText() {
      dpr = Math.min(devicePixelRatio || 1, 2);
      w = el.clientWidth;
      const c = textCv.getContext("2d")!;
      const family = getComputedStyle(document.documentElement).getPropertyValue("--font-serif4").trim() || "Georgia, serif";
      c.font = `600 100px ${family}`;
      const size = ((100 * w) / c.measureText(text).width) * 0.96; // small side margin so swirls don't clip
      h = Math.ceil(size * 0.86);
      textCv.width = Math.round(w * dpr); textCv.height = Math.round(h * dpr);
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.clearRect(0, 0, w, h);
      c.font = `600 ${size}px ${family}`;
      c.fillStyle = "#fff";
      c.fillText(text, w * 0.02, h * 0.8);
      canvas.style.height = `${h}px`;
    }

    const gl = canvas.getContext("webgl", { premultipliedAlpha: true, alpha: true, antialias: false });
    if (!gl) { // no WebGL: plain type
      document.fonts.ready.then(() => {
        layoutText(); canvas.width = textCv.width; canvas.height = textCv.height;
        const c2 = canvas.getContext("2d")!; c2.drawImage(textCv, 0, 0);
        c2.globalCompositeOperation = "source-in"; c2.fillStyle = getComputedStyle(el).color; c2.fillRect(0, 0, canvas.width, canvas.height);
      });
      return;
    }
    const g = gl;
    const sh = (type: number, src: string) => { const s = g.createShader(type)!; g.shaderSource(s, src); g.compileShader(s); return s; };
    function program(fs: string) {
      const p = g.createProgram()!;
      g.attachShader(p, sh(g.VERTEX_SHADER, VS)); g.attachShader(p, sh(g.FRAGMENT_SHADER, fs));
      g.bindAttribLocation(p, 0, "p"); g.linkProgram(p); return p;
    }
    const simP = program(SIM_FS), outP = program(OUT_FS);
    const U = (p: WebGLProgram, n: string) => g.getUniformLocation(p, n);
    g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer());
    g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), g.STATIC_DRAW);
    g.enableVertexAttribArray(0); g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0);

    function params() {
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.LINEAR);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
    }
    const textT = g.createTexture()!, photoT = g.createTexture()!;
    function upload(t: WebGLTexture, src: TexImageSource) { g.bindTexture(g.TEXTURE_2D, t); params(); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, src); }

    let sw = 8, shh = 8, cur = 0, photoScale = [1, 1], hasPhoto = false;
    let flows: { t: WebGLTexture; f: WebGLFramebuffer }[] = [];
    function resetFlow() {
      sw = Math.max(8, Math.round(w * SIM)); shh = Math.max(8, Math.round(h * SIM));
      const still = new Uint8Array(sw * shh * 4);
      for (let i = 0; i < still.length; i += 4) { still[i] = 128; still[i + 1] = 128; still[i + 3] = 255; }
      flows = [0, 1].map(() => {
        const t = g.createTexture()!; g.bindTexture(g.TEXTURE_2D, t); params();
        g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, sw, shh, 0, g.RGBA, g.UNSIGNED_BYTE, still);
        const f = g.createFramebuffer()!; g.bindFramebuffer(g.FRAMEBUFFER, f);
        g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, t, 0);
        return { t, f };
      });
      g.bindFramebuffer(g.FRAMEBUFFER, null);
    }
    function fitPhoto() {
      const ia = img.naturalWidth / img.naturalHeight, ca = w / h; // cover fit
      photoScale = ia > ca ? [ca / ia, 1] : [1, ia / ca];
    }
    const img = new Image(); img.src = IMG;
    img.onload = () => { if (!clipReady) upload(photoT, img); hasPhoto = true; if (w) fitPhoto(); render(); };
    // the clip only plays while the footer is on screen and the letters are being stirred
    const clip = document.createElement("video");
    let clipReady = false;
    Object.assign(clip, { src: CLIP, muted: true, loop: true, playsInline: true, preload: reduce ? "none" : "auto" });
    clip.addEventListener("loadeddata", () => { clipReady = true; });
    const vis = new IntersectionObserver(([e]) => { if (e.isIntersecting && !reduce) clip.play().catch(() => {}); else clip.pause(); });
    vis.observe(el);

    function ink() {
      const m = getComputedStyle(el).color.match(/[\d.]+/g) ?? ["240", "240", "240"];
      return [+m[0] / 255, +m[1] / 255, +m[2] / 255];
    }

    function layout() {
      layoutText();
      canvas.width = textCv.width; canvas.height = textCv.height;
      upload(textT, textCv);
      resetFlow();
      if (hasPhoto) fitPhoto();
      render();
    }

    function step() {
      const a = flows[cur], b = flows[1 - cur];
      g.useProgram(simP);
      g.bindFramebuffer(g.FRAMEBUFFER, b.f); g.viewport(0, 0, sw, shh);
      g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, a.t);
      g.uniform1i(U(simP, "prev"), 0);
      g.uniform2f(U(simP, "m"), mouse.x, mouse.y);
      g.uniform2f(U(simP, "v"), vel.x, vel.y);
      g.uniform1f(U(simP, "r"), RADIUS);
      g.uniform1f(U(simP, "aspect"), w / h);
      g.uniform1f(U(simP, "fade"), FADE);
      g.uniform1f(U(simP, "on"), stir);
      g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
      cur = 1 - cur;
      stir *= 0.6; vel.x *= 0.6; vel.y *= 0.6; // the brush lets go smoothly between pointer events
    }
    function render() {
      if (!flows.length) return;
      g.bindFramebuffer(g.FRAMEBUFFER, null); g.viewport(0, 0, canvas.width, canvas.height);
      g.clearColor(0, 0, 0, 0); g.clear(g.COLOR_BUFFER_BIT);
      g.useProgram(outP);
      g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, flows[cur].t);
      g.activeTexture(g.TEXTURE1); g.bindTexture(g.TEXTURE_2D, textT);
      g.activeTexture(g.TEXTURE2); g.bindTexture(g.TEXTURE_2D, photoT);
      g.uniform1i(U(outP, "flow"), 0); g.uniform1i(U(outP, "text"), 1); g.uniform1i(U(outP, "photo"), 2);
      g.uniform3fv(U(outP, "ink"), ink());
      g.uniform1f(U(outP, "warp"), WARP);
      g.uniform2f(U(outP, "photoScale"), photoScale[0], photoScale[1]);
      g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
    }
    function loop() {
      if (clipReady && !clip.paused) { g.bindTexture(g.TEXTURE_2D, photoT); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, clip); }
      step(); render();
      raf = ++idle < 200 ? requestAnimationFrame(loop) : 0; // rests ~3s after the last move
    }

    function onMove(e: PointerEvent) {
      if (reduce) return;
      const r = canvas.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width, y = 1 - (e.clientY - r.top) / r.height;
      const t = performance.now();
      if (last) {
        const k = 100 / Math.max(8, t - last.t); // per-frame speed, clamped so a flick swirls but never tears
        vel.x = Math.max(-.35, Math.min(.35, (x - last.x) * k));
        vel.y = Math.max(-.35, Math.min(.35, (y - last.y) * k));
      }
      last = { x, y, t };
      mouse = { x, y }; stir = 1; idle = 0;
      if (!raf) raf = requestAnimationFrame(loop);
    }
    const onLeave = () => { last = null; };

    document.fonts.ready.then(layout);
    const ro = new ResizeObserver(layout); ro.observe(el);
    const mo = new MutationObserver(() => render()); // ink follows the theme
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerleave", onLeave);
    return () => {
      ro.disconnect(); mo.disconnect(); vis.disconnect(); clip.pause(); clip.removeAttribute("src"); cancelAnimationFrame(raf);
      canvas.removeEventListener("pointermove", onMove); canvas.removeEventListener("pointerleave", onLeave);
    };
  }, [text]);

  return (
    <div ref={wrap} className="footer-wordmark">
      <canvas ref={cv} aria-hidden="true" style={{ width: "100%", display: "block", touchAction: "pan-y" }} />
      <span className="sr-only">{text}</span>
    </div>
  );
}
