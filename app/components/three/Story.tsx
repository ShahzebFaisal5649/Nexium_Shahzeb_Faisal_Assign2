'use client';
/**
 * Scroll story: a real article, scored by the built-in scorer in the browser. Its sentences
 * sit on a page, rise by score, then the picked ones leave the page and stack into a summary.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { EXAMPLE_EN } from '@/lib/examples';
import { localSummary } from '@/lib/local-summary';
import { useTheme } from '../theme';
import { ease, fit, material, mount } from './stage';

const STEPS = [
  { title: 'The article is split into sentences', body: 'Each bar is one sentence of the article on the page, drawn as long as its word count.' },
  { title: 'Every sentence is scored', body: 'Words the article keeps returning to, words from its title and the opening lines all raise a sentence. Taller means more representative.' },
  { title: 'The strongest ones become the summary', body: 'Picked sentences leave the page and stack in reading order. Near repeats are dropped, so each one adds something.' },
];

const WIDTH = 6;

export default function Story() {
  const section = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const progress = useRef(0);
  const wake = useRef(() => {});
  const [step, setStep] = useState(0);
  const [failed, setFailed] = useState(false);
  const theme = useTheme();
  const { map, summary } = useMemo(() => {
    const [title, ...body] = EXAMPLE_EN.split('\n');
    return localSummary(body.join('\n'), title, 'medium');
  }, []);

  useEffect(() => {
    const onScroll = () => {
      const box = section.current!.getBoundingClientRect();
      const span = box.height - window.innerHeight;
      progress.current = Math.min(1, Math.max(0, -box.top / Math.max(1, span)));
      setStep(progress.current < 0.3 ? 0 : progress.current < 0.66 ? 1 : 2);
      wake.current();
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, []);

  useEffect(() => {
    const cleanup = mount(host.current!, (stage) => {
      const { scene, camera, colors, still } = stage;
      wake.current = stage.wake;
      const group = new THREE.Group();
      scene.add(group);

      // Lay the sentences out as lines of text.
      const perLine = 30;
      const unit = WIDTH / perLine;
      const rowH = 0.3;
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
          if (used >= perLine) (row++, (used = 0));
        }
      });
      const rows = row + (used ? 1 : 0);
      const height = rows * rowH;

      const page = new THREE.Mesh(new THREE.BoxGeometry(WIDTH + 0.7, height + 0.7, 0.16), material(colors.surface, 0.9));
      page.position.z = -0.14;
      page.receiveShadow = true;
      group.add(page);

      // The summary card: picked sentences stacked line by line, in reading order.
      const picked = map.flatMap((m, i) => (m.text ? [i] : []));
      const slots = new Map<string, { x: number; y: number; w: number }>();
      let line = 0;
      for (const index of picked) {
        let left = map[index].words;
        let part = 0;
        while (left > 0) {
          const take = Math.min(left, 18);
          slots.set(`${index}:${part++}`, { x: -18 * unit / 2 + (take * unit) / 2, y: 0 - line * rowH, w: take * unit });
          left -= take;
          line++;
        }
        line += 0.6;
      }
      const cardH = line * rowH;
      const card = new THREE.Mesh(new THREE.BoxGeometry(18 * unit + 0.6, cardH + 0.4, 0.12), material(colors.surface, 0.8));
      card.castShadow = card.receiveShadow = true;
      group.add(card);

      // A sentence split over page lines is re-cut into card lines: one mesh per card line.
      const box = new THREE.BoxGeometry(1, 1, 1);
      const meshes: THREE.Mesh[] = [];
      for (const bar of bars.filter((b) => !map[b.index].text)) {
        const mesh = new THREE.Mesh(box, material(colors.line));
        mesh.userData = { from: bar, to: null };
        meshes.push(mesh);
      }
      for (const index of picked) {
        const own = bars.filter((b) => b.index === index);
        const lines = [...slots.keys()].filter((k) => k.startsWith(`${index}:`));
        for (let i = 0; i < Math.max(own.length, lines.length); i++) {
          const mesh = new THREE.Mesh(box, material(colors.accent, 0.45));
          mesh.userData = { from: own[Math.min(i, own.length - 1)], to: slots.get(lines[Math.min(i, lines.length - 1)]), order: picked.indexOf(index) };
          meshes.push(mesh);
        }
      }
      for (const mesh of meshes) {
        mesh.castShadow = mesh.receiveShadow = true;
        group.add(mesh);
      }

      const plain = colors.line.clone();
      let at = still ? 1 : progress.current;
      let wide = true;

      return {
        resize(w) {
          wide = w > 620;
        },
        frame(dt) {
          const goal = progress.current;
          at = still ? goal : ease(at, goal, dt, 6);
          const rise = THREE.MathUtils.smoothstep(at, 0.14, 0.46);
          const leave = THREE.MathUtils.smoothstep(at, 0.52, 0.92);
          const cardX = wide ? 2.3 : 0;
          const cardTop = cardH / 2 - rowH / 2;

          for (const mesh of meshes) {
            const { from, to, order } = mesh.userData;
            const mark = map[from.index];
            const tall = 0.06 + rise * (mark.score ?? 0) * 1.05;
            let x = -WIDTH / 2 + from.x + from.w / 2;
            let y = height / 2 - rowH * (from.row + 0.5);
            let z = -0.06 + tall / 2;
            let w = Math.max(0.02, from.w - 0.08);
            let deep = tall;
            if (to) {
              const k = THREE.MathUtils.smoothstep(leave, order * 0.06, order * 0.06 + 0.55);
              x += (cardX + to.x - x) * k;
              y += (cardTop + to.y - y) * k;
              z += (1.5 - z) * k + Math.sin(k * Math.PI) * 0.8;
              w += (Math.max(0.02, to.w - 0.08) - w) * k;
              deep += (0.12 - deep) * k;
            } else {
              deep *= 1 - 0.8 * leave;
              z = -0.06 + deep / 2;
              (mesh.material as THREE.MeshStandardMaterial).color.copy(plain).lerp(colors.surface, leave * 0.55);
            }
            mesh.position.set(x, y, z);
            mesh.scale.set(w, rowH * 0.56, deep);
          }

          page.position.x = 0;
          card.position.set(cardX, 0, 1.32);
          card.scale.setScalar(Math.max(0.001, THREE.MathUtils.smoothstep(at, 0.55, 0.8)));
          group.position.x = wide ? -1.1 * leave : 0;
          group.rotation.set(-0.62 + 0.5 * leave, 0.34 * rise - 0.5 * leave, 0.03 * (1 - leave));
          const size = Math.max(height, cardH) + 1.2;
          camera.position.set(0, -0.15, fit(camera, WIDTH + 1 + (wide ? 2.2 * leave : 0), size) + 1.2 - 0.7 * rise * (1 - leave));
          return Math.abs(at - goal) > 0.001;
        },
      };
    });
    if (!cleanup) setFailed(true);
    return () => {
      wake.current = () => {};
      cleanup?.();
    };
  }, [map, theme]);

  return (
    <section ref={section} className="story" aria-label="How a summary is made">
      <div className="story-pin">
        <div className="story-copy">
          <h2 className="h2">How a summary is made</h2>
          <ol>
            {STEPS.map((s, i) => (
              <li key={s.title} aria-current={step === i ? 'step' : undefined}>
                <h3>{s.title}</h3>
                <p>{s.body}</p>
              </li>
            ))}
          </ol>
          <p className="text-sm text-muted">This is the built-in scorer at work. Where Gemini is enabled, it writes the summary in its own words.</p>
        </div>
        {failed ? (
          <blockquote className="story-fallback">{summary} </blockquote>
        ) : (
          <div ref={host} className="canvas story-canvas" aria-hidden />
        )}
      </div>
    </section>
  );
}
