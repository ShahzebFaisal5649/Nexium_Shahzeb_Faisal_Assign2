/**
 * Printed paper for the 3D scenes: an article typeset in columns on a canvas, with the
 * position of every word, so ink, highlighting, pointing and cutting all line up.
 */
import * as THREE from 'three';

export const HEAD = "'Playfair Display', Georgia, serif";
export const BODY = "'Source Serif 4', Georgia, serif";
export const SANS = "'Libre Franklin', system-ui, sans-serif";
export const URDU = "'Noto Nastaliq Urdu', serif";
export const INK = '#141312';
export const RED = '#c92b16';
export const STOCK = '#f7f7f5';

export const isUrdu = (text: string) => /[\u0600-\u06FF]/.test(text);

export const fontsReady = () =>
  Promise.all([`800 40px ${HEAD}`, `400 20px ${BODY}`, `700 20px ${SANS}`, `400 20px ${URDU}`].map((f) => document.fonts.load(f, f.includes('Nastaliq') ? 'اردو' : 'Aa')))
    .then(() => {}, () => {});

/** Fine fibres and speckle, so a sheet does not read as flat plastic. */
export function grain(g: CanvasRenderingContext2D, w: number, h: number, base = STOCK) {
  g.fillStyle = base;
  g.fillRect(0, 0, w, h);
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < (w * h) / 190; i++) {
    g.fillStyle = random() > 0.5 ? 'rgba(60,58,52,0.07)' : 'rgba(255,255,255,0.35)';
    g.fillRect(random() * w, random() * h, 1 + random() * 2.5, 1);
  }
}

export function canvas(width: number, height: number) {
  const element = document.createElement('canvas');
  element.width = width;
  element.height = height;
  return [element, element.getContext('2d')!] as const;
}

