import {
  AdditiveBlending, BoxGeometry, BufferAttribute, CanvasTexture, Color, DirectionalLight, DoubleSide, Fog, Group, HemisphereLight,
  InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, PointLight,
  RepeatWrapping, Scene, ShaderMaterial, SRGBColorSpace, Vector2, Vector3, WebGLRenderer,
} from "three";
import type { Story } from "./data";

/** Everything that moves. A caller sets these from scroll position or from a video timeline. */
export interface Pose {
  /** 0 to 1: the finance limit comes down from its old value to its new one. */
  drop: number;
  /** 0 to 1: blocked requests stop, one after another. */
  halt: number;
  /** 0 to 1: the three branches move apart. */
  split: number;
  /** 0 to 1: the repaired policy lets them through. */
  mend: number;
  eye: [number, number, number];
  look: [number, number, number];
}

const GROUND = "#0f1618";
const HEIGHT = 6.4;
const MIN = Math.log(500);
const SPAN = Math.log(500_000) - MIN;
export const heightOf = (amount: number) => ((Math.log(Math.max(500, Math.min(500_000, amount))) - MIN) / SPAN) * HEIGHT;

const DEPTH = 3.1;
const APART = 2.7;

/** Fixed pseudo-random numbers, so every visit and every video frame looks the same. */
const rand = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

const vertex = /* glsl */ `
  attribute vec2 along;
  attribute vec4 place;   // height, depth, branch (-1..1), seed
  attribute vec4 fate;    // blocked, stop order, rerouted, rerouted after the fix
  uniform float uTime, uHalt, uSplit, uMend, uPixel;
  uniform vec2 uSize;
  varying float vX, vHalt, vSeed, vFar;
  varying vec2 vGold;
  const float FROM = -34.0, TO = 34.0, FACE = -0.32;

  vec3 path(float x, float halted) {
    float loose = smoothstep(-5.0, -30.0, x);
    float s = place.w * 6.2831;
    float y = place.x + sin(x * 0.21 + s + uTime * 0.16) * 1.1 * loose;
    float z = place.y + place.z * uSplit * ${APART.toFixed(1)} * smoothstep(-26.0, -7.0, x) * smoothstep(34.0, 9.0, x);
    z += cos(x * 0.17 + s * 1.7) * 1.6 * loose;
    // A stopped request buckles against the gate.
    y += sin(x * 5.0 + s * 3.0) * 0.07 * halted * smoothstep(-2.6, FACE, x);
    return vec3(x, y, z);
  }
  void main() {
    float halted = fate.x * smoothstep(fate.y * 0.9, fate.y * 0.9 + 0.1, uHalt);
    float freed = smoothstep(fate.y * 0.55, fate.y * 0.55 + 0.45, uMend);
    float end = mix(mix(TO, FACE, halted), TO, freed * halted);
    float x = min(mix(FROM, TO, along.x), end);
    halted *= 1.0 - freed;
    mat4 m = projectionMatrix * modelViewMatrix;
    vec4 a = m * vec4(path(x, halted), 1.0);
    vec4 b = m * vec4(path(x - 0.12, halted), 1.0);
    vec2 dir = normalize((a.xy / a.w - b.xy / b.w) * uSize + 1e-5);
    float w = max(uPixel * (1.15 + halted * 0.7), 0.017 * (1.0 + halted) * projectionMatrix[1][1] * uSize.y * 0.5 / a.w);
    a.xy += vec2(-dir.y, dir.x) * along.y * w / uSize * a.w;
    gl_Position = a;
    vX = x; vHalt = halted; vSeed = place.w; vFar = a.w;
    vGold = vec2(fate.z, fate.w);
  }
`;

const fragment = /* glsl */ `
  uniform float uTime, uDrop, uMend;
  varying float vX, vHalt, vSeed, vFar;
  varying vec2 vGold;
  void main() {
    vec3 pale = vec3(0.56, 0.67, 0.69), gold = vec3(1.0, 0.60, 0.13), red = vec3(1.0, 0.31, 0.20);
    float flow = fract(vX * 0.045 - uTime * (0.10 + vSeed * 0.09) + vSeed * 7.0);
    float pulse = pow(1.0 - flow, 9.0) * (1.0 - vHalt);
    float past = smoothstep(-0.4, 0.8, vX);
    float isGold = max(vGold.x * uDrop * (1.0 - uMend), vGold.y * uMend) * past;
    vec3 c = mix(pale, gold, isGold);
    c = mix(c, red, vHalt);
    float glow = 0.26 + isGold * 0.45 + vHalt * (0.42 + 1.1 * smoothstep(-2.4, -0.3, vX)) + pulse * (1.0 + isGold);
    float ends = smoothstep(-33.0, -20.0, vX) * smoothstep(33.0, 16.0, vX);
    float haze = smoothstep(46.0, 10.0, vFar) * smoothstep(2.5, 11.0, vFar);
    gl_FragColor = vec4(c * glow * ends * haze, 1.0);
  }
`;

/** Chiselled stone, drawn once into a texture. */
function stoneTexture(): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const g = c.getContext("2d")!;
  g.fillStyle = "#808080";
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 5200; i++) {
    const v = Math.floor(rand(i) * 255);
    g.fillStyle = `rgba(${v},${v},${v},${0.05 + rand(i + 0.5) * 0.16})`;
    const len = 4 + rand(i + 0.2) * 60;
    g.fillRect(rand(i + 0.3) * 512, rand(i + 0.7) * 512, 1 + rand(i + 0.9) * 2, len);
  }
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.repeat.set(1, 2);
  return t;
}

