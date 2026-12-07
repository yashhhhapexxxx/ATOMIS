"use client";

import { useEffect, useRef } from "react";
import type { MotionValue } from "framer-motion";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

type Props = {
  /** Scroll progress 0..1 of the pinned range (optional). */
  progress?: MotionValue<number>;
  /** Static, fully formed ring with no animation. */
  reduced?: boolean;
  /** Fired once the intro has settled the coins into the ring. */
  onFormed?: () => void;
  /** Fired if WebGL cannot be initialised. */
  onFail?: () => void;
};

const COUNT = 10;
const RADIUS = 2.3;
const INTRO_STAGGER = 0.06;
const INTRO_DUR = 1.3;

function drawEmblem(): HTMLCanvasElement {
  const s = 512;
  const c = document.createElement("canvas");
  c.width = c.height = s;
  const g = c.getContext("2d")!;
  // base gold with soft radial shading
  const bg = g.createRadialGradient(s * 0.38, s * 0.34, s * 0.05, s / 2, s / 2, s / 2);
  bg.addColorStop(0, "#f2d088");
  bg.addColorStop(0.6, "#d4a24c");
  bg.addColorStop(1, "#b0802f");
  g.fillStyle = bg;
  g.fillRect(0, 0, s, s);
  const ring = (r: number, w: number, col: string) => {
    g.beginPath();
    g.arc(s / 2, s / 2, r, 0, Math.PI * 2);
    g.lineWidth = w;
    g.strokeStyle = col;
    g.stroke();
  };
  ring(s * 0.46, 10, "#a8782c");
  ring(s * 0.43, 3, "#f0cf8a");
  // fake emboss: draw glyph dark offset, light offset, then base
  const glyph = (dx: number, dy: number, col: string) => {
    g.save();
    g.translate(dx, dy);
    g.fillStyle = col;
    g.strokeStyle = col;
    // skyline / house
    g.beginPath();
    g.moveTo(s * 0.3, s * 0.42);
    g.lineTo(s * 0.4, s * 0.33);
    g.lineTo(s * 0.5, s * 0.42);
    g.lineTo(s * 0.5, s * 0.36);
    g.lineTo(s * 0.56, s * 0.36);
    g.lineTo(s * 0.56, s * 0.3);
    g.lineTo(s * 0.64, s * 0.3);
    g.lineTo(s * 0.64, s * 0.42);
    g.lineTo(s * 0.7, s * 0.42);
    g.lineTo(s * 0.7, s * 0.45);
    g.lineTo(s * 0.3, s * 0.45);
    g.closePath();
    g.fill();
    g.font = `600 ${s * 0.3}px Inter, Helvetica, Arial, sans-serif`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("A", s / 2, s * 0.64);
    g.restore();
  };
  glyph(4, 4, "#8f6424");
  glyph(-3, -3, "#f7dc9a");
  glyph(0, 0, "#c99540");
  return c;
}

