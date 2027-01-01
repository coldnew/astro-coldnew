import { type VRM, VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';
import {
  DirectionalLight,
  HemisphereLight,
  LoadingManager,
  OrthographicCamera,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { AvatarProps, Emotion } from './Avatar2D';

const expressions: Record<Emotion, string> = {
  neutral: 'neutral',
  happy: 'happy',
  angry: 'angry',
  sad: 'sad',
  surprised: 'surprised',
  shy: 'relaxed',
  thinking: 'lookUp',
};

export async function showVrm(
  canvas: HTMLCanvasElement,
  id: string,
  props: () => AvatarProps,
  signal: AbortSignal,
  fail: () => void
) {
  const response = await fetch(
    `/api/companion/avatar?id=${encodeURIComponent(id)}`,
    { signal }
  );
  if (!response.ok) throw new Error('無法讀取角色檔案');
  // A model may contain embedded textures, never requests to other servers.
  const manager = new LoadingManager().setURLModifier((url) => {
    if (/^(blob:|data:)/.test(url)) return url;
    throw new Error('角色檔案不可引用外部資源');
  });
  const loader = new GLTFLoader(manager);
  loader.register((parser) => new VRMLoaderPlugin(parser));
  const gltf = await loader.parseAsync(await response.arrayBuffer(), '');
  const vrm: VRM | undefined = gltf.userData.vrm;
  if (!vrm || signal.aborted) {
    VRMUtils.deepDispose(gltf.scene);
    throw new Error('無法載入 VRM');
  }
  signal.addEventListener('abort', () => VRMUtils.deepDispose(vrm.scene));
  canvas.addEventListener('webglcontextlost', fail, { signal });
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true });
  signal.addEventListener('abort', () => {
    renderer.setAnimationLoop(null);
    renderer.dispose();
  });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  const scene = new Scene();
  const light = new DirectionalLight(0xfff4eb, 2);
  light.position.set(1, 2, 3);
  scene.add(vrm.scene, new HemisphereLight(0xffffff, 0xffe2ee, 1.6), light);
  VRMUtils.rotateVRM0(vrm);
  const bone = (
    name: Parameters<VRM['humanoid']['getNormalizedBoneNode']>[0]
  ) => vrm.humanoid.getNormalizedBoneNode(name);
  const head = bone('head');
  const hips = bone('hips');
  if (!head || !hips) throw new Error('角色缺少骨架');
  const left = bone('leftUpperArm');
  const right = bone('rightUpperArm');
  if (left) left.rotation.z = -1.25;
  if (right) right.rotation.z = 1.25;
  const center = head.getWorldPosition(new Vector3());
  const torso = center.y - hips.getWorldPosition(new Vector3()).y;
  if (!(torso > 0)) throw new Error('角色骨架比例錯誤');
  const camera = new OrthographicCamera();
  camera.position.set(center.x, center.y - torso * 0.1, center.z + torso * 3);
  const resize = () => {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    const half = torso * Math.max(0.7, (0.44 * h) / w);
    camera.top = half;
    camera.bottom = -half;
    camera.right = (half * w) / h;
    camera.left = -camera.right;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  };
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  signal.addEventListener('abort', () => observer.disconnect());
  resize();
  const face = vrm.expressionManager;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let last = 0;
  let actionAt = 0;
  let lastAction = '';
  const render = (now: number) => {
    if (now - last < 32 || signal.aborted) return;
    try {
      const {
        emotion,
        intensity = 1,
        gaze,
        mouth,
        action,
        shape = 'aa',
      } = props();
      if ((action ?? '') !== lastAction) {
        lastAction = action ?? '';
        actionAt = now;
      }
      const beat =
        action && now - actionAt < 1200
          ? Math.sin(((now - actionAt) / 1200) * Math.PI)
          : 0;
      const x = emotion === 'thinking' ? -0.6 : gaze.x;
      const y = emotion === 'shy' ? 0.6 : gaze.y;
      head.rotation.set(
        y * 0.22 + (action === 'nod' ? beat * 0.28 : 0),
        x * 0.36,
        (emotion === 'shy' ? 0.12 : 0) + (action === 'tilt' ? beat * 0.22 : 0)
      );
      if (right) right.rotation.z = 1.25 - (action === 'wave' ? beat * 0.9 : 0);
      const weight =
        emotion === 'neutral' ? 0 : Math.max(0, Math.min(1, intensity));
      if (face) {
        face.resetValues();
        face.setValue(expressions[emotion], weight);
        if (!reduced.matches && now % 4100 < 120) face.setValue('blink', 1);
        face.setValue('aa', shape === 'aa' ? mouth : 0);
        face.setValue('ih', shape === 'ih' ? mouth : 0);
        face.setValue('ou', shape === 'ou' ? mouth : 0);
      }
      // The canvas is the VRM face; tests read the weight, action, and mouth.
      canvas.dataset.intensity = weight.toFixed(1);
      if ((mouth ?? 0) > 0) canvas.dataset.shape = shape;
      else delete canvas.dataset.shape;
      if (action) canvas.dataset.action = action;
      else delete canvas.dataset.action;
      vrm.update(Math.min((now - last) / 1000, 0.1));
      renderer.render(scene, camera);
      last = now;
    } catch {
      fail();
    }
  };
  renderer.setAnimationLoop(render);
  render(performance.now());
}
