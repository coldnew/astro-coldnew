import {
  type BufferGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  ExtrudeGeometry,
  Group,
  HemisphereLight,
  type Material,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  Scene,
  Shape,
  SphereGeometry,
  TorusGeometry,
  WebGLRenderer,
} from 'three';
import {
  type Appearance,
  type AvatarProps,
  DEFAULT_APPEARANCE,
  type Emotion,
} from './Avatar2D';

// Brow tilt (rad, inner end) and vertical lift per emotion.
const BROWS: Record<Emotion, [number, number]> = {
  neutral: [0, 0],
  happy: [-0.07, 0.006],
  sad: [-0.24, 0.004],
  angry: [0.28, -0.008],
  surprised: [0, 0.02],
  shy: [-0.14, 0],
  thinking: [0.1, 0.004],
};

function heartGeometry() {
  const s = new Shape();
  s.moveTo(0, -0.032);
  s.bezierCurveTo(0.032, -0.008, 0.042, 0.022, 0.02, 0.034);
  s.bezierCurveTo(0.008, 0.04, 0, 0.03, 0, 0.02);
  s.bezierCurveTo(0, 0.03, -0.008, 0.04, -0.02, 0.034);
  s.bezierCurveTo(-0.042, 0.022, -0.032, -0.008, 0, -0.032);
  return new ExtrudeGeometry(s, {
    depth: 0.016,
    bevelEnabled: true,
    bevelThickness: 0.005,
    bevelSize: 0.004,
    bevelSegments: 2,
  });
}

function vneckGeometry() {
  const s = new Shape();
  s.moveTo(-0.078, 0.068);
  s.lineTo(0.078, 0.068);
  s.lineTo(0, -0.072);
  s.closePath();
  return new ExtrudeGeometry(s, {
    depth: 0.016,
    bevelEnabled: false,
  });
}

function sailorCollarGeometry() {
  const s = new Shape();
  s.moveTo(-0.185, 0.045);
  s.lineTo(-0.065, 0.068);
  s.lineTo(0, -0.088);
  s.lineTo(0.065, 0.068);
  s.lineTo(0.185, 0.045);
  s.lineTo(0.15, -0.048);
  s.lineTo(0, -0.105);
  s.lineTo(-0.15, -0.048);
  s.closePath();
  return new ExtrudeGeometry(s, {
    depth: 0.018,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.004,
    bevelSegments: 2,
  });
}

