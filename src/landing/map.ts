import {
  AmbientLight, CatmullRomCurve3, CircleGeometry, Color, DirectionalLight, DynamicDrawUsage, Fog, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, PerspectiveCamera, PointLight, RingGeometry, Scene, ShaderMaterial, SphereGeometry, TubeGeometry, Vector3, Vector4, WebGLRenderer,
} from "three";
import type { Journey } from "./model";
import outline from "./outline.json";

/**
 * The country as a field of dots, with the year's requests moving across it.
 * Each ball is one request from the engine's replay: it starts in its branch,
 * visits the branch of everyone who signs it, and leaves when it is complete.
 * One that cannot finish drops onto the pile above its city and stays.
 */
export interface City { x: number; y: number }
export interface Spot { x: number; y: number }
export interface MapHandle { show(journeys: Journey[]): void; destroy(): void }

const NIGHT = new Color("#090c24"), PALE = new Color("#c9d0ff"), LIVE = new Color("#7484ff"), STOP = new Color("#ff4a1c");
const R = 0.17;
const CYCLE = 15;
const LEG = 1.5;

const inside = (x: number, y: number) => {
  let hit = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const [xi, yi] = outline[i]!, [xj, yj] = outline[j]!;
    if (yi! > y !== yj! > y && x < ((xj! - xi!) * (y - yi!)) / (yj! - yi!) + xi!) hit = !hit;
  }
  return hit;
};

/** The n-th place in a pile: seven to a layer, each layer turned into the gaps of the one below. */
function seat(n: number, out: Vector3) {
  const layer = Math.floor(n / 7), k = n % 7;
  const a = (k / 6) * Math.PI * 2 + layer * 0.52, r = k === 6 ? 0 : R * 2.04;
  return out.set(Math.cos(a) * r, R + layer * R * 1.72, Math.sin(a) * r);
}