export default function CoinRing({ progress, reduced = false, onFormed, onFail }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const cbRef = useRef({ onFormed, onFail });
  useEffect(() => {
    cbRef.current = { onFormed, onFail };
  });

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    } catch {
      cbRef.current.onFail?.();
      return;
    }
    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    const canvas = renderer.domElement;
    canvas.setAttribute("aria-hidden", "true");
    canvas.style.display = "block";
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    host.appendChild(canvas);

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    const envRT = pmrem.fromScene(room, 0.04);
    scene.environment = envRT.texture;

    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
    camera.position.set(0, 1.2, 9.5);
    camera.lookAt(0, 0, 0);

    const key = new THREE.DirectionalLight(0xffe2b0, 2.4);
    key.position.set(4, 6, 6);
    const fill = new THREE.DirectionalLight(0xfff4e6, 0.7);
    fill.position.set(-5, 1, 4);
    const amb = new THREE.HemisphereLight(0xfff6e5, 0xd9c49a, 0.5);
    scene.add(key, fill, amb);

    const emblemTex = new THREE.CanvasTexture(drawEmblem());
    emblemTex.colorSpace = THREE.SRGBColorSpace;
    emblemTex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const bumpTex = new THREE.CanvasTexture(drawEmblem());

    const geom = new THREE.CylinderGeometry(0.62, 0.62, 0.08, 64, 1);
    const rimMat = new THREE.MeshPhysicalMaterial({
      color: 0xb8893d,
      metalness: 1,
      roughness: 0.34,
      clearcoat: 0.4,
    });
    const faceMats: THREE.MeshPhysicalMaterial[] = [];

    const ring = new THREE.Group();
    ring.rotation.x = 0.38;
    ring.rotation.z = -0.12;
    scene.add(ring);

    type Coin = { pivot: THREE.Object3D; mesh: THREE.Mesh; mat: THREE.MeshPhysicalMaterial; base: number };
    const coins: Coin[] = [];
    for (let i = 0; i < COUNT; i++) {
      const mat = new THREE.MeshPhysicalMaterial({
        color: 0xd4a24c,
        map: emblemTex,
        bumpMap: bumpTex,
        bumpScale: 2.5,
        metalness: 1,
        roughness: 0.28,
        clearcoat: 0.6,
        clearcoatRoughness: 0.2,
        emissive: new THREE.Color(0xffc56b),
        emissiveIntensity: 0,
      });
      faceMats.push(mat);
      const mesh = new THREE.Mesh(geom, [rimMat, mat, mat]);
      mesh.rotation.x = Math.PI / 2; // face toward +z of pivot
      const pivot = new THREE.Object3D();
      pivot.add(mesh);
      ring.add(pivot);
      coins.push({ pivot, mesh, mat, base: (i / COUNT) * Math.PI * 2 });
    }

    const resize = () => {
      const w = host.clientWidth || 1;
      const h = host.clientHeight || 1;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      // keep the ring inside narrow viewports
      camera.position.z = w / h < 1 ? 9.5 / Math.max(w / h, 0.55) : 9.5;
      camera.updateProjectionMatrix();
    };
    resize();

    const start = new THREE.Vector3(-7, -3.2, 2.5);
    const ctrl = new THREE.Vector3(-3.5, -2.6, 3.2);
    const tmp = new THREE.Vector3();
    const world = new THREE.Vector3();
    const ringPos = (a: number, out: THREE.Vector3) => out.set(Math.cos(a) * RADIUS, 0, Math.sin(a) * RADIUS);
    const ease = (t: number) => 1 - Math.pow(1 - t, 3);

    let ringAngle = 0;
    let spin = 0;
    let introT = reduced ? 1e9 : -1; // seconds since intro start; -1 = not started
    let formed = reduced;
    let visible = false;
    let raf = 0;
    let last = 0;
    let tilt = 0.38;

    const place = () => {
      let bestZ = -Infinity;
      let best = -1;
      coins.forEach((c, i) => {
        const target = c.base + ringAngle;
        let local = Math.min(1, Math.max(0, (introT - i * INTRO_STAGGER) / INTRO_DUR));
        if (introT < 0) local = 0;
        const u = ease(local);
        let angle = target;
        if (u < 0.45) {
          // sweep in from lower left along a curve to the ring's front-left entry point
          const k = u / 0.45;
          const entryA = Math.PI * 0.75; // front-left of ring
          ringPos(entryA, tmp);
          const p = new THREE.Vector3()
            .copy(start)
            .multiplyScalar((1 - k) * (1 - k))
            .addScaledVector(ctrl, 2 * (1 - k) * k)
            .addScaledVector(tmp, k * k);
          c.pivot.position.copy(p);
          angle = entryA;
        } else {
          // travel around the circle path to the final slot
          const k = (u - 0.45) / 0.55;
          const entryA = Math.PI * 0.75;
          let d = target - entryA;
          d = ((d % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2); // anticlockwise travel
          angle = entryA + d * k;
          ringPos(angle, c.pivot.position);
        }
        c.mesh.visible = introT >= i * INTRO_STAGGER || reduced;
        // turbine-blade lean: face roughly tangent, tilted, slowly turning on own axis
        c.pivot.rotation.set(0.25, -angle + Math.PI / 2 + 0.85 + spin + i * 0.05, 0.18);
        c.pivot.getWorldPosition(world);
        if (world.z > bestZ) {
          bestZ = world.z;
          best = i;
        }
      });
      coins.forEach((c, i) => {
        const goal = formed && i === best ? 0.22 : 0;
        c.mat.emissiveIntensity += (goal - c.mat.emissiveIntensity) * 0.12;
      });
    };

    const frame = (now: number) => {
      raf = 0;
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016;
      last = now;
      const p = progress?.get() ?? 0;
      const step = p < 1 / 3 ? 0 : p < 2 / 3 ? 1 : 2;
      if (introT >= 0 && !formed) {
        introT += dt;
        if (introT >= (COUNT - 1) * INTRO_STAGGER + INTRO_DUR) {
          formed = true;
          cbRef.current.onFormed?.();
        }
      }
      if (formed) {
        ringAngle -= dt * (0.16 + step * 0.08); // anticlockwise viewed from above-front
        spin += dt * 0.35;
      }
      tilt += (0.38 + p * 0.22 - tilt) * 0.06;
      ring.rotation.x = tilt;
      place();
      renderer.render(scene, camera);
      if (visible) raf = requestAnimationFrame(frame);
    };

    const renderStatic = () => {
      place();
      coins.forEach((c) => (c.mat.emissiveIntensity = 0));
      renderer.render(scene, camera);
    };

    const io = new IntersectionObserver(
      ([e]) => {
        visible = e.isIntersecting;
        if (reduced) {
          if (visible) renderStatic();
          return;
        }
        if (visible) {
          if (introT < 0) introT = 0;
          last = 0;
          if (!raf) raf = requestAnimationFrame(frame);
        } else if (raf) {
          cancelAnimationFrame(raf);
          raf = 0;
        }
      },
      { threshold: 0.15 },
    );
    io.observe(host);

    const ro = new ResizeObserver(() => {
      resize();
      if (reduced || !visible) renderStatic();
    });
    ro.observe(host);

    if (reduced) cbRef.current.onFormed?.();

    return () => {
      io.disconnect();
      ro.disconnect();
      if (raf) cancelAnimationFrame(raf);
      geom.dispose();
      rimMat.dispose();
      faceMats.forEach((m) => m.dispose());
      emblemTex.dispose();
      bumpTex.dispose();
      envRT.dispose();
      pmrem.dispose();
      room.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) {
          m.geometry.dispose();
          (Array.isArray(m.material) ? m.material : [m.material]).forEach((x) => x.dispose());
        }
      });
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    };
  }, [progress, reduced]);

  return <div ref={hostRef} aria-hidden className="h-full w-full" />;
}
