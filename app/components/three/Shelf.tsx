'use client';
/**
 * The library as a shelf of bound volumes. One per saved summary: thickness follows the
 * article's length, cloth colour its collection, and a ribbon marks the ones you have read.
 */
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import type { Collection, SummaryRecord } from '@/lib/types';
import { binding } from '../bindings';
import { useTheme } from '../theme';
import { BODY, canvas as makeCanvas, desk, fontsReady, grain, isUrdu, texture, URDU } from './paper';
import { ease, fit, material, mount } from './stage';

const PER_SHELF = 18;

/** Cloth spine with two gilt-free cream rules and the title running up it. */
function spine(cloth: string, title: string, width: number, height: number) {
  const [element, g] = makeCanvas(Math.round(width * 320), Math.round(height * 320));
  const paint = () => {
    grain(g, element.width, element.height, cloth);
    g.fillStyle = '#efe9da';
    for (const y of [18, 30, element.height - 34, element.height - 22]) g.fillRect(0, y, element.width, 4);
    g.save();
    g.translate(element.width / 2, element.height / 2);
    g.rotate(-Math.PI / 2);
    const size = Math.min(40, Math.max(20, element.width * 0.42));
    g.font = `600 ${size}px ${isUrdu(title) ? URDU : BODY}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const room = element.height - 100;
    let text = title;
    while (text.length > 4 && g.measureText(text).width > room) text = `${text.slice(0, -2).trimEnd()}…`;
    g.fillText(text, 0, 0);
    g.restore();
  };
  paint();
  return { element, paint };
}

function walnut() {
  const [element, g] = makeCanvas(1024, 128);
  g.fillStyle = '#4a3323';
  g.fillRect(0, 0, 1024, 128);
  for (let i = 0; i < 90; i++) {
    g.strokeStyle = i % 3 ? 'rgba(20,10,5,0.35)' : 'rgba(170,125,85,0.22)';
    g.lineWidth = 1 + (i % 4) * 0.6;
    const y = (i * 37) % 128;
    g.beginPath();
    g.moveTo(0, y);
    for (let x = 0; x <= 1024; x += 64) g.lineTo(x, y + Math.sin(x / 130 + i) * 3);
    g.stroke();
  }
  return texture(element);
}

export default function Shelf({ items, collections }: { items: SummaryRecord[]; collections: Collection[] }) {
  const host = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const theme = useTheme();
  const [hover, setHover] = useState<SummaryRecord | null>(null);
  const [failed, setFailed] = useState(false);
  const books = items.slice(0, PER_SHELF * 3);

  useEffect(() => {
    const cleanup = mount(host.current!, ({ scene, camera, canvas, dark, still, wake, pick }) => {
      const group = new THREE.Group();
      scene.add(group);
      const shelves = Math.max(1, Math.ceil(books.length / PER_SHELF));
      const widths = books.map((b) => THREE.MathUtils.clamp(0.14 + Math.sqrt(b.wordCount) / 90, 0.24, 0.62));
      const rows = Array.from({ length: shelves }, (_, s) => books.slice(s * PER_SHELF, (s + 1) * PER_SHELF));
      const rowWidth = (s: number) => widths.slice(s * PER_SHELF, s * PER_SHELF + rows[s]!.length).reduce((a, b) => a + b + 0.03, 0);
      const span = Math.max(3.6, ...rows.map((_, s) => rowWidth(s))) + 0.6;
      const rowGap = 2.15;
      const woodMap = walnut();
      const wood = new THREE.MeshStandardMaterial({ map: woodMap, roughness: 0.55 });
      const pages = material('#e9e2cd', 0.95);
      const meshes: THREE.Object3D[] = [];
      const volumes: THREE.Group[] = [];
      const spines: { paint(): void; map: THREE.Texture }[] = [];
      group.add(desk(dark, -0.62));

      rows.forEach((row, s) => {
        const floor = ((shelves - 1) / 2 - s) * rowGap - 0.85;
        const plank = new THREE.Mesh(new THREE.BoxGeometry(span, 0.16, 1.25), wood);
        plank.position.set(0, floor - 0.08, 0);
        plank.receiveShadow = plank.castShadow = true;
        group.add(plank);
        let x = shelves === 1 ? -rowWidth(s) / 2 : -span / 2 + 0.3;
        row.forEach((item, i) => {
          const index = s * PER_SHELF + i;
          const width = widths[index]!;
          const tall = 1.42 + ((item.title.length * 7) % 10) / 28;
          const cloth = binding(collections, item.meta?.collection);
          const cover = material(cloth, 0.82);
          const volume = new THREE.Group();
          const part = (w: number, h: number, d: number, mat: THREE.Material | THREE.Material[], px: number, py: number, pz: number) => {
            const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
            mesh.position.set(px, py, pz);
            mesh.castShadow = mesh.receiveShadow = true;
            mesh.userData.index = index;
            volume.add(mesh);
            meshes.push(mesh);
          };
          const art = spine(cloth, item.title, width, tall);
          const map = texture(art.element);
          spines.push({ paint: art.paint, map });
          const front = new THREE.MeshStandardMaterial({ map, roughness: 0.75 });
          // Two boards, a slightly smaller block of pages, and the printed spine.
          part(0.035, tall, 0.92, cover, -width / 2 + 0.018, 0, 0);
          part(0.035, tall, 0.92, cover, width / 2 - 0.018, 0, 0);
          part(width - 0.07, tall - 0.09, 0.86, pages, 0, -0.01, -0.01);
          part(width, tall, 0.06, [cover, cover, cover, cover, front, cover], 0, 0, 0.46);
          if (item.meta?.read) part(0.08, 0.34, 0.012, material(cloth === '#c92b16' ? '#f4f1e9' : '#c92b16', 0.6), width * 0.12, tall / 2 + 0.06, 0.2);
          volume.position.set(x + width / 2, floor + tall / 2, 0);
          volume.userData = { index, home: 0, rise: still ? 1 : -index * 0.07, floor: floor + tall / 2 };
          group.add(volume);
          volumes.push(volume);
          x += width + 0.03;
        });
      });

      fontsReady().then(() => {
        for (const art of spines) {
          art.paint();
          art.map.needsUpdate = true;
        }
        wake();
      });

      let over = -1;
      let turn = 0;
      let target = 0;
      const at = (e: PointerEvent | MouseEvent) => (pick(e, meshes)?.object.userData.index as number | undefined) ?? -1;
      const move = (e: PointerEvent) => {
        const next = at(e);
        const r = canvas.getBoundingClientRect();
        target = ((e.clientX - r.left) / r.width - 0.5) * 0.3;
        if (next !== over) {
          over = next;
          setHover(next < 0 ? null : books[next]!);
          canvas.style.cursor = next < 0 ? 'default' : 'pointer';
        }
        wake();
      };
      const click = (e: MouseEvent) => {
        const index = at(e);
        if (index >= 0) router.push(`/app/item/${books[index]!.id}`);
      };
      canvas.addEventListener('pointermove', move);
      canvas.addEventListener('click', click);

      return {
        frame(dt) {
          let busy = false;
          for (const volume of volumes) {
            const data = volume.userData as { index: number; home: number; rise: number; floor: number };
            data.rise = Math.min(1, data.rise + dt * 1.8);
            const goal = data.index === over ? 0.36 : 0;
            data.home = ease(data.home, goal, dt, 10);
            const drop = 1 - THREE.MathUtils.clamp(data.rise, 0, 1);
            volume.visible = data.rise > 0;
            volume.position.y = data.floor + drop * drop * 1.2;
            volume.position.z = data.home;
            volume.rotation.x = data.home * 0.3;
            if (data.rise < 1 || Math.abs(data.home - goal) > 0.003) busy = true;
          }
          turn = still ? 0 : ease(turn, target, dt, 4);
          if (Math.abs(turn - target) > 0.002 && !still) busy = true;
          group.rotation.set(0.06, turn - 0.1, 0);
          camera.position.set(0, 0.45, fit(camera, span + 0.2, shelves * rowGap + 0.2) + 0.7);
          camera.lookAt(0, 0, 0);
          return busy;
        },
        dispose() {
          woodMap.dispose();
          spines.forEach((s) => s.map.dispose());
        },
      };
    });
    if (!cleanup) setFailed(true);
    return () => {
      setHover(null);
      cleanup?.();
    };
  }, [items, collections, router, theme]);

  if (failed) {
    return (
      <div className="flex flex-wrap items-end gap-1 border-b-8 border-line pb-0" aria-hidden>
        {books.map((b) => (
          <span key={b.id} title={b.title} style={{ width: Math.max(8, Math.min(30, b.wordCount / 40)), height: 80, background: binding(collections, b.meta?.collection) }} />
        ))}
      </div>
    );
  }
  return (
    <figure>
      <div ref={host} className="canvas h-[280px] sm:h-[400px]" aria-hidden />
      <figcaption className="min-h-[3rem] border-t border-line pt-2 font-sans text-sm text-muted" dir="auto">
        {hover
          ? <><strong className="text-ink">{hover.title}</strong> · {hover.wordCount.toLocaleString()} words</>
          : 'One volume per summary. Thicker means a longer article, the cloth colour shows the collection, a ribbon means read. Select one to open it.'}
      </figcaption>
    </figure>
  );
}