export function createMap(canvas: HTMLCanvasElement, cities: City[], still: boolean, place: (spots: Spot[]) => void): MapHandle {
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.setClearColor(NIGHT);
  const scene = new Scene();
  scene.fog = new Fog(NIGHT, 26, 46);
  const camera = new PerspectiveCamera(30, 1, 0.1, 100);
  const world = new Group();
  scene.add(world);
  scene.add(new AmbientLight("#8f9bff", 1.1));
  const sun = new DirectionalLight("#ffffff", 2.6);
  sun.position.set(-6, 12, 7);
  scene.add(sun);
  const at = cities.map((c) => new Vector3(c.x, 0, -c.y));

  // Ground
  const dots: number[] = [];
  const step = 0.3;
  for (let row = 0, y = -7.7; y < 8.2; y += step * 0.866, row++) for (let x = -9.6 + (row % 2) * step * 0.5; x < 9.8; x += step) if (inside(x, y)) dots.push(x, -y);
  const count = dots.length / 2;
  const heat = cities.map((_, i) => new Vector4(at[i]!.x, at[i]!.z, 0, 0));
  const ground = new ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uTime: { value: 0 }, uIn: { value: still ? 1 : 0 }, uHeat: { value: heat }, uPale: { value: PALE }, uLive: { value: LIVE }, uStop: { value: STOP }, uOrigin: { value: at[0] } },
    vertexShader: `
      attribute vec2 spot; uniform float uTime, uIn; uniform vec4 uHeat[${cities.length}]; uniform vec3 uPale, uLive, uStop, uOrigin;
      varying vec3 vC; varying float vA; varying vec2 vP;
      void main() {
        float d0 = distance(spot, uOrigin.xz);
        float born = smoothstep(0., .22, uIn * 1.25 - d0 / 15.);
        float glow = 0., red = 0., lift = 0.;
        for (int i = 0; i < ${cities.length}; i++) {
          float d = distance(spot, uHeat[i].xy);
          float reach = 1. + uHeat[i].z * 3.4;
          red = max(red, smoothstep(reach, reach * .25, d) * min(1., uHeat[i].z * 3.));
          float wave = sin(d * 3.2 - uTime * 2.2);
          glow += smoothstep(3.4, 0., d) * (.45 + .3 * wave);
          lift += smoothstep(4.5, .4, d) * wave * .07;
        }
        float front = exp(-pow((uIn * 18.75 - d0 - 1.5) * .9, 2.)) * (1. - step(1., uIn));
        vC = mix(mix(uPale * .55, uLive, clamp(glow, 0., 1.)), uStop, red);
        vC = mix(vC, vec3(1.), front);
        vA = born * (.4 + .5 * clamp(glow + red, 0., 1.) + front);
        vP = position.xy;
        float size = .062 * (1. + .75 * clamp(glow * .6 + red, 0., 1.) + front) * born;
        vec3 p = vec3(spot.x + position.x * size, lift + front * .5, spot.y - position.y * size);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
      }`,
    fragmentShader: `
      varying vec3 vC; varying float vA;
      void main() {
        gl_FragColor = vec4(vC, vA);
        #include <colorspace_fragment>
      }`,
  });
  const disc = new CircleGeometry(1, 10);
  disc.setAttribute("spot", new InstancedBufferAttribute(new Float32Array(dots), 2));
  const field = new InstancedMesh(disc, ground, count);
  field.frustumCulled = false;
  world.add(field);

  // Cities
  const rings = at.flatMap((p) => [0, 1].map((k) => {
    const m = new Mesh(new RingGeometry(0.93, 1, 72), new MeshBasicMaterial({ color: LIVE, transparent: true, depthWrite: false }));
    m.rotation.x = -Math.PI / 2;
    m.position.copy(p).setY(0.02);
    m.userData.k = k;
    world.add(m);
    return m;
  }));
  const lamps = at.map((p) => { const l = new PointLight(STOP, 0, 7, 1.6); l.position.copy(p).setY(1.4); world.add(l); return l; });

  // Lines between two cities, lit only while someone in one signs for the other
  const links = at.flatMap((a, i) => at.slice(i + 1).map((b, k) => {
    const pts = Array.from({ length: 61 }, (_, n) => { const u = n / 60; return new Vector3().lerpVectors(a, b, u).setY(0.5 + Math.sin(u * Math.PI) * a.distanceTo(b) * 0.3); });
    const line = new Mesh(new TubeGeometry(new CatmullRomCurve3(pts), 60, 0.022, 5), new MeshBasicMaterial({ color: LIVE, transparent: true, opacity: 0, depthWrite: false }));
    line.userData = { i, k: i + 1 + k, want: 0 };
    world.add(line);
    return line;
  }));

  // Requests
  let journeys: Journey[] = [];
  let balls: InstancedMesh | null = null;
  let pos = new Float32Array(0), size = new Float32Array(0), tint = new Float32Array(0), wait = new Float32Array(0), slot = new Int16Array(0);
  const top = cities.map(() => 0);
  const m4 = new Matrix4(), v = new Vector3(), goal = new Vector3(), from = new Vector3(), to = new Vector3(), col = new Color();

  /** Where a request that can finish is at time t, and how large. Zero means it is not on the map. */
  function travel(j: Journey, i: number, t: number, out: Vector3): number {
    const legs = j.stops.length;
    const life = legs * LEG + 1.3;
    const now = (t + ((i * 0.61803) % 1) * CYCLE) % CYCLE;
    if (now > life) { out.copy(at[j.home]!); return 0; }
    const leg = Math.floor(now / LEG);
    const side = ((i * 0.377) % 1) - 0.5;
    if (leg >= legs) {
      const u = (now - legs * LEG) / 1.3;
      out.copy(at[j.stops[legs - 1] ?? j.home]!);
      out.y += 0.5 + u * u * 3.6;
      return 1 - u;
    }
    let u = (now - leg * LEG) / LEG;
    u = u * u * (3 - 2 * u);
    from.copy(at[leg ? j.stops[leg - 1]! : j.home]!);
    to.copy(at[j.stops[leg]!]!);
    const far = from.distanceTo(to);
    out.lerpVectors(from, to, u);
    if (far < 0.01) {
      const a = (u + side) * Math.PI * 2;
      out.x += Math.cos(a) * 0.85; out.z += Math.sin(a) * 0.85;
      out.y = 0.5 + Math.sin(u * Math.PI) * 0.35;
    } else {
      out.y = 0.5 + Math.sin(u * Math.PI) * far * 0.3;
      out.z += Math.sin(u * Math.PI) * side * 1.7;
    }
    return leg === 0 ? Math.min(1, (now / LEG) * 5) : 1;
  }

  function show(next: Journey[]) {
    if (!balls) {
      balls = new InstancedMesh(new SphereGeometry(R, 22, 16), new MeshStandardMaterial({ roughness: 0.32, metalness: 0.05 }), next.length);
      balls.instanceMatrix.setUsage(DynamicDrawUsage);
      balls.frustumCulled = false;
      [pos, size, tint, wait, slot] = [new Float32Array(next.length * 3), new Float32Array(next.length), new Float32Array(next.length), new Float32Array(next.length), new Int16Array(next.length).fill(-1)];
      next.forEach((j, i) => { at[j.home]!.toArray(pos, i * 3); balls!.setColorAt(i, col.set("#ffffff")); });
      world.add(balls);
    }
    top.fill(0);
    next.forEach((j, i) => {
      const was = slot[i]!;
      slot[i] = j.stuck ? top[j.home]!++ : -1;
      if (was < 0 && slot[i]! >= 0) wait[i] = still ? 0 : 0.15 + slot[i]! * 0.02 + Math.random() * 0.2;
      if (was >= 0 && slot[i]! < 0) wait[i] = still ? 0 : (was % 40) * 0.012;
    });
    for (const l of links) {
      const { i, k } = l.userData as { i: number; k: number };
      const used = next.some((j) => !j.stuck && j.stops.some((x, n) => { const p = n ? j.stops[n - 1]! : j.home; return (p === i && x === k) || (p === k && x === i); }));
      l.userData.want = used ? 0.55 : 0;
    }
    journeys = next;
    if (still) draw(1, 1);
  }

  let time = 0, opened = 0;
  const look = { x: 0, y: 0, tx: 0, ty: 0 };
  function draw(dt: number, snap = 0) {
    time += dt;
    ground.uniforms.uTime!.value = time;
    if (opened < 1) opened = still ? 1 : Math.min(1, opened + dt / 2.1);
    ground.uniforms.uIn!.value = opened;
    const ease = (k: number) => snap || 1 - Math.exp(-dt * k);
    if (balls) {
      for (let i = 0; i < journeys.length; i++) {
        const j = journeys[i]!;
        v.fromArray(pos, i * 3);
        let want: number, pull = 9;
        if (wait[i]! > 0) wait[i]! -= dt;
        const s = slot[i]!;
        if (s >= 0 && !(wait[i]! > 0)) {
          seat(s, goal).add(at[j.home]!);
          want = 1;
          // A falling ball comes in from above its place.
          if (size[i]! < 0.05) { v.copy(goal); v.y += 5; }
          pull = 6;
        } else want = s >= 0 ? size[i]! : travel(j, i, time, goal);
        if (s >= 0 && wait[i]! > 0) goal.copy(v);
        if (size[i]! < 0.03 && s < 0) v.copy(goal);
        v.lerp(goal, ease(pull));
        v.toArray(pos, i * 3);
        size[i]! += (want - size[i]!) * ease(10);
        tint[i]! += ((j.stuck || j.breaks ? 1 : 0) - tint[i]!) * ease(7);
        const k = Math.max(0.0001, size[i]! * (s >= 0 ? 1 : 0.62) * opened);
        balls.setMatrixAt(i, m4.makeScale(k, k, k).setPosition(v));
        balls.setColorAt(i, col.set("#ffffff").lerp(STOP, tint[i]!));
      }
      balls.instanceMatrix.needsUpdate = true;
      balls.instanceColor!.needsUpdate = true;
    }
    cities.forEach((_, i) => {
      heat[i]!.z += (Math.min(1, top[i]! / 60) - heat[i]!.z) * ease(3);
      lamps[i]!.intensity = heat[i]!.z * 26;
    });
    for (const l of links) { const m = l.material as MeshBasicMaterial; m.opacity += (l.userData.want * opened - m.opacity) * ease(4); l.visible = m.opacity > 0.01; }
    rings.forEach((r, n) => {
      const i = n >> 1, u = (time * 0.35 + r.userData.k * 0.5 + i * 0.2) % 1;
      r.scale.setScalar(0.5 + u * 1.5);
      const mat = r.material as MeshBasicMaterial;
      mat.opacity = (1 - u) * 0.9 * opened;
      mat.color.copy(LIVE).lerp(STOP, Math.min(1, heat[i]!.z * 6));
    });
    look.x += (look.tx - look.x) * ease(3);
    look.y += (look.ty - look.y) * ease(3);
    world.rotation.y = look.x * 0.13;
    world.rotation.x = look.y * 0.05;
    world.updateMatrixWorld();
    renderer.render(scene, camera);
    const w = canvas.clientWidth, h = canvas.clientHeight;
    const toScreen = (p: Vector3) => { p.applyMatrix4(world.matrixWorld).project(camera); return [(p.x * 0.5 + 0.5) * w, (-p.y * 0.5 + 0.5) * h] as const; };
    place(at.map((p) => { const [x, y] = toScreen(v.copy(p)); return { x, y }; }));
  }

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    const small = w < 760;
    renderer.setPixelRatio(Math.min(devicePixelRatio, small ? 2 : 1.75));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Wide screens see the whole country. Narrow ones come closer to the three cities.
    const rtl = document.documentElement.dir === "rtl";
    const width = small ? 14.6 : Math.max(19, 11.8 * camera.aspect) * (rtl ? 1.12 : 1);
    const dist = width / 2 / (Math.tan((camera.fov * Math.PI) / 360) * camera.aspect);
    const tilt = small ? 0.92 : 0.56;
    camera.position.set(0, Math.sin(tilt) * dist, Math.cos(tilt) * dist);
    camera.lookAt(small ? -0.3 : 0, 0, 0);
    (scene.fog as Fog).near = dist; (scene.fog as Fog).far = dist + 22;
    // The headline starts on one side, so the map leans to the other.
    const lean = small ? 0 : rtl ? 0.13 : -0.08;
    camera.setViewOffset(w, h, w * lean, -h * (small || rtl ? 0.2 : 0.17), w, h);
    if (still) draw(1, 1);
  }
  const sizes = new ResizeObserver(resize);
  sizes.observe(canvas);
  resize();

  const point = (e: PointerEvent) => { look.tx = e.clientX / innerWidth - 0.5; look.ty = e.clientY / innerHeight - 0.5; };
  let raf = 0, last = 0, seen = true;
  const loop = (n: number) => { const dt = Math.min(0.05, (n - (last || n)) / 1000); last = n; draw(dt); raf = seen ? requestAnimationFrame(loop) : 0; };
  // Nothing is drawn while the map is off the screen.
  const watch = new IntersectionObserver(([e]) => { seen = e!.isIntersecting; if (seen && !raf && !still) { last = 0; raf = requestAnimationFrame(loop); } });
  if (!still) { addEventListener("pointermove", point, { passive: true }); watch.observe(canvas); raf = requestAnimationFrame(loop); }
  return {
    show,
    destroy() {
      cancelAnimationFrame(raf); seen = false;
      removeEventListener("pointermove", point);
      sizes.disconnect(); watch.disconnect();
      scene.traverse((o) => { const x = o as Mesh; x.geometry?.dispose(); (x.material as MeshBasicMaterial | undefined)?.dispose?.(); });
      renderer.dispose();
    },
  };
}