export function texture(element: HTMLCanvasElement) {
  const map = new THREE.CanvasTexture(element);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

export interface Word {
  sentence: number;
  text?: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Sentence {
  words: number;
  text?: string;
}

export interface Page {
  element: HTMLCanvasElement;
  width: number;
  height: number;
  words: Word[];
  /** Redraws the ink. `mark` is how far each sentence has been highlighted, 0 to 1. */
  draw(state: { mark: (sentence: number) => number; hover?: number | null; cut?: (sentence: number) => boolean; picked: (sentence: number) => boolean }): void;
}

const W = 1024;
const H = 1280;
const M = 56;
const TOP = 250;

export function typeset(sentences: Sentence[], headline: string, kicker: string): Page {
  const [element, g] = canvas(W, H);
  const [stock, s] = canvas(W, H);
  grain(s, W, H);
  const rtl = isUrdu(sentences.map((m) => m.text ?? '').join(' ') + headline);
  const total = sentences.reduce((n, m) => n + m.words, 0);
  const columns = total < 90 ? 1 : total < 420 ? 2 : 3;
  const gap = 34;
  const colW = (W - M * 2 - gap * (columns - 1)) / columns;

  // Words of each sentence; where the text was not kept, grey bars of word length stand in.
  const parts = sentences.map((m, i) =>
    m.text ? m.text.split(/\s+/).filter(Boolean) : Array.from({ length: Math.min(m.words, 90) }, (_, j) => 3 + ((i * 7 + j * 5 + m.words) % 6)),
  );

  const lay = (size: number) => {
    const words: Word[] = [];
    const line = size * (rtl ? 2.1 : 1.5);
    g.font = `400 ${size}px ${rtl ? URDU : BODY}`;
    const space = size * 0.28;
    let column = 0;
    let x = 0;
    let y = TOP;
    parts.forEach((list, sentence) => {
      for (const part of list) {
        const w = Math.min(colW, typeof part === 'string' ? g.measureText(part).width : part * size * 0.45);
        if (x + w > colW) {
          x = 0;
          y += line;
          if (y + line > H - M) {
            column++;
            y = TOP;
          }
        }
        const at = rtl ? W - M - column * (colW + gap) - x - w : M + column * (colW + gap) + x;
        words.push({ sentence, text: typeof part === 'string' ? part : undefined, x: at, y, w, h: line });
        x += w + space;
      }
    });
    return { words, fits: column < columns, size };
  };

  let layout = lay(14);
  let low = 14;
  let high = 40;
  for (let i = 0; i < 7; i++) {
    const mid = (low + high) / 2;
    const next = lay(mid);
    if (next.fits) (layout = next), (low = mid);
    else high = mid;
  }
  const words = layout.words.filter((w) => w.x >= 0 && w.x < W);
  const size = layout.size;

  const headlineLines = () => {
    let font = 62;
    for (;;) {
      g.font = `800 ${font}px ${rtl ? URDU : HEAD}`;
      const lines: string[] = [''];
      for (const word of headline.split(/\s+/)) {
        const next = `${lines[lines.length - 1]} ${word}`.trim();
        if (g.measureText(next).width > W - M * 2 && lines[lines.length - 1]) lines.push(word);
        else lines[lines.length - 1] = next;
      }
      if (lines.length <= 2 || font <= 34) return { lines: lines.slice(0, 2), font };
      font -= 4;
    }
  };

  const draw: Page['draw'] = ({ mark, hover, cut, picked }) => {
    g.drawImage(stock, 0, 0);
    g.direction = rtl ? 'rtl' : 'ltr';
    g.textBaseline = 'alphabetic';
    g.textAlign = 'center';
    g.fillStyle = INK;
    g.fillRect(M, 44, W - M * 2, 5);
    g.font = `700 19px ${SANS}`;
    g.fillStyle = RED;
    g.fillText(kicker.toUpperCase(), W / 2, 82);
    g.fillStyle = INK;
    const head = headlineLines();
    g.font = `800 ${head.font}px ${rtl ? URDU : HEAD}`;
    head.lines.forEach((text, i) => g.fillText(text, W / 2, (head.lines.length === 1 ? 165 : 138) + i * (head.font * 1.05)));
    g.fillRect(M, TOP - 40, W - M * 2, 2);
    g.fillRect(M, TOP - 34, W - M * 2, 1);
    g.fillStyle = 'rgba(20,19,18,0.25)';
    for (let c = 1; c < columns; c++) g.fillRect(M + c * (colW + gap) - gap / 2, TOP - 16, 1, H - TOP - M + 16);

    // Highlighter first, a sweep along each picked sentence.
    const seen = new Map<number, number>();
    const count = new Map<number, number>();
    for (const w of words) count.set(w.sentence, (count.get(w.sentence) ?? 0) + 1);
    for (const word of words) {
      const i = seen.get(word.sentence) ?? 0;
      seen.set(word.sentence, i + 1);
      const amount = mark(word.sentence) * count.get(word.sentence)! - i;
      const over = hover === word.sentence;
      if (cut?.(word.sentence)) continue;
      const bottom = word.y + size * (rtl ? 0.5 : 0.24);
      const top = bottom - size * (rtl ? 1.45 : 1.08);
      if (over) {
        g.fillStyle = INK;
        g.fillRect(word.x - 5, top, word.w + size * 0.3 + 5, bottom - top);
      } else if (picked(word.sentence) && amount > 0) {
        g.fillStyle = 'rgba(229,52,29,0.26)';
        const width = (word.w + size * 0.3) * Math.min(1, amount);
        g.fillRect(rtl ? word.x + word.w - width : word.x - 2, top, width + 2, bottom - top);
      }
    }
    g.textAlign = rtl ? 'right' : 'left';
    g.font = `400 ${size}px ${rtl ? URDU : BODY}`;
    for (const word of words) {
      if (cut?.(word.sentence)) {
        // Where a clipping was taken out, the desk shows through as a shallow hole.
        g.fillStyle = '#d3d2ce';
        g.fillRect(word.x - 3, word.y - size * 1.02, word.w + size * 0.32, size * 1.3);
        continue;
      }
      g.fillStyle = hover === word.sentence ? '#fff' : word.text ? INK : 'rgba(20,19,18,0.3)';
      if (word.text) g.fillText(word.text, rtl ? word.x + word.w : word.x, word.y, colW);
      else g.fillRect(word.x, word.y - size * 0.5, word.w, size * 0.38);
    }
    // A vermilion rule under picked sentences, so they stay findable while being pointed at.
    g.fillStyle = RED;
    for (const word of words) if (picked(word.sentence) && mark(word.sentence) >= 1 && !cut?.(word.sentence)) g.fillRect(word.x, word.y + size * (rtl ? 0.48 : 0.22), word.w + size * 0.3, 2.5);
  };

  return { element, width: W, height: H, words, draw };
}

/** A sheet with a soft wave and one lifted corner. `height` gives the same curve to things set on it. */
export function sheet(width: number, depth: number, map: THREE.Texture | null, color = STOCK) {
  const height = (x: number, y: number) => {
    const corner = Math.max(0, (x / width + 0.5 - 0.62) / 0.38) * Math.max(0, (0.5 - y / depth - 0.66) / 0.34);
    return Math.sin((x / width) * 4.2 + 0.6) * 0.022 + corner * corner * 0.55;
  };
  const geometry = new THREE.PlaneGeometry(width, depth, 48, 60);
  const points = geometry.attributes.position!;
  for (let i = 0; i < points.count; i++) points.setZ(i, height(points.getX(i), points.getY(i)));
  geometry.computeVertexNormals();
  const material = new THREE.MeshStandardMaterial({ map, color: map ? 0xffffff : color, roughness: 0.94, metalness: 0, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = mesh.receiveShadow = true;
  return { mesh, height };
}

/** A lacquered fountain pen, lying along the x axis. */
export function pen() {
  const group = new THREE.Group();
  const add = (geometry: THREE.BufferGeometry, color: string, x: number, roughness: number, metalness: number) => {
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, roughness, metalness }));
    mesh.rotation.z = -Math.PI / 2;
    mesh.position.x = x;
    mesh.castShadow = true;
    group.add(mesh);
    return mesh;
  };
  add(new THREE.CylinderGeometry(0.1, 0.085, 1.55, 28), '#121212', -0.2, 0.22, 0.25);
  add(new THREE.SphereGeometry(0.085, 20, 12), '#121212', -0.975, 0.22, 0.25);
  add(new THREE.CylinderGeometry(0.115, 0.115, 0.07, 28), '#d9d5cc', 0.6, 0.25, 0.9);
  add(new THREE.CylinderGeometry(0.108, 0.112, 0.78, 28), '#c92b16', 1.02, 0.2, 0.25);
  add(new THREE.SphereGeometry(0.108, 20, 12), '#c92b16', 1.41, 0.2, 0.25);
  const clip = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.035, 0.045), new THREE.MeshStandardMaterial({ color: '#d9d5cc', roughness: 0.25, metalness: 0.9 }));
  clip.position.set(1.05, 0, 0.135);
  clip.castShadow = true;
  group.add(clip);
  return group;
}

/** The desk surface: invisible apart from the shadows that fall on it. */
export function desk(dark: boolean, z = -0.3) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShadowMaterial({ opacity: dark ? 0.55 : 0.17 }));
  mesh.position.z = z;
  mesh.receiveShadow = true;
  return mesh;
}
