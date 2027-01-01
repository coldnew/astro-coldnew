// A tiny original test puppet. Build the GLB in memory, no downloaded model.
import { SphereGeometry } from 'three';

export function testVrm(uri) {
  const nodes = [];
  const humanBones = {};
  const bone = (name, parent, ...translation) => {
    const node = nodes.push({ name, translation, children: [] }) - 1;
    humanBones[name] = { node };
    if (parent) nodes[humanBones[parent].node].children.push(node);
  };
  bone('hips', null, 0, 0.9, 0);
  bone('spine', 'hips', 0, 0.25, 0);
  bone('head', 'spine', 0, 0.45, 0);
  for (const [side, x] of [
    ['left', 1],
    ['right', -1],
  ]) {
    bone(`${side}UpperArm`, 'spine', x * 0.2, 0.22, 0);
    bone(`${side}LowerArm`, `${side}UpperArm`, x * 0.25, 0, 0);
    bone(`${side}Hand`, `${side}LowerArm`, x * 0.22, 0, 0);
    bone(`${side}UpperLeg`, 'hips', x * 0.1, 0, 0);
    bone(`${side}LowerLeg`, `${side}UpperLeg`, 0, -0.4, 0);
    bone(`${side}Foot`, `${side}LowerLeg`, 0, -0.4, 0);
  }
  const positions = [],
    colors = [],
    smile = [],
    open = [];
  const sphere = new SphereGeometry(1, 24, 16)
    .toNonIndexed()
    .getAttribute('position');
  function part(x, y, z, w, h, d, color, mouth = false) {
    for (let i = 0; i < sphere.count; i++) {
      const u = sphere.getX(i);
      positions.push(x + w * u, y + h * sphere.getY(i), z + d * sphere.getZ(i));
      colors.push(...color);
      open.push(0, mouth ? 0.05 * sphere.getY(i) : 0, 0);
      smile.push(0, mouth ? 0.04 * u * u : 0, 0);
    }
  }
  const ink = [0.04, 0.035, 0.12];
  part(0, -0.46, 0, 0.32, 0.23, 0.2, [0.16, 0.28, 0.8]);
  part(0, 0.03, 0, 0.27, 0.28, 0.22, [0.3, 0.78, 0.7]);
  for (const x of [-0.1, 0.1]) {
    part(x, 0.05, 0.205, 0.02, 0.038, 0.02, ink);
    part(2 * x, 0.23, 0, 0.1, 0.12, 0.09, [0.2, 0.55, 0.5]);
  }
  part(0, -0.06, 0.211, 0.067, 0.012, 0.014, ink, true);
  const bin = Buffer.from(
    new Float32Array([...positions, ...colors, ...smile, ...open]).buffer
  );
  const size = positions.length * 4;
  nodes[humanBones.head.node].mesh = 0;
  const json = JSON.stringify({
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes,
    extensionsUsed: ['VRMC_vrm', 'KHR_materials_unlit'],
    extensions: {
      VRMC_vrm: {
        specVersion: '1.0',
        meta: {
          name: 'Mint',
          authors: ['Fixture'],
          licenseUrl: 'https://vrm.dev/licenses/1.0/',
        },
        humanoid: { humanBones },
        expressions: {
          preset: {
            aa: {
              morphTargetBinds: [
                { node: humanBones.head.node, index: 1, weight: 1 },
              ],
            },
            happy: {
              morphTargetBinds: [
                { node: humanBones.head.node, index: 0, weight: 1 },
              ],
            },
          },
        },
      },
    },
    meshes: [
      {
        primitives: [
          {
            attributes: { POSITION: 0, COLOR_0: 1 },
            targets: [{ POSITION: 2 }, { POSITION: 3 }],
            material: 0,
          },
        ],
      },
    ],
    materials: [{ extensions: { KHR_materials_unlit: {} } }],
    buffers: [{ byteLength: bin.length, uri }],
    bufferViews: [0, 1, 2, 3].map((i) => ({
      buffer: 0,
      byteOffset: i * size,
      byteLength: size,
    })),
    accessors: [0, 1, 2, 3].map((bufferView) => ({
      bufferView,
      componentType: 5126,
      count: positions.length / 3,
      type: 'VEC3',
      min: [-1, -1, -1],
      max: [1, 1, 1],
    })),
  });
  const chunk = Buffer.from(json.padEnd(Math.ceil(json.length / 4) * 4));
  const words = (...values) => Buffer.from(new Uint32Array(values).buffer);
  return Buffer.concat([
    words(
      0x46546c67,
      2,
      28 + chunk.length + bin.length,
      chunk.length,
      0x4e4f534a
    ),
    chunk,
    words(bin.length, 0x004e4942),
    bin,
  ]);
}
