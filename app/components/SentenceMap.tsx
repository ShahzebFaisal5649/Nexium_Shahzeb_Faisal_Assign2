'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { SentenceMark } from '@/lib/types';

const SHEET_W = 6;
const GAP = 0.09;

/** Lays sentences out like text on a page: each bar's length is its word count. */
function layout(map: SentenceMark[]) {
  const total = map.reduce((sum, m) => sum + m.words, 0);
  // Words per line, chosen so the page keeps a readable shape for long and short articles.
  const perLine = Math.max(24, Math.ceil(Math.sqrt(total * 6)));
  const unit = SHEET_W / perLine;
  const bars: { x: number; row: number; w: number; index: number }[] = [];
  let row = 0;
  let used = 0;
  map.forEach((mark, index) => {
    let left = mark.words;
    while (left > 0) {
      const take = Math.min(left, perLine - used);
      bars.push({ x: used * unit, row, w: take * unit, index });
      used += take;
      left -= take;
      if (used >= perLine) {
        row++;
        used = 0;
      }
    }
  });
  const rows = row + (used ? 1 : 0);
  const rowH = Math.min(0.34, 4.2 / Math.max(rows, 1));
  return { bars, rows, rowH };
}

export default function SentenceMap({ map, label }: { map: SentenceMark[]; label: string }) {
  const host = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const activeRef = useRef<number | null>(null);
  const redraw = useRef(() => {});
  const picked = useMemo(() => map.flatMap((m, i) => (m.text ? [i] : [])), [map]);
  const plan = useMemo(() => layout(map), [map]);

  useEffect(() => {
    activeRef.current = active;
    redraw.current();
  }, [active]);

  useEffect(() => {
    setActive(null);
    const el = host.current!;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      setFailed(true);
      return;
    }
    const still = window.matchMedia('(prefers-reduced-motion: reduce)');
    const dark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
    const sheet = new THREE.Group();
    scene.add(sheet);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x6b7478, 2));
    const sun = new THREE.DirectionalLight(0xffffff, 1.2);
    sun.position.set(-4, 5, 7);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = sun.shadow.camera.bottom = -5;
    sun.shadow.camera.right = sun.shadow.camera.top = 5;
    sun.shadow.bias = -0.0005;
    scene.add(sun);

    const { bars, rows, rowH } = plan;
    const height = rows * rowH;
    const material = (color: number) => new THREE.MeshStandardMaterial({ color, roughness: 0.8 });
    const paper = new THREE.Mesh(new THREE.BoxGeometry(SHEET_W + 0.7, height + 0.7, 0.12), material(dark ? 0x22282a : 0xffffff));
    paper.position.z = -0.1;
    paper.receiveShadow = true;
    sheet.add(paper);

    const plain = material(dark ? 0x4a5357 : 0xc9cecb);
    const kept = material(dark ? 0x6fc2c7 : 0x0d5c63);
    const hover = material(0xd9a400);
    const geometry = new THREE.BoxGeometry(1, 1, 1);
    const meshes = bars.map((bar) => {
      const mesh = new THREE.Mesh(geometry, map[bar.index].text ? kept : plain);
      mesh.scale.set(Math.max(0.02, bar.w - GAP), rowH * 0.55, 0.04);
      mesh.position.set(-SHEET_W / 2 + bar.x + bar.w / 2, height / 2 - rowH * (bar.row + 0.5), 0);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.userData.index = bar.index;
      sheet.add(mesh);
      return mesh;
    });

    let visible = true;
    let frame = 0;
    const started = performance.now();
    const tilt = { x: -0.45, y: 0.12, tx: -0.45, ty: 0.12 };

    const draw = (now: number) => {
      frame = 0;
      let busy = false;
      for (const mesh of meshes) {
        const index = mesh.userData.index as number;
        const isKept = !!map[index].text;
        const on = activeRef.current === index;
        // Picked sentences lift off the page one after another.
        const order = picked.indexOf(index);
        const k = still.matches ? 1 : Math.min(1, Math.max(0, (now - started - 200 - order * 110) / 500));
        if (isKept && k < 1) busy = true;
        const depth = (isKept ? 0.04 + 0.38 * (1 - Math.pow(1 - k, 3)) : 0.04) + (on ? 0.14 : 0);
        mesh.scale.z = depth;
        mesh.position.z = -0.04 + depth / 2;
        mesh.material = on ? hover : isKept ? kept : plain;
      }
      tilt.x += (tilt.tx - tilt.x) * 0.15;
      tilt.y += (tilt.ty - tilt.y) * 0.15;
      if (Math.abs(tilt.tx - tilt.x) + Math.abs(tilt.ty - tilt.y) > 0.001) busy = true;
      sheet.rotation.set(tilt.x, tilt.y, 0);
      renderer.render(scene, camera);
      if (busy) request();
    };
    // Frames are drawn only while something is moving and the map is on screen.
    const request = () => {
      if (!frame && visible) frame = requestAnimationFrame(draw);
    };
    redraw.current = request;

    const resize = () => {
      const { clientWidth: w, clientHeight: h } = el;
      if (!w || !h) return;
      renderer.setSize(w, h);
      camera.aspect = w / h;
      const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      camera.position.z = Math.max((height + 1.1) / 2 / half, (SHEET_W + 0.8) / 2 / (half * camera.aspect));
      camera.updateProjectionMatrix();
      request();
    };
    const sizes = new ResizeObserver(resize);
    sizes.observe(el);
    const seen = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      request();
    });
    seen.observe(el);

    const ray = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const point = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(pointer, camera);
      const hit = ray.intersectObjects(meshes)[0];
      setActive(hit ? (hit.object.userData.index as number) : null);
      if (!still.matches && e.pointerType === 'mouse') {
        tilt.tx = -0.45 + pointer.y * -0.08;
        tilt.ty = 0.12 + pointer.x * 0.14;
        request();
      }
    };
    el.addEventListener('pointermove', point);
    el.addEventListener('pointerdown', point);

    return () => {
      redraw.current = () => {};
      cancelAnimationFrame(frame);
      sizes.disconnect();
      seen.disconnect();
      el.removeEventListener('pointermove', point);
      el.removeEventListener('pointerdown', point);
      geometry.dispose();
      paper.geometry.dispose();
      [paper.material as THREE.Material, plain, kept, hover].forEach((m) => m.dispose());
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [map, plan, picked]);

  const step = (by: number) => {
    const at = picked.indexOf(active ?? -1);
    setActive(picked[at < 0 ? 0 : (at + by + picked.length) % picked.length]);
  };
  const mark = active === null ? null : map[active];

  return (
    <figure>
      <figcaption className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="text-xl font-semibold">Sentence map</h2>
        <span className="text-sm text-muted">{label}</span>
      </figcaption>
      {failed ? (
        <div className="mt-3 flex flex-wrap gap-1 border border-rule bg-raised p-3" aria-hidden>
          {map.map((m, i) => (
            <span key={i} className={`h-2 ${m.text ? 'bg-accent' : 'bg-rule'}`} style={{ width: `${Math.min(100, m.words * 3)}px` }} />
          ))}
        </div>
      ) : (
        <div ref={host} className="mt-2 h-[240px] w-full min-w-0 cursor-crosshair sm:h-[300px]" aria-hidden />
      )}
      <div className="mt-2 flex items-center justify-between gap-3">
        <p className="text-sm text-muted">{picked.length} of {map.length} sentences picked</p>
        <div className="flex gap-2">
          <button className="btn" onClick={() => step(-1)} disabled={!picked.length} aria-label="Previous picked sentence">Previous</button>
          <button className="btn" onClick={() => step(1)} disabled={!picked.length} aria-label="Next picked sentence">Next</button>
        </div>
      </div>
      <p className="mt-2 min-h-[4.5rem] border-t border-rule pt-2 font-serif text-base" dir="auto" aria-live="polite">
        {mark
          ? mark.text ?? <span className="text-muted">Sentence {active! + 1}, {mark.words} words. Not used in the extract.</span>
          : <span className="text-muted">Each bar is a sentence, as long as its word count. Raised bars are the ones the scorer picked. Point at one to read it.</span>}
      </p>
    </figure>
  );
}