export function showBuiltIn3D(
  canvas: HTMLCanvasElement,
  props: () => AvatarProps,
  signal: AbortSignal,
  fail: () => void
) {
  if (signal.aborted) return;
  canvas.addEventListener('webglcontextlost', fail, { signal });
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));

  const geometries: BufferGeometry[] = [];
  const materials: Material[] = [];
  const trackGeo = <T extends BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = (
    color: string,
    opts: { roughness?: number; transparent?: boolean; opacity?: number } = {}
  ) => {
    const m = new MeshStandardMaterial({
      color: new Color(color),
      roughness: opts.roughness ?? 0.78,
      metalness: 0.04,
      transparent: opts.transparent ?? false,
      opacity: opts.opacity ?? 1,
    });
    materials.push(m);
    return m;
  };

  signal.addEventListener('abort', () => {
    renderer.setAnimationLoop(null);
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
    renderer.dispose();
  });

  const initial = props().appearance ?? DEFAULT_APPEARANCE;
  const skinMat = trackMat(initial.skin, { roughness: 0.82 });
  const hairMat = trackMat(initial.hairColor, { roughness: 0.66 });
  const eyeMat = trackMat(initial.eyeColor, { roughness: 0.32 });
  const outfitMat = trackMat(initial.outfitColor, { roughness: 0.82 });
  const whiteMat = trackMat('#ffffff', { roughness: 0.6 });
  const lineMat = trackMat('#3a2d5a', { roughness: 0.55 });
  const mouthMat = trackMat('#c0566a', { roughness: 0.62 });
  const mouthDarkMat = trackMat('#7a293c', { roughness: 0.85 });
  const blushMat = trackMat('#f6a6b2', {
    roughness: 0.9,
    transparent: true,
    opacity: 0.25,
  });
  const heartMat = trackMat('#ff8fab', { roughness: 0.52 });
  const ribbonMat = trackMat('#ff6f91', { roughness: 0.6 });
  const ribbonTrimMat = trackMat('#d94f74', { roughness: 0.6 });
  const sailorTieMat = trackMat('#dc546c', { roughness: 0.68 });
  const sailorKnotMat = trackMat('#ff8994', { roughness: 0.6 });
  const petalMat = trackMat('#ffd1dc', { roughness: 0.65 });
  const pollenMat = trackMat('#ffc94d', { roughness: 0.6 });

  const scene = new Scene();
  const keyLight = new DirectionalLight(0xfff5ec, 1.55);
  keyLight.position.set(1.2, 2.0, 2.6);
  const rimLight = new DirectionalLight(0xeae3ff, 0.7);
  rimLight.position.set(-1.5, 1.2, -1.6);
  scene.add(new HemisphereLight(0xffffff, 0xffdfea, 1.55), keyLight, rimLight);

  const root = new Group();
  scene.add(root);

  const sphere = trackGeo(new SphereGeometry(1, 28, 20));
  const smallSphere = trackGeo(new SphereGeometry(1, 18, 14));
  const makePart = (
    geo: BufferGeometry,
    mat: Material,
    pos: [number, number, number],
    scale: [number, number, number] = [1, 1, 1],
    rot: [number, number, number] = [0, 0, 0]
  ) => {
    const mesh = new Mesh(geo, mat);
    mesh.position.set(...pos);
    mesh.scale.set(...scale);
    mesh.rotation.set(...rot);
    return mesh;
  };

  // Body & shoulders.
  const bodyGroup = new Group();
  root.add(bodyGroup);

  const neckGeo = trackGeo(new CylinderGeometry(0.056, 0.064, 0.21, 20));
  bodyGroup.add(makePart(neckGeo, skinMat, [0, -0.21, 0.008]));

  const torsoGeo = trackGeo(new CylinderGeometry(0.148, 0.232, 0.48, 24));
  bodyGroup.add(makePart(torsoGeo, outfitMat, [0, -0.5, 0], [1.14, 1, 0.72]));
  bodyGroup.add(
    makePart(smallSphere, outfitMat, [0, -0.28, 0], [0.165, 0.075, 0.115])
  );

  const sleeveGeo = trackGeo(new CylinderGeometry(0.056, 0.064, 0.3, 18));
  const leftArmPivot = new Group();
  leftArmPivot.position.set(0.205, -0.32, 0);
  leftArmPivot.rotation.z = 0.22;
  leftArmPivot.add(
    makePart(smallSphere, outfitMat, [0, 0, 0], [0.06, 0.06, 0.06])
  );
  leftArmPivot.add(makePart(sleeveGeo, outfitMat, [0, -0.15, 0]));
  leftArmPivot.add(
    makePart(smallSphere, skinMat, [0, -0.31, 0.01], [0.044, 0.046, 0.044])
  );
  bodyGroup.add(leftArmPivot);

  const rightArmPivot = new Group();
  rightArmPivot.position.set(-0.205, -0.32, 0);
  rightArmPivot.rotation.z = -0.22;
  rightArmPivot.add(
    makePart(smallSphere, outfitMat, [0, 0, 0], [0.06, 0.06, 0.06])
  );
  rightArmPivot.add(makePart(sleeveGeo, outfitMat, [0, -0.15, 0]));
  rightArmPivot.add(
    makePart(smallSphere, skinMat, [0, -0.31, 0.01], [0.044, 0.046, 0.044])
  );
  bodyGroup.add(rightArmPivot);

  // Outfits.
  const vneckGroup = new Group();
  const vneckGeo = trackGeo(vneckGeometry());
  vneckGroup.add(
    makePart(vneckGeo, whiteMat, [0, -0.318, 0.106], [1, 1, 1], [-0.18, 0, 0])
  );
  bodyGroup.add(vneckGroup);

  const hoodieGroup = new Group();
  const hoodCollarGeo = trackGeo(new TorusGeometry(0.118, 0.036, 14, 28));
  hoodieGroup.add(
    makePart(
      hoodCollarGeo,
      outfitMat,
      [0, -0.295, -0.01],
      [1.22, 1.02, 0.85],
      [Math.PI * 0.45, 0, 0]
    )
  );
  const cordGeo = trackGeo(new CylinderGeometry(0.008, 0.008, 0.15, 10));
  hoodieGroup.add(
    makePart(
      cordGeo,
      whiteMat,
      [-0.048, -0.39, 0.135],
      [1, 1, 1],
      [-0.22, 0, 0.06]
    ),
    makePart(
      cordGeo,
      whiteMat,
      [0.048, -0.38, 0.135],
      [1, 1, 1],
      [-0.22, 0, -0.06]
    )
  );
  bodyGroup.add(hoodieGroup);

  const sailorGroup = new Group();
  const sailorCollarGeo = trackGeo(sailorCollarGeometry());
  sailorGroup.add(
    makePart(
      sailorCollarGeo,
      whiteMat,
      [0, -0.31, 0.088],
      [1, 1, 1],
      [-0.22, 0, 0]
    ),
    makePart(
      sailorCollarGeo,
      whiteMat,
      [0, -0.29, -0.09],
      [1, 0.9, 1],
      [Math.PI * 0.36, 0, 0]
    )
  );
  const bowLobeGeo = trackGeo(new CylinderGeometry(0.014, 0.036, 0.072, 12));
  sailorGroup.add(
    makePart(
      bowLobeGeo,
      sailorTieMat,
      [-0.036, -0.395, 0.138],
      [1, 1, 0.45],
      [0, 0, -Math.PI * 0.42]
    ),
    makePart(
      bowLobeGeo,
      sailorTieMat,
      [0.036, -0.395, 0.138],
      [1, 1, 0.45],
      [0, 0, Math.PI * 0.42]
    ),
    makePart(
      smallSphere,
      sailorKnotMat,
      [0, -0.395, 0.146],
      [0.022, 0.022, 0.018]
    )
  );
  bodyGroup.add(sailorGroup);

  // Head pivot sits at neck top for natural nodding and tilting.
  const headPivot = new Group();
  headPivot.position.set(0, -0.14, 0);
  root.add(headPivot);

  const headCenter = new Group();
  headCenter.position.set(0, 0.22, 0);
  headPivot.add(headCenter);

  // Face & ears.
  headCenter.add(makePart(sphere, skinMat, [0, 0, 0], [0.242, 0.258, 0.226]));
  headCenter.add(
    makePart(
      smallSphere,
      skinMat,
      [-0.232, -0.025, -0.015],
      [0.03, 0.044, 0.026]
    ),
    makePart(
      smallSphere,
      skinMat,
      [0.232, -0.025, -0.015],
      [0.03, 0.044, 0.026]
    )
  );

  // Subtle nose & cheek blush.
  headCenter.add(
    makePart(smallSphere, skinMat, [0, -0.032, 0.224], [0.013, 0.01, 0.012])
  );
  const blushLeft = makePart(
    smallSphere,
    blushMat,
    [-0.12, -0.068, 0.184],
    [0.042, 0.022, 0.01],
    [0.14, -0.46, 0]
  );
  const blushRight = makePart(
    smallSphere,
    blushMat,
    [0.12, -0.068, 0.184],
    [0.042, 0.022, 0.01],
    [0.14, 0.46, 0]
  );
  headCenter.add(blushLeft, blushRight);

  // Eyes & brows.
  const browGeo = trackGeo(
    new TorusGeometry(0.056, 0.0055, 8, 16, Math.PI * 0.48)
  );
  const lashGeo = trackGeo(
    new TorusGeometry(0.044, 0.006, 8, 18, Math.PI * 0.78)
  );
  const happyEyeGeo = trackGeo(
    new TorusGeometry(0.036, 0.0065, 8, 16, Math.PI * 0.8)
  );

  const makeEye = (side: -1 | 1) => {
    const socket = new Group();
    socket.position.set(side * 0.09, 0.008, 0.194);
    socket.rotation.y = side * 0.28;

    const openGroup = new Group();
    openGroup.add(
      makePart(smallSphere, whiteMat, [0, 0, 0], [0.042, 0.052, 0.016])
    );

    const irisGroup = new Group();
    irisGroup.add(
      makePart(smallSphere, eyeMat, [0, -0.002, 0.011], [0.03, 0.039, 0.012]),
      makePart(smallSphere, lineMat, [0, -0.003, 0.017], [0.016, 0.021, 0.009]),
      makePart(
        smallSphere,
        whiteMat,
        [side * 0.01, 0.013, 0.022],
        [0.0095, 0.0095, 0.006]
      ),
      makePart(
        smallSphere,
        whiteMat,
        [-side * 0.009, -0.011, 0.022],
        [0.005, 0.005, 0.004]
      )
    );
    openGroup.add(irisGroup);
    openGroup.add(
      makePart(
        lashGeo,
        lineMat,
        [0, 0.012, 0.012],
        [1, 0.88, 1],
        [0, 0, Math.PI * 0.11]
      )
    );

    const happyArc = makePart(
      happyEyeGeo,
      lineMat,
      [0, -0.006, 0.014],
      [1, 0.85, 1],
      [0, 0, Math.PI * 0.1]
    );
    happyArc.visible = false;

    const browPivot = new Group();
    browPivot.position.set(0, 0.072, 0.01);
    browPivot.add(
      makePart(
        browGeo,
        lineMat,
        [0, -0.02, 0],
        [1, 1, 1],
        [0, 0, Math.PI * 0.26]
      )
    );

    socket.add(openGroup, happyArc, browPivot);
    headCenter.add(socket);
    return { openGroup, irisGroup, happyArc, browPivot };
  };

  const leftEye = makeEye(-1);
  const rightEye = makeEye(1);

  // Mouth (closed arc + open viseme ring).
  const mouthGroup = new Group();
  mouthGroup.position.set(0, -0.106, 0.204);
  headCenter.add(mouthGroup);

  const closedMouthGeo = trackGeo(
    new TorusGeometry(0.028, 0.0052, 8, 18, Math.PI * 0.72)
  );
  const closedMouth = makePart(
    closedMouthGeo,
    mouthMat,
    [0, 0.012, 0],
    [1, 1, 1],
    [0, 0, Math.PI * 1.14]
  );
  mouthGroup.add(closedMouth);

  const openMouthGroup = new Group();
  const lipGeo = trackGeo(new TorusGeometry(0.023, 0.0052, 10, 22));
  openMouthGroup.add(
    makePart(smallSphere, mouthDarkMat, [0, 0, -0.002], [0.022, 0.022, 0.008]),
    makePart(lipGeo, mouthMat, [0, 0, 0.002])
  );
  openMouthGroup.visible = false;
  mouthGroup.add(openMouthGroup);

  // Hair cap, sculpted bangs & ahoge.
  const hairBaseGroup = new Group();
  headCenter.add(hairBaseGroup);
  hairBaseGroup.add(
    makePart(sphere, hairMat, [0, 0.036, -0.035], [0.258, 0.256, 0.238])
  );
  // Smooth tapered bangs (wider inside the cap, tapering down to soft tips).
  const bangGeo = trackGeo(new CylinderGeometry(0.052, 0.006, 0.2, 14));
  const bangs: [number, number, number, number, number, number][] = [
    [-0.145, 0.145, 0.135, -0.26, 0.34, -0.22],
    [-0.08, 0.16, 0.17, -0.34, 0.14, -0.08],
    [-0.02, 0.168, 0.182, -0.38, 0.04, 0.04],
    [0.045, 0.165, 0.178, -0.36, -0.08, 0.1],
    [0.105, 0.155, 0.162, -0.32, -0.22, 0.18],
    [0.155, 0.14, 0.13, -0.26, -0.36, 0.24],
  ];
  for (const [x, y, z, rx, ry, rz] of bangs) {
    hairBaseGroup.add(
      makePart(bangGeo, hairMat, [x, y, z], [1, 1, 0.42], [rx, ry, rz])
    );
  }
  // Soft rounded side locks framing the cheeks.
  hairBaseGroup.add(
    makePart(
      sphere,
      hairMat,
      [-0.22, -0.015, 0.065],
      [0.044, 0.165, 0.042],
      [0.08, 0, 0.08]
    ),
    makePart(
      sphere,
      hairMat,
      [0.22, -0.015, 0.065],
      [0.044, 0.165, 0.042],
      [0.08, 0, -0.08]
    )
  );
  // Ahoge sprout.
  const ahogeGeo = trackGeo(
    new TorusGeometry(0.05, 0.011, 8, 16, Math.PI * 0.7)
  );
  hairBaseGroup.add(
    makePart(ahogeGeo, hairMat, [0.035, 0.285, 0.01], [1, 1, 0.7], [0, 0, 0.8])
  );

  // Hair style extensions (positioned cleanly behind the neck).
  const longHair = new Group();
  const longCurtainGeo = trackGeo(new CylinderGeometry(0.245, 0.295, 0.56, 22));
  longHair.add(
    makePart(longCurtainGeo, hairMat, [0, -0.18, -0.16], [1.05, 1, 0.4])
  );
  longHair.add(
    makePart(
      sphere,
      hairMat,
      [-0.22, -0.17, 0.035],
      [0.048, 0.22, 0.046],
      [0.06, 0, 0.06]
    ),
    makePart(
      sphere,
      hairMat,
      [0.22, -0.17, 0.035],
      [0.048, 0.22, 0.046],
      [0.06, 0, -0.06]
    )
  );
  headCenter.add(longHair);

  const bobHair = new Group();
  const bobCurtainGeo = trackGeo(new CylinderGeometry(0.24, 0.27, 0.28, 22));
  bobHair.add(
    makePart(bobCurtainGeo, hairMat, [0, -0.06, -0.145], [1.05, 1, 0.44]),
    makePart(sphere, hairMat, [-0.21, -0.14, 0.01], [0.068, 0.1, 0.07]),
    makePart(sphere, hairMat, [0.21, -0.14, 0.01], [0.068, 0.1, 0.07])
  );
  headCenter.add(bobHair);

  const twintailsHair = new Group();
  const tieGeo = trackGeo(new TorusGeometry(0.036, 0.01, 8, 16));
  const leftTwintail = new Group();
  leftTwintail.position.set(-0.245, 0.12, -0.055);
  leftTwintail.rotation.z = -0.22;
  leftTwintail.add(
    makePart(tieGeo, ribbonMat, [0, 0, 0], [1, 1, 1], [Math.PI * 0.4, 0, 0]),
    makePart(
      sphere,
      hairMat,
      [-0.03, -0.21, -0.02],
      [0.056, 0.25, 0.05],
      [0.08, 0, -0.1]
    )
  );
  const rightTwintail = new Group();
  rightTwintail.position.set(0.245, 0.12, -0.055);
  rightTwintail.rotation.z = 0.22;
  rightTwintail.add(
    makePart(tieGeo, ribbonMat, [0, 0, 0], [1, 1, 1], [Math.PI * 0.4, 0, 0]),
    makePart(
      sphere,
      hairMat,
      [0.03, -0.21, -0.02],
      [0.056, 0.25, 0.05],
      [0.08, 0, 0.1]
    )
  );
  twintailsHair.add(leftTwintail, rightTwintail);
  headCenter.add(twintailsHair);

  const ponytailHair = new Group();
  const ponyGroup = new Group();
  ponyGroup.position.set(0.09, 0.14, -0.22);
  ponyGroup.add(
    makePart(tieGeo, ribbonMat, [0, 0, 0], [1, 1, 1], [0.25, -0.3, 0]),
    makePart(
      sphere,
      hairMat,
      [0.07, -0.2, -0.06],
      [0.065, 0.26, 0.06],
      [0.24, 0, 0.28]
    )
  );
  ponytailHair.add(ponyGroup);
  headCenter.add(ponytailHair);

  // Accessories.
  const heartAcc = new Group();
  const heartGeo = trackGeo(heartGeometry());
  heartAcc.add(
    makePart(
      heartGeo,
      heartMat,
      [0.195, 0.235, 0.085],
      [1, 1, 1],
      [-0.15, 0.35, -0.25]
    )
  );
  headCenter.add(heartAcc);

  const ribbonAcc = new Group();
  const ribLobeGeo = trackGeo(new CylinderGeometry(0.014, 0.044, 0.09, 12));
  ribbonAcc.add(
    makePart(
      ribLobeGeo,
      ribbonMat,
      [-0.046, 0.278, 0.035],
      [1, 1, 0.42],
      [0, 0, -Math.PI * 0.43]
    ),
    makePart(
      ribLobeGeo,
      ribbonMat,
      [0.046, 0.278, 0.035],
      [1, 1, 0.42],
      [0, 0, Math.PI * 0.43]
    ),
    makePart(
      smallSphere,
      ribbonTrimMat,
      [0, 0.278, 0.048],
      [0.024, 0.024, 0.018]
    )
  );
  headCenter.add(ribbonAcc);

  const glassesAcc = new Group();
  const lensFrameGeo = trackGeo(new TorusGeometry(0.064, 0.0048, 10, 28));
  const bridgeGeo = trackGeo(
    new TorusGeometry(0.03, 0.0042, 8, 14, Math.PI * 0.6)
  );
  glassesAcc.add(
    makePart(
      lensFrameGeo,
      lineMat,
      [-0.092, 0.008, 0.228],
      [1, 1, 1],
      [0, -0.22, 0]
    ),
    makePart(
      lensFrameGeo,
      lineMat,
      [0.092, 0.008, 0.228],
      [1, 1, 1],
      [0, 0.22, 0]
    ),
    makePart(
      bridgeGeo,
      lineMat,
      [0, 0.008, 0.236],
      [1, 1, 1],
      [0, 0, Math.PI * 0.2]
    )
  );
  headCenter.add(glassesAcc);

  const flowerAcc = new Group();
  const flowerCenter = new Group();
  flowerCenter.position.set(0.205, 0.19, 0.105);
  flowerCenter.rotation.set(-0.18, 0.55, -0.2);
  for (let i = 0; i < 5; i++) {
    const angle = (i * Math.PI * 2) / 5;
    flowerCenter.add(
      makePart(
        smallSphere,
        petalMat,
        [Math.sin(angle) * 0.024, Math.cos(angle) * 0.024, 0],
        [0.015, 0.022, 0.008],
        [0, 0, -angle]
      )
    );
  }
  flowerCenter.add(
    makePart(smallSphere, pollenMat, [0, 0, 0.007], [0.014, 0.014, 0.009])
  );
  flowerAcc.add(flowerCenter);
  headCenter.add(flowerAcc);

  // Camera & responsive resize.
  const fov = 32;
  const camera = new PerspectiveCamera(fov, 1, 0.1, 20);
  const resize = () => {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    const aspect = w / h;
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    const halfTan = Math.tan(((fov / 2) * Math.PI) / 180);
    const z = Math.max(2.38, 0.48 / (halfTan * Math.min(aspect, 1)));
    camera.position.set(0, -0.02, z);
    camera.lookAt(0, -0.03, 0);
    renderer.setSize(w, h, false);
  };
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  signal.addEventListener('abort', () => observer.disconnect());
  resize();

  const applyAppearance = (look: Appearance) => {
    skinMat.color.set(look.skin);
    hairMat.color.set(look.hairColor);
    eyeMat.color.set(look.eyeColor);
    outfitMat.color.set(look.outfitColor);
    longHair.visible = look.hair === 'long';
    bobHair.visible = look.hair === 'bob';
    twintailsHair.visible = look.hair === 'twintails';
    ponytailHair.visible = look.hair === 'ponytail';
    vneckGroup.visible = look.outfit === 'vneck';
    hoodieGroup.visible = look.outfit === 'hoodie';
    sailorGroup.visible = look.outfit === 'sailor';
    heartAcc.visible = look.accessory === 'heart';
    ribbonAcc.visible = look.accessory === 'ribbon';
    glassesAcc.visible = look.accessory === 'glasses';
    flowerAcc.visible = look.accessory === 'flower';
    canvas.dataset.hair = look.hair;
    canvas.dataset.outfit = look.outfit;
    canvas.dataset.accessory = look.accessory;
  };

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let last = -Infinity;
  let lastAppearance: Appearance | undefined;
  let actionAt = 0;
  let lastAction = '';
  let nextBlinkAt = performance.now() + 2600;
  let blinkUntil = 0;
  let nextIdleTiltAt = performance.now() + 6500;
  let idleTiltUntil = 0;
  let idleTiltDir = 1;

  const render = (now: number) => {
    if (now - last < 30 || signal.aborted) return;
    try {
      const {
        emotion,
        intensity = 1,
        gaze,
        mouth,
        appearance = DEFAULT_APPEARANCE,
        still = false,
        action,
        shape = 'aa',
      } = props();

      if (appearance !== lastAppearance) {
        applyAppearance(appearance);
        lastAppearance = appearance;
      }

      if ((action ?? '') !== lastAction) {
        lastAction = action ?? '';
        actionAt = now;
      }
      const beat =
        action && now - actionAt < 1200
          ? Math.sin(((now - actionAt) / 1200) * Math.PI)
          : 0;

      // Blinking & occasional idle head tilt.
      let isBlinking = false;
      if (!still && !reduced.matches) {
        if (now >= nextBlinkAt) {
          blinkUntil = now + 130;
          nextBlinkAt = now + 2600 + Math.random() * 2800;
        }
        isBlinking = now < blinkUntil;

        if (!action && now >= nextIdleTiltAt) {
          idleTiltDir = Math.random() < 0.5 ? 1 : -1;
          idleTiltUntil = now + 1600;
          nextIdleTiltAt = now + 6000 + Math.random() * 6000;
        }
      }
      const idleTilt =
        !still && !reduced.matches && !action && now < idleTiltUntil
          ? idleTiltDir *
            0.09 *
            Math.sin((1 - (idleTiltUntil - now) / 1600) * Math.PI)
          : 0;

      // Subtle breathing bob.
      const breath =
        still || reduced.matches ? 0 : Math.sin(now * 0.0022) * 0.012;
      root.position.y = breath;

      const lookX =
        emotion === 'thinking' ? -0.6 : emotion === 'shy' ? 0.3 : gaze.x;
      const lookY =
        emotion === 'thinking' ? -0.7 : emotion === 'shy' ? 0.6 : gaze.y;

      headPivot.rotation.set(
        lookY * 0.16 + (action === 'nod' ? beat * 0.28 : 0),
        lookX * 0.26,
        (emotion === 'shy' ? 0.09 : 0) +
          idleTilt +
          (action === 'tilt' ? beat * 0.22 : 0)
      );

      rightArmPivot.rotation.z = -0.22 - (action === 'wave' ? beat * 2.05 : 0);
      if (action === 'wave') {
        rightArmPivot.rotation.x = Math.sin(now * 0.014) * 0.18 * beat;
      } else {
        rightArmPivot.rotation.x = 0;
      }

      // Secondary bounce on twintails & ponytail.
      const hairSwing = headPivot.rotation.z * 0.45;
      leftTwintail.rotation.z = -0.22 - hairSwing;
      rightTwintail.rotation.z = 0.22 - hairSwing;
      ponyGroup.rotation.z = -hairSwing;

      // Expression strength & facial rig.
      const weight =
        emotion === 'neutral' ? 0 : Math.max(0, Math.min(1, intensity));
      const [fullTilt, fullLift] = BROWS[emotion];
      const browTilt = fullTilt * weight;
      const browLift = fullLift * weight;
      leftEye.browPivot.position.y = 0.072 + browLift;
      leftEye.browPivot.rotation.z = browTilt;
      rightEye.browPivot.position.y = 0.072 + browLift;
      rightEye.browPivot.rotation.z = -browTilt;

      const open = Math.max(0, Math.min(1, mouth));
      const closedHappy = emotion === 'happy' && open < 0.1 && weight >= 0.7;
      const eyeScaleY = isBlinking
        ? 0.08
        : emotion === 'surprised'
          ? 1 + 0.15 * weight
          : 1;

      for (const eye of [leftEye, rightEye]) {
        eye.openGroup.visible = !closedHappy;
        eye.happyArc.visible = closedHappy;
        eye.openGroup.scale.y = eyeScaleY;
        eye.irisGroup.position.set(lookX * 0.014, -lookY * 0.011, 0);
      }

      const blushTarget =
        emotion === 'shy' ? 0.85 : emotion === 'happy' ? 0.5 : 0.25;
      blushMat.opacity = 0.25 + (blushTarget - 0.25) * weight;

      if (open > 0.05) {
        closedMouth.visible = false;
        openMouthGroup.visible = true;
        const sx =
          shape === 'ih'
            ? 1.15 + open * 0.55
            : shape === 'ou'
              ? 0.55 + open * 0.3
              : 0.85 + open * 0.35;
        const sy =
          shape === 'ih'
            ? 0.35 + open * 0.45
            : shape === 'ou'
              ? 0.65 + open * 0.85
              : 0.45 + open * 0.95;
        openMouthGroup.scale.set(sx, sy, 1);
      } else {
        closedMouth.visible = true;
        openMouthGroup.visible = false;
        const targetCurve =
          emotion === 'sad' || emotion === 'angry'
            ? -0.8
            : emotion === 'thinking' || emotion === 'surprised'
              ? 0.12
              : 1.0;
        const curve = 1.0 + (targetCurve - 1.0) * weight;
        closedMouth.scale.y = curve;
        closedMouth.position.y = curve < 0 ? -0.004 : 0.012;
      }

      canvas.dataset.intensity = weight.toFixed(1);
      if (open > 0) canvas.dataset.shape = shape;
      else delete canvas.dataset.shape;
      if (action) canvas.dataset.action = action;
      else delete canvas.dataset.action;

      renderer.render(scene, camera);
      last = now;
    } catch {
      fail();
    }
  };

  renderer.setAnimationLoop(render);
  render(performance.now());
}
