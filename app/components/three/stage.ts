/**
 * Shared three.js plumbing: one renderer per scene, frames only while the canvas is on
 * screen and something is moving, and everything freed on unmount.
 */
import * as THREE from 'three';

export interface Scene3D {
  /** Return true while something is still moving. `dt` is seconds. */
  frame(dt: number): boolean;
  resize?(width: number, height: number): void;
  dispose?(): void;
}

export interface Stage {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  canvas: HTMLCanvasElement;
  still: boolean;
  dark: boolean;
  colors: { paper: THREE.Color; ink: THREE.Color; line: THREE.Color; accent: THREE.Color; mark: THREE.Color; surface: THREE.Color };
  /** Ask for another frame after changing something. */
  wake(): void;
  /** Object under a pointer event, if any. */
  pick(event: PointerEvent | MouseEvent, objects: THREE.Object3D[]): THREE.Intersection | undefined;
}

export const material = (color: THREE.ColorRepresentation, roughness = 0.62) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.04 });

const cssColor = (name: string) => {
  const [r, g, b] = getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim().split(/\s+/).map(Number);
  return new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
};

/** Returns a cleanup function, or null when WebGL is not available. */
export function mount(el: HTMLElement, build: (stage: Stage) => Scene3D): (() => void) | null {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  } catch {
    return null;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  el.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 200);
  const dark = document.documentElement.dataset.theme === 'dark';
  scene.add(new THREE.HemisphereLight(0xffffff, 0x76767a, dark ? 1.75 : 2.05));
  const sun = new THREE.DirectionalLight(0xfffcf7, dark ? 1.25 : 1.45);
  sun.position.set(-5, 7, 9);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = sun.shadow.camera.bottom = -11;
  sun.shadow.camera.right = sun.shadow.camera.top = 11;
  sun.shadow.normalBias = 0.02;
  sun.shadow.bias = -0.0004;
  sun.shadow.radius = 3;
  scene.add(sun);

  let visible = true;
  let frame = 0;
  let last = 0;
  let api: Scene3D | null = null;

  const draw = (now: number) => {
    frame = 0;
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
    last = now;
    const busy = api!.frame(dt);
    renderer.render(scene, camera);
    if (busy) wake();
    else last = 0;
  };
  function wake() {
    if (!frame && visible && api) frame = requestAnimationFrame(draw);
  }

  const ray = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  api = build({
    scene,
    camera,
    canvas: renderer.domElement,
    still: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    dark,
    colors: {
      paper: cssColor('paper'), ink: cssColor('ink'), line: cssColor('line'),
      accent: cssColor('accent'), mark: cssColor('mark'), surface: cssColor('surface'),
    },
    wake,
    pick(event, objects) {
      const r = renderer.domElement.getBoundingClientRect();
      pointer.set(((event.clientX - r.left) / r.width) * 2 - 1, -((event.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(pointer, camera);
      return ray.intersectObjects(objects, false)[0];
    },
  });

  const resize = () => {
    const { clientWidth: w, clientHeight: h } = el;
    if (!w || !h) return;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    api!.resize?.(w, h);
    wake();
  };
  const sizes = new ResizeObserver(resize);
  sizes.observe(el);
  const seen = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    last = 0;
    wake();
  });
  seen.observe(el);
  resize();

  return () => {
    visible = false;
    cancelAnimationFrame(frame);
    sizes.disconnect();
    seen.disconnect();
    api!.dispose?.();
    scene.traverse((object) => {
      const mesh = object as THREE.Mesh;
      mesh.geometry?.dispose();
      const materials = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
      materials.forEach((m) => m.dispose());
    });
    renderer.dispose();
    renderer.forceContextLoss();
    renderer.domElement.remove();
  };
}

/** Distance at which a box of this size fits the view. */
export function fit(camera: THREE.PerspectiveCamera, width: number, height: number) {
  const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  return Math.max(height / 2 / half, width / 2 / (half * camera.aspect));
}

export const ease = (current: number, target: number, dt: number, speed = 8) =>
  current + (target - current) * Math.min(1, dt * speed);
