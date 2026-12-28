'use client';
/**
 * The library as a bookshelf. One book per saved summary: thickness follows the article's
 * length, colour its collection, and a yellow ribbon marks the ones you have read.
 */
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import type { Collection, SummaryRecord } from '@/lib/types';
import { useTheme } from '../theme';
import { ease, fit, material, mount } from './stage';

// Solid binding colours that hold up on both themes.
export const BINDINGS = ['#3146b8', '#b4502f', '#2f7a5b', '#8a6a1f', '#7a3f6d', '#2e6f8e'];
export const binding = (collections: Collection[], id: string | null | undefined) => {
  const at = collections.findIndex((c) => c.id === id);
  return at < 0 ? '#7b8191' : BINDINGS[at % BINDINGS.length];
};

const PER_SHELF = 18;

export default function Shelf({ items, collections }: { items: SummaryRecord[]; collections: Collection[] }) {
  const host = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const theme = useTheme();
  const [hover, setHover] = useState<SummaryRecord | null>(null);
  const [failed, setFailed] = useState(false);
  const books = items.slice(0, PER_SHELF * 3);

  useEffect(() => {
    const cleanup = mount(host.current!, ({ scene, camera, canvas, colors, still, wake, pick }) => {
      const group = new THREE.Group();
      scene.add(group);
      const shelves = Math.max(1, Math.ceil(books.length / PER_SHELF));
      const widths = books.map((b) => THREE.MathUtils.clamp(0.14 + Math.sqrt(b.wordCount) / 110, 0.18, 0.62));
      const rows = Array.from({ length: shelves }, (_, s) => books.slice(s * PER_SHELF, (s + 1) * PER_SHELF));
      const rowWidth = (s: number) => widths.slice(s * PER_SHELF, s * PER_SHELF + rows[s].length).reduce((a, b) => a + b + 0.04, 0);
      const span = Math.max(3.2, ...rows.map((_, s) => rowWidth(s))) + 0.5;
      const rowGap = 2.1;
      const wood = material(colors.line, 0.85);
      const meshes: THREE.Mesh[] = [];

      rows.forEach((row, s) => {
        const floor = ((shelves - 1) / 2 - s) * rowGap - 0.85;
        const plank = new THREE.Mesh(new THREE.BoxGeometry(span, 0.12, 1.3), wood);
        plank.position.set(0, floor - 0.06, 0);
        plank.receiveShadow = plank.castShadow = true;
        group.add(plank);
        // A part-filled first shelf sits in the middle; later shelves fill from the left.
        let x = shelves === 1 ? -rowWidth(s) / 2 : -span / 2 + 0.25;
        row.forEach((item, i) => {
          const index = s * PER_SHELF + i;
          const width = widths[index];
          const tall = 1.35 + ((item.title.length * 7) % 10) / 24;
          const cover = material(binding(collections, item.meta?.collection), 0.55);
          const book = new THREE.Mesh(new THREE.BoxGeometry(width, tall, 0.95), cover);
          book.position.set(x + width / 2, floor + tall / 2, 0);
          book.castShadow = book.receiveShadow = true;
          book.userData = { index, home: 0, rise: still ? 1 : -index * 0.06, floor: floor + tall / 2 };
          // Title bands on the spine, and a ribbon for read books.
          for (const at of [0.32, 0.22]) {
            const band = new THREE.Mesh(new THREE.BoxGeometry(width * 1.01, 0.04, 0.02), material(colors.surface));
            band.position.set(0, tall * at, 0.48);
            book.add(band);
          }
          if (item.meta?.read) {
            const ribbon = new THREE.Mesh(new THREE.BoxGeometry(Math.min(0.09, width * 0.5), 0.34, 0.03), material(colors.mark, 0.5));
            ribbon.position.set(0, -tall * 0.36, 0.49);
            book.add(ribbon);
          }
          group.add(book);
          meshes.push(book);
          x += width + 0.04;
        });
      });

      let over = -1;
      let turn = 0;
      let target = 0;
      const at = (e: PointerEvent | MouseEvent) => (pick(e, meshes)?.object.userData.index as number | undefined) ?? -1;
      const move = (e: PointerEvent) => {
        const next = at(e);
        const r = canvas.getBoundingClientRect();
        target = ((e.clientX - r.left) / r.width - 0.5) * 0.32;
        if (next !== over) {
          over = next;
          setHover(next < 0 ? null : books[next]);
          canvas.style.cursor = next < 0 ? 'default' : 'pointer';
        }
        wake();
      };
      const click = (e: MouseEvent) => {
        const index = at(e);
        if (index >= 0) router.push(`/app/item/${books[index].id}`);
      };
      canvas.addEventListener('pointermove', move);
      canvas.addEventListener('click', click);

      return {
        frame(dt) {
          let busy = false;
          for (const book of meshes) {
            const data = book.userData as { index: number; home: number; rise: number; floor: number };
            data.rise = Math.min(1, data.rise + dt * 1.8);
            const goal = data.index === over ? 0.34 : 0;
            data.home = ease(data.home, goal, dt, 10);
            const drop = 1 - THREE.MathUtils.clamp(data.rise, 0, 1);
            book.visible = data.rise > 0;
            book.position.y = data.floor + drop * drop * 1.2;
            book.position.z = data.home;
            if (data.rise < 1 || Math.abs(data.home - goal) > 0.003) busy = true;
          }
          turn = still ? 0 : ease(turn, target, dt, 4);
          if (Math.abs(turn - target) > 0.002 && !still) busy = true;
          group.rotation.set(0.1, turn - 0.12, 0);
          camera.position.set(0, 0.3, fit(camera, span + 0.4, shelves * rowGap + 0.5) + 0.7);
          camera.lookAt(0, 0, 0);
          return busy;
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
      <div ref={host} className="canvas h-[280px] sm:h-[380px]" aria-hidden />
      <figcaption className="min-h-[3rem] border-t border-line pt-2 text-sm text-muted" dir="auto">
        {hover
          ? <><strong className="text-ink">{hover.title}</strong> · {hover.wordCount.toLocaleString()} words</>
          : 'One book per summary. Thicker means a longer article, colour shows the collection, a yellow ribbon means read. Select a book to open it.'}
      </figcaption>
    </figure>
  );
}
