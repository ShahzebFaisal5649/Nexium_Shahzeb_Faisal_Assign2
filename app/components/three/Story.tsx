'use client';
/**
 * Scroll story with a real article: it lies on the desk as a printed sheet, every
 * sentence is weighed by the built-in scorer, then the picked ones are cut out and
 * pasted up as the summary.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { EXAMPLE_EN } from '@/lib/examples';
import { localSummary } from '@/lib/local-summary';
import { splitSentences } from '@/lib/text';
import { useTheme } from '../theme';
import { BODY, canvas as makeCanvas, desk, fontsReady, grain, INK, pen, RED, SANS, sheet, texture, typeset } from './paper';
import { ease, fit, mount } from './stage';

const STEPS = [
  { title: 'The article is split into sentences', body: 'This is a short example article, set in type as it would be printed.' },
  { title: 'Every sentence is weighed', body: 'Words the article keeps returning to, words from its title and the opening lines all raise a sentence. A taller block means more representative.' },
  { title: 'The strongest are cut out', body: 'Picked sentences leave the page and are pasted up in reading order. Near repeats are dropped, so each one adds something.' },
];

const SHEET = 4.8;
const CARD = 4.2;

export default function Story() {
  const section = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const progress = useRef(0);
  const wake = useRef(() => {});
  const [step, setStep] = useState(0);
  const [failed, setFailed] = useState(false);
  const theme = useTheme();
  const { map, sentences, summary, title } = useMemo(() => {
    const [title, ...body] = EXAMPLE_EN.split('\n');
    const result = localSummary(body.join('\n'), title!, 'medium');
    const texts = splitSentences(body.join('\n'));
    return { ...result, title: title!, sentences: result.map.map((m, i) => ({ words: m.words, text: texts[i]! })) };
  }, []);

  useEffect(() => {
    const onScroll = () => {
      const box = section.current!.getBoundingClientRect();
      const span = box.height - window.innerHeight;
      progress.current = Math.min(1, Math.max(0, -box.top / Math.max(1, span)));
      setStep(progress.current < 0.25 ? 0 : progress.current < 0.58 ? 1 : 2);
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
      const { scene, camera, still, dark } = stage;
      wake.current = stage.wake;
      const group = new THREE.Group();
      scene.add(group);
      group.add(desk(dark, -0.2));

      const page = typeset(sentences, title, 'Example article');
      const pageMap = texture(page.element);
      const depth = (SHEET * page.height) / page.width;
      const paper = sheet(SHEET, depth, pageMap);
      group.add(paper.mesh);
      const writing = pen();
      writing.position.set(-SHEET / 2 - 0.35, -0.9, 0.02);
      writing.rotation.z = 1.72;
      group.add(writing);
      const unit = SHEET / page.width;

      const blocks = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.15 }), page.words.length);
      blocks.castShadow = true;
      blocks.frustumCulled = false;
      group.add(blocks);
      page.words.forEach((w, i) => blocks.setColorAt(i, new THREE.Color(map[w.sentence]!.text ? '#c92b16' : '#3a3835')));
      const dummy = new THREE.Object3D();

      // Each clipping is its own small sheet carrying the full sentence.
      const picked = map.flatMap((m, i) => (m.text ? [i] : []));
      const textures: THREE.Texture[] = [];
      const clips = picked.map((index) => {
        const [element, g] = makeCanvas(900, 40);
        const paint = () => {
          g.font = `400 34px ${BODY}`;
          const lines: string[] = [''];
          for (const word of sentences[index]!.text.split(' ')) {
            const next = `${lines[lines.length - 1]} ${word}`.trim();
            if (g.measureText(next).width > 840 && lines[lines.length - 1]) lines.push(word);
            else lines[lines.length - 1] = next;
          }
          element.height = lines.length * 46 + 30;
          grain(g, element.width, element.height, '#fdfdfb');
          g.fillStyle = RED;
          g.fillRect(0, 0, 14, element.height);
          g.fillStyle = INK;
          g.font = `400 34px ${BODY}`;
          lines.forEach((text, i) => g.fillText(text, 38, 50 + i * 46));
        };
        paint();
        const map3d = texture(element);
        textures.push(map3d);
        const height = (CARD * element.height) / element.width;
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 0.02), new THREE.MeshStandardMaterial({ map: map3d, roughness: 0.92 }));
        mesh.castShadow = mesh.receiveShadow = true;
        group.add(mesh);
        const first = page.words.find((w) => w.sentence === index)!;
        return { mesh, index, paint, map3d, element, height, from: first };
      });

      const [headElement, hg] = makeCanvas(900, 120);
      const paintHead = () => {
        grain(hg, 900, 120, '#fdfdfb');
        hg.fillStyle = INK;
        hg.fillRect(30, 18, 840, 8);
        hg.font = `800 38px ${SANS}`;
        hg.textAlign = 'center';
        hg.fillText('THE SUMMARY', 450, 85);
      };
      const headMap = texture(headElement);
      textures.push(headMap);
      const card = new THREE.Mesh(new THREE.BoxGeometry(CARD, (CARD * 120) / 900, 0.02), new THREE.MeshStandardMaterial({ map: headMap, roughness: 0.92 }));
      card.castShadow = true;
      group.add(card);

      let drawn = '';
      let inked = false;
      let wide = true;
      let at = still ? 1 : progress.current;
      let age = still ? 10 : 0;
      fontsReady().then(() => {
        for (const c of clips) {
          c.paint();
          c.map3d.dispose();
          c.map3d.needsUpdate = true;
          c.height = (CARD * c.element.height) / c.element.width;
        }
        paintHead();
        headMap.needsUpdate = true;
        inked = true;
        drawn = '';
        stage.wake();
      });

      return {
        resize(w) {
          wide = w > 620;
        },
        frame(dt) {
          const goal = progress.current;
          at = still ? goal : ease(at, goal, dt, 5);
          age += dt;
          const rise = THREE.MathUtils.smoothstep(at, 0.14, 0.42);
          const leave = THREE.MathUtils.smoothstep(at, 0.5, 0.9);
          const headH = (CARD * 120) / 900;
          const cardHeight = headH + clips.reduce((n, c) => n + c.height + 0.1, 0);
          const cardX = wide ? 2.55 : 0;
          const pageX = wide ? -2.15 * leave : 0;
          paper.mesh.position.set(pageX, 0, 0);
          writing.position.x = -SHEET / 2 - 0.35 + pageX;

          let cursor = cardHeight / 2;
          card.position.set(cardX, cursor - headH / 2, 1.1);
          card.scale.setScalar(Math.max(0.001, THREE.MathUtils.smoothstep(at, 0.52, 0.66)));
          cursor -= headH + 0.1;
          const gone = new Set<number>();
          clips.forEach((c, order) => {
            const k = THREE.MathUtils.smoothstep(leave, order * 0.09, order * 0.09 + 0.5);
            const slot = cursor - c.height / 2;
            cursor -= c.height + 0.1;
            c.mesh.visible = k > 0.002;
            if (k > 0.002) gone.add(c.index);
            const startW = Math.min(SHEET * 0.45, c.from.w * 4 * unit);
            const startX = (c.from.x + page.width * 0.2) * unit - SHEET / 2 + pageX;
            const startY = depth / 2 - c.from.y * unit;
            const mix = (a: number, b: number) => a + (b - a) * k;
            c.mesh.position.set(mix(startX, cardX), mix(startY, slot), mix(0.06, 1.1) + Math.sin(k * Math.PI) * 0.9);
            c.mesh.scale.set(mix(startW, CARD), mix((startW * c.element.height) / c.element.width, c.height), 1);
            c.mesh.rotation.set(Math.sin(k * Math.PI) * -0.25, Math.sin(k * Math.PI) * 0.3, Math.sin(k * Math.PI) * (order % 2 ? 0.12 : -0.12) + k * (order % 2 ? 0.008 : -0.008));
          });

          const state = [...gone].join(',') + (inked ? 'i' : '');
          if (state !== drawn) {
            drawn = state;
            page.draw({ mark: (i) => (map[i]!.text ? 1 : 0), picked: (i) => !!map[i]!.text && at > 0.4, cut: (i) => gone.has(i) });
            pageMap.needsUpdate = true;
          }

          const show = rise * (1 - leave);
          blocks.visible = show > 0.004;
          if (blocks.visible) {
            page.words.forEach((word, i) => {
              const tall = Math.max(0.01, show * (0.03 + (map[word.sentence]!.score ?? 0) ** 1.6 * 0.9));
              const x = (word.x + word.w / 2) * unit - SHEET / 2;
              const y = depth / 2 - (word.y - word.h * 0.18) * unit;
              dummy.position.set(x + pageX, y, gone.has(word.sentence) ? -1 : paper.height(x, y) + tall / 2);
              dummy.scale.set(word.w * unit, word.h * unit * 0.4, tall);
              dummy.updateMatrix();
              blocks.setMatrixAt(i, dummy.matrix);
            });
            blocks.instanceMatrix.needsUpdate = true;
          }

          const enter = still ? 1 : 1 - Math.pow(1 - Math.min(1, age / 1.2), 3);
          group.rotation.set(-0.3 - 0.45 * show - (1 - enter) * 0.4, (1 - enter) * 0.3, -0.04 * (1 - leave) - 0.08 * show);
          // Narrow screens: the pasted-up summary covers the page instead of sitting beside it.
          const width = SHEET + 1 + (wide ? 4.6 * leave : 0);
          const height = Math.max(depth, cardHeight) + 0.5;
          camera.position.set(wide ? 0.1 * leave : 0, 0, fit(camera, width, height) + 0.9 - 0.3 * show);
          return Math.abs(at - goal) > 0.001 || age < 1.3 || !inked;
        },
        dispose() {
          blocks.dispose();
          pageMap.dispose();
          textures.forEach((t) => t.dispose());
        },
      };
    });
    if (!cleanup) setFailed(true);
    return () => {
      wake.current = () => {};
      cleanup?.();
    };
  }, [map, sentences, title, theme]);

  return (
    <section ref={section} className="story" aria-label="How a summary is made">
      <div className="story-pin">
        <div className="story-copy">
          <p className="kicker mb-2">How it is made</p>
          <h2 className="h2">From page to clipping</h2>
          <ol>
            {STEPS.map((s, i) => (
              <li key={s.title} aria-current={step === i ? 'step' : undefined}>
                <h3>{s.title}</h3>
                <p>{s.body}</p>
              </li>
            ))}
          </ol>
          <p className="font-sans text-xs text-muted">This is the built-in scorer at work. Where Gemini is enabled, it writes the summary in its own words.</p>
        </div>
        {failed ? (
          <blockquote className="story-fallback">{summary}</blockquote>
        ) : (
          <div ref={host} className="canvas story-canvas" aria-hidden />
        )}
      </div>
    </section>
  );
}
