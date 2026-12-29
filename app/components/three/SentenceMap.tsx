'use client';
/**
 * The article as a printed sheet on a desk. "Page" shows it as type, with the picked
 * sentences highlighted. "Scores" raises a block of type over every word, as tall as
 * the built-in scorer rated its sentence.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { SentenceMark } from '@/lib/types';
import { useTheme } from '../theme';
import { desk, fontsReady, pen, sheet, texture, typeset } from './paper';
import { ease, fit, mount } from './stage';

const SHEET = 5.4;

export default function SentenceMap({ map, label, title }: { map: SentenceMark[]; label: string; title: string }) {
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

  useEffect(() => live.current.wake(), [active, view]);

  useEffect(() => {
    setActive(null);
    const el = host.current!;
    const cleanup = mount(el, ({ scene, camera, canvas, still, dark, wake, pick }) => {
      live.current.wake = wake;
      const page = typeset(map, title, 'The article');
      const map3d = texture(page.element);
      const depth = (SHEET * page.height) / page.width;
      const group = new THREE.Group();
      scene.add(group);
      const top = sheet(SHEET, depth, map3d);
      group.add(top.mesh);
      // Two more sheets underneath, slightly out of line.
      for (const [i, turn] of [0.035, -0.026].entries()) {
        const under = sheet(SHEET, depth, null, '#e8e7e3');
        under.mesh.position.set(i ? -0.05 : 0.08, -0.04 * i, -0.07 * (i + 1));
        under.mesh.rotation.z = turn;
        group.add(under.mesh);
      }
      const writing = pen();
      writing.position.set(SHEET / 2 + 0.42, -depth / 2 + 1.7, 0.02);
      writing.rotation.z = 1.32;
      group.add(writing);
      group.add(desk(dark));

      // One block of type per word, for the scores view.
      const unit = SHEET / page.width;
      const blocks = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.15 }), page.words.length);
      blocks.castShadow = blocks.receiveShadow = true;
      blocks.frustumCulled = false;
      group.add(blocks);
      const dummy = new THREE.Object3D();
      const shade = new THREE.Color();

      let morph = live.current.view === 'scores' ? 1 : 0;
      let age = still ? 100 : 0;
      let drawn = '';
      let inked = false;
      const spin = { x: 0, y: 0, tx: 0, ty: 0 };
      let drag: { x: number; y: number } | null = null;
      fontsReady().then(() => {
        inked = true;
        drawn = '';
        wake();
      });

      const sentenceAt = (e: PointerEvent) => {
        if (live.current.view === 'scores') {
          const block = pick(e, [blocks]);
          if (block?.instanceId !== undefined) return page.words[block.instanceId]!.sentence;
        }
        const uv = pick(e, [top.mesh])?.uv;
        if (!uv) return null;
        const x = uv.x * page.width;
        const y = (1 - uv.y) * page.height;
        return page.words.find((w) => x >= w.x - 5 && x <= w.x + w.w + 9 && y >= w.y - w.h * 0.72 && y <= w.y + w.h * 0.28)?.sentence ?? null;
      };
      const move = (e: PointerEvent) => {
        if (drag) {
          spin.ty = THREE.MathUtils.clamp(spin.ty + (e.clientX - drag.x) * 0.005, -0.6, 0.6);
          spin.tx = THREE.MathUtils.clamp(spin.tx + (e.clientY - drag.y) * 0.004, -0.35, 0.45);
          drag = { x: e.clientX, y: e.clientY };
        }
        const found = sentenceAt(e);
        if (found !== null) setActive(found);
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
          morph = still ? toward : ease(morph, toward, dt, 4);
          age += dt;
          spin.x = ease(spin.x, spin.tx, dt);
          spin.y = ease(spin.y, spin.ty, dt);
          let busy = Math.abs(morph - toward) > 0.002 || Math.abs(spin.x - spin.tx) + Math.abs(spin.y - spin.ty) > 0.002;

          const mark = (i: number) => Math.min(1, Math.max(0, (age - 0.5 - picked.indexOf(i) * 0.28) / 0.45));
          const sweeping = age < 0.5 + picked.length * 0.28 + 0.5;
          if (sweeping) busy = true;
          const state = sweeping ? `s${Math.round(age * 40)}` : `a${live.current.active}`;
          if (state !== drawn) {
            drawn = state;
            page.draw({ mark, hover: live.current.active, picked: (i) => !!map[i]!.text });
            map3d.needsUpdate = true;
          }

          blocks.visible = morph > 0.004;
          if (blocks.visible) {
            page.words.forEach((word, i) => {
              const sentence = map[word.sentence]!;
              const on = live.current.active === word.sentence;
              const tall = Math.max(0.01, morph * (0.05 + (sentence.score ?? 0.1) ** 1.6 * 1.25) + (on ? 0.12 * morph : 0));
              const x = (word.x + word.w / 2) * unit - SHEET / 2;
              const y = depth / 2 - (word.y - word.h * 0.18) * unit;
              dummy.position.set(x, y, top.height(x, y) + tall / 2);
              dummy.scale.set(word.w * unit, word.h * unit * 0.44, tall);
              dummy.updateMatrix();
              blocks.setMatrixAt(i, dummy.matrix);
              blocks.setColorAt(i, shade.set(on ? '#ff6a4d' : sentence.text ? '#c92b16' : '#34322f'));
            });
            blocks.instanceMatrix.needsUpdate = true;
            blocks.instanceColor!.needsUpdate = true;
            blocks.computeBoundingSphere();
          }

          const enter = still ? 1 : 1 - Math.pow(1 - Math.min(1, age / 1.1), 3);
          group.rotation.set(-0.34 - 0.52 * morph + spin.x - (1 - enter) * 0.5, spin.y * (1 - 0.3 * morph) + (1 - enter) * 0.25, -0.02 - 0.12 * morph);
          group.position.y = (1 - enter) * -0.7 - 0.1 * morph;
          camera.position.set(0, 0, fit(camera, SHEET + 1.1, depth * (0.99 - 0.14 * morph)) + 0.35);
          camera.lookAt(0, 0, 0);
          return busy || !inked;
        },
        dispose() {
          window.removeEventListener('pointerup', up);
          blocks.dispose();
          map3d.dispose();
        },
      };
    });
    if (!cleanup) setFailed(true);
    return () => {
      live.current.wake = () => {};
      cleanup?.();
    };
  }, [map, picked, title, theme]);

  const step = (by: number) => {
    const at = picked.indexOf(active ?? -1);
    setActive(picked[at < 0 ? (by > 0 ? 0 : picked.length - 1) : (at + by + picked.length) % picked.length]!);
  };
  const mark = active === null ? null : map[active];

  return (
    <figure className="min-w-0">
      <figcaption className="flex flex-wrap items-end justify-between gap-2 border-b border-ink pb-2">
        <div>
          <h2 className="h3">Sentence map</h2>
          <p className="font-sans text-xs text-muted">{label}</p>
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
            <span key={i} className={`h-2 ${i === active ? 'bg-ink' : m.text ? 'bg-accent' : 'bg-line'}`} style={{ width: `${Math.min(100, m.words * 3)}px` }} />
          ))}
        </div>
      ) : (
        <div ref={host} className="canvas h-[380px] cursor-grab active:cursor-grabbing sm:h-[560px]" aria-hidden />
      )}
      <div className="mt-2 flex items-center justify-between gap-3">
        <p className="font-sans text-xs text-muted">{picked.length} of {map.length} sentences picked</p>
        <div className="flex gap-2">
          <button className="btn" onClick={() => step(-1)} disabled={!picked.length} aria-label="Previous picked sentence">Previous</button>
          <button className="btn" onClick={() => step(1)} disabled={!picked.length} aria-label="Next picked sentence">Next</button>
        </div>
      </div>
      <p className="mt-2 min-h-[4.5rem] border-t border-line pt-2 text-base" dir="auto" aria-live="polite">
        {mark
          ? mark.text ?? <span className="text-muted">Sentence {active! + 1}, {mark.words} words. Not used in the extract.</span>
          : (
              <span className="text-muted">
                {failed
                  ? 'This browser cannot draw the 3D sheet. Red bars are the picked sentences; use Previous and Next to read them.'
                  : view === 'scores'
                  ? 'A taller block means a more representative sentence. Point at one to find it.'
                  : 'Highlighted sentences were picked. The others are shown as grey type. Point at a line, or drag to turn the sheet.'}
              </span>
            )}
      </p>
    </figure>
  );
}