export function createRiver(canvas: HTMLCanvasElement, story: Story, { mirrored = false, pixelRatio = Math.min(devicePixelRatio, 2) } = {}) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.setPixelRatio(pixelRatio);
  renderer.setClearColor(GROUND);
  const scene = new Scene();
  scene.fog = new Fog(GROUND, 14, 44);
  const camera = new PerspectiveCamera(38, 1, 0.1, 120);
  const world = new Group();
  // Arabic reads right to left, so its requests flow that way too.
  world.scale.x = mirrored ? -1 : 1;
  scene.add(world);

  const n = story.strands.length;
  const steps = 240;
  const along = new Float32Array((steps + 1) * 4);
  const index: number[] = [];
  for (let i = 0; i <= steps; i++) {
    // Denser near the gate, where strands stop and buckle.
    const u = (i / steps) * 2 - 1;
    const t = 0.5 + 0.5 * Math.sign(u) * Math.abs(u) ** 1.7;
    along.set([t, -1, t, 1], i * 4);
    if (i < steps) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  const place = new Float32Array(n * 4);
  const fate = new Float32Array(n * 4);
  const stops = story.strands.map((s, i) => (s.blocked ? i : -1)).filter((i) => i >= 0).sort((a, b) => rand(a) - rand(b));
  const order = new Map(stops.map((i, k) => [i, k / stops.length]));
  story.strands.forEach((s, i) => {
    const branch = s.branch - 1;
    place.set([heightOf(s.amount), branch * DEPTH + (rand(i + 9) - 0.5) * (DEPTH - 0.3), branch, rand(i + 40)], i * 4);
    fate.set([s.blocked ? 1 : 0, order.get(i) ?? 0, s.rerouted ? 1 : 0, s.reroutedFixed ? 1 : 0], i * 4);
  });
  const geometry = new InstancedBufferGeometry();
  geometry.instanceCount = n;
  geometry.setIndex(index);
  geometry.setAttribute("position", new BufferAttribute(new Float32Array((steps + 1) * 6), 3));
  geometry.setAttribute("along", new BufferAttribute(along, 2));
  geometry.setAttribute("place", new InstancedBufferAttribute(place, 4));
  geometry.setAttribute("fate", new InstancedBufferAttribute(fate, 4));
  const uniforms = {
    uTime: { value: 0 }, uDrop: { value: 0 }, uHalt: { value: 0 }, uSplit: { value: 0 }, uMend: { value: 0 },
    uPixel: { value: 1 }, uSize: { value: new Vector2(1, 1) },
  };
  const strands = new Mesh(geometry, new ShaderMaterial({ vertexShader: vertex, fragmentShader: fragment, uniforms, transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide }));
  strands.frustumCulled = false;
  world.add(strands);

  const texture = stoneTexture();
  const stone = new MeshStandardMaterial({ color: "#46575b", roughness: 0.72, metalness: 0.12, bumpMap: texture, bumpScale: 2.2, roughnessMap: texture });
  const edge = new MeshBasicMaterial({ color: "#ffb93d", fog: false });
  const TALL = 9;
  const gates = story.branches.map((_, i) => {
    const gate = new Group();
    const slab = new Mesh(new BoxGeometry(0.55, TALL, DEPTH - 0.06), stone);
    slab.position.y = TALL / 2;
    const lip = new Mesh(new BoxGeometry(0.57, 0.035, DEPTH - 0.06), edge);
    gate.add(slab, lip);
    gate.position.z = (i - 1) * DEPTH;
    world.add(gate);
    return gate;
  });
  world.add(new HemisphereLight("#a9c6cb", "#0b1011", 0.55));
  const key = new DirectionalLight("#dfeef0", 2.1);
  key.position.set(-9, 10, 8);
  const rim = new DirectionalLight("#ffcf7d", 1.3);
  rim.position.set(8, 3, 6);
  const heat = new PointLight("#ff4a2c", 0, 14, 1.6);
  heat.position.set(-1.6, 3.4, 0);
  world.add(key, rim, heat);

  const cool = new Color("#ffb93d"), hot = new Color("#ff4a2c");
  const look = new Vector3();
  const from = heightOf(story.limitBefore), to = heightOf(story.limitAfter);

  return {
    resize(width: number, height: number) {
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.fov = camera.aspect < 0.8 ? 64 : camera.aspect < 1.2 ? 50 : 38;
      camera.updateProjectionMatrix();
      uniforms.uSize.value.set(width * pixelRatio, height * pixelRatio);
      uniforms.uPixel.value = pixelRatio;
    },
    draw(pose: Pose, time: number, sway: [number, number] = [0, 0]) {
      const side = mirrored ? -1 : 1;
      uniforms.uTime.value = time;
      uniforms.uDrop.value = pose.drop;
      uniforms.uHalt.value = pose.halt;
      uniforms.uSplit.value = pose.split;
      uniforms.uMend.value = pose.mend;
      const alarm = Math.min(1, pose.halt * 1.6) * (1 - pose.mend);
      edge.color.lerpColors(cool, hot, alarm);
      heat.intensity = alarm * 46;
      gates.forEach((g, i) => {
        g.position.y = from + (to - from) * pose.drop;
        g.position.z = (i - 1) * (DEPTH + pose.split * APART);
      });
      camera.position.set(pose.eye[0] * side + sway[0] * 0.7, pose.eye[1] - sway[1] * 0.4, pose.eye[2]);
      camera.lookAt(look.set(pose.look[0] * side, pose.look[1], pose.look[2]));
      renderer.render(scene, camera);
    },
    dispose() {
      geometry.dispose();
      texture.dispose();
      renderer.dispose();
    },
  };
}
export type River = ReturnType<typeof createRiver>;
