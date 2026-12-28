'use client';
/**
 * Every sentence of the article as a solid bar. "Page" lays them out like text, with the
 * picked ones raised. "Scores" stands them up, as tall as the built-in scorer rated them.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { SentenceMark } from '@/lib/types';
import { useTheme } from '../theme';
import { ease, fit, material, mount } from './stage';

const SHEET_W = 6;
const GAP = 0.08;

/** Lays sentences out like text on a page: each bar's length is its word count. */
function layout(map: SentenceMark[]) {
  const total = map.reduce((sum, m) => sum + m.words, 0);
  const perLine = Math.max(24, Math.ceil(Math.sqrt(total * 6)));
  const unit = SHEET_W / perLine;
  const bars: { x: number; row: number; w: number; index: number; first: boolean }[] = [];
  let row = 0;
  let used = 0;
  map.forEach((mark, index) => {
    let left = mark.words;
    let first = true;
    while (left > 0) {
      const take = Math.min(left, perLine - used);
      bars.push({ x: used * unit, row, w: take * unit, index, first });
      first = false;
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
  const theme = useTheme();
  const [active, setActive] = useState<number | null>(null);
  const [view, setView] = useState<'page' | 'scores'>('page');
  const [failed, setFailed] = useState(false);
  const live = useRef({ active, view, wake: () => {} });
  live.current.active = active;
  live.current.view = view;
  const picked = useMemo(() => map.flatMap((m, i) => (m.text ? [i] : [])), [map]);
  const scored = map.some((m) => m.score !== undefined);
  const plan = useMemo(() => layout(map), [map]);

  useEffect(() => live.current.wake(), [active, view]);

  useEffect(() => {
    setActive(null);
    const el = host.current!;
    const cleanup = mount(el, ({ scene, camera, canvas, still, colors, wake, pick }) => {
      live.current.wake = wake;
      const { bars, rows, rowH } = plan;
      const height = rows * rowH;
      const group = new THREE.Group();
      scene.add(group);
      const board = new THREE.Mesh(new THREE.BoxGeometry(SHEET_W + 0.6, 1, 0.14), material(colors.surface, 0.9));
      board.scale.y = height + 0.6;
      board.position.z = -0.12;
      board.receiveShadow = true;
      group.add(board);

      const plain = material(colors.line);
      const kept = material(colors.accent, 0.45);
      const hover = material(colors.mark, 0.5);
      const box = new THREE.BoxGeometry(1, 1, 1);
      // Scores view: sentences in reading order, a block of up to 24 to a row.
      const perRow = Math.max(1, Math.min(map.length, 24, Math.max(8, Math.ceil(Math.sqrt(map.length * 2.2)))));
      const deep = Math.ceil(map.length / perRow);
      const cell = SHEET_W / perRow;
      const depth = Math.min(0.55, 3.8 / deep);

      const meshes = bars.map((bar) => {
        const mesh = new THREE.Mesh(box, map[bar.index].text ? kept : plain);
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.userData = { ...bar, k: 0 };
        group.add(mesh);
        return mesh;
      });

      let morph = live.current.view === 'scores' ? 1 : 0;
      let age = still ? 10 : 0;
      const spin = { x: 0, y: 0, tx: 0, ty: 0 };
      let drag: { x: number; y: number } | null = null;

      const move = (e: PointerEvent) => {
        if (drag) {
          spin.ty += (e.clientX - drag.x) * 0.006;
          spin.tx = THREE.MathUtils.clamp(spin.tx + (e.clientY - drag.y) * 0.004, -0.5, 0.5);
          spin.ty = THREE.MathUtils.clamp(spin.ty, -0.8, 0.8);
          drag = { x: e.clientX, y: e.clientY };
        }
        const hit = pick(e, meshes);
        if (hit) setActive(hit.object.userData.index as number);
        wake();
      };
      const down = (e: PointerEvent) => {
        drag = { x: e.clientX, y: e.clientY };
        move(e);
      };
      const up = () => (drag = null);
      canvas.addEventListener('pointermove', move);
      canvas.addEventListener('pointerdown', down);
      window.addEventListener('pointerup', up);

      return {
        frame(dt) {
          const toward = live.current.view === 'scores' ? 1 : 0;
          morph = still ? toward : ease(morph, toward, dt, 5);
          age += dt;
          spin.x = ease(spin.x, spin.tx, dt);
          spin.y = ease(spin.y, spin.ty, dt);
          let busy = Math.abs(morph - toward) > 0.002 || Math.abs(spin.x - spin.tx) + Math.abs(spin.y - spin.ty) > 0.002;

          for (const mesh of meshes) {
            const bar = mesh.userData as (typeof bars)[number] & { k: number };
            const mark = map[bar.index];
            const on = live.current.active === bar.index;
            const order = picked.indexOf(bar.index);
            const k = Math.min(1, Math.max(0, (age - 0.2 - order * 0.09) / 0.5));
            if (mark.text && k < 1) busy = true;
            bar.k = ease(bar.k, on ? 1 : 0, dt, 12);
            if (Math.abs(bar.k - (on ? 1 : 0)) > 0.01) busy = true;

            const lift = (mark.text ? 0.05 + 0.36 * (1 - Math.pow(1 - k, 3)) : 0.05) + bar.k * 0.16;
            const flat = {
              sx: Math.max(0.02, bar.w - GAP), sy: rowH * 0.56, sz: lift,
              x: -SHEET_W / 2 + bar.x + bar.w / 2, y: height / 2 - rowH * (bar.row + 0.5), z: -0.05 + lift / 2,
            };
            const tall = 0.08 + (mark.score ?? 0.1) * 1.5 + bar.k * 0.2;
            const stood = bar.first
              ? {
                  sx: cell * 0.68, sy: depth * 0.68, sz: tall,
                  x: -SHEET_W / 2 + cell * ((bar.index % perRow) + 0.5),
                  y: (deep * depth) / 2 - depth * (Math.floor(bar.index / perRow) + 0.5),
                  z: -0.05 + tall / 2,
                }
              : { ...flat, sx: 0.001, sy: 0.001, sz: 0.001 };
            const mix = (a: number, b: number) => a + (b - a) * morph;
            mesh.scale.set(mix(flat.sx, stood.sx), mix(flat.sy, stood.sy), mix(flat.sz, stood.sz));
            mesh.position.set(mix(flat.x, stood.x), mix(flat.y, stood.y), mix(flat.z, stood.z));
            mesh.visible = bar.first || morph < 0.98;
            mesh.material = on ? hover : mark.text ? kept : plain;
          }

          const boardH = height + 0.6 + (Math.max(deep * depth + 0.6, 1.4) - height - 0.6) * morph;
          board.scale.y = boardH;
          group.rotation.set(-0.42 - 0.5 * morph + spin.x, 0.1 - 0.28 * morph + spin.y, 0);
          camera.position.set(0, 0, fit(camera, SHEET_W + 1 + morph * 0.5, boardH + 0.5 + morph));
          return busy;
        },
        dispose() {
          window.removeEventListener('pointerup', up);
          plain.dispose();
          kept.dispose();
          hover.dispose();
        },
      };
    });
    if (!cleanup) setFailed(true);
    return () => {
      live.current.wake = () => {};
      cleanup?.();
    };
  }, [map, plan, picked, theme]);

  const step = (by: number) => {
    const at = picked.indexOf(active ?? -1);
    setActive(picked[at < 0 ? 0 : (at + by + picked.length) % picked.length]);
  };
  const mark = active === null ? null : map[active];

  return (
    <figure className="min-w-0">
      <figcaption className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="h3">Sentence map</h2>
          <p className="text-sm text-muted">{label}</p>
        </div>
        {scored && !failed && (
          <div className="segment" role="group" aria-label="Map view">
            <button aria-pressed={view === 'page'} onClick={() => setView('page')}>Page</button>
            <button aria-pressed={view === 'scores'} onClick={() => setView('scores')}>Scores</button>
          </div>
        )}
      </figcaption>
      {failed ? (
        <div className="mt-3 flex flex-wrap gap-1 border border-line bg-surface p-3" aria-hidden>
          {map.map((m, i) => (
            <span key={i} className={`h-2 ${i === active ? 'bg-mark' : m.text ? 'bg-accent' : 'bg-line'}`} style={{ width: `${Math.min(100, m.words * 3)}px` }} />
          ))}
        </div>
      ) : (
        <div ref={host} className="canvas h-[260px] cursor-grab active:cursor-grabbing sm:h-[340px]" aria-hidden />
      )}
      <div className="mt-2 flex items-center justify-between gap-3">
        <p className="text-sm text-muted">{picked.length} of {map.length} sentences picked</p>
        <div className="flex gap-2">
          <button className="btn" onClick={() => step(-1)} disabled={!picked.length} aria-label="Previous picked sentence">Previous</button>
          <button className="btn" onClick={() => step(1)} disabled={!picked.length} aria-label="Next picked sentence">Next</button>
        </div>
      </div>
      <p className="mt-2 min-h-[4.5rem] border-t border-line pt-2 font-serif text-base" dir="auto" aria-live="polite">
        {mark
          ? mark.text ?? <span className="text-muted">Sentence {active! + 1}, {mark.words} words. Not used in the extract.</span>
          : (
              <span className="text-muted">
                {view === 'scores'
                  ? 'Each column is a sentence in reading order. Taller means more representative. Point at one to read it.'
                  : 'Each bar is a sentence, as long as its word count. Point at one to read it, drag to turn the page.'}
              </span>
            )}
      </p>
    </figure>
  );
}
