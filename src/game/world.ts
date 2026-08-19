import * as THREE from "three";

export interface CornField {
  mesh: THREE.InstancedMesh;
  stalks: { x: number; z: number; phase: number }[];
  capacity: number;
}

export interface Collider { x: number; z: number; hw: number; hd: number }

export interface WorldRefs {
  scene: THREE.Scene;
  corn: CornField;
  cornCenter: THREE.Vector2;
  cornRadius: number;
  cows: THREE.Group[];
  porchLight: THREE.PointLight;
  lampLight: THREE.PointLight;
  lampBulb: THREE.MeshBasicMaterial;
  windowMat: THREE.MeshBasicMaterial;
  flattenCircle: (cx: number, cz: number, radius: number, amount: number) => void;
  resetCorn: () => void;
  colliders: Collider[];
  fx: { update(t: number, dt: number): void };
}

const lambert = (color: number, opts: { emissive?: number; emissiveIntensity?: number } = {}) =>
  new THREE.MeshLambertMaterial({ color, flatShading: true, emissive: opts.emissive ?? 0x000000, emissiveIntensity: opts.emissiveIntensity ?? 1 });

function box(w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

function prismRoof(w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D) {
  const g = new THREE.CylinderGeometry(0.01, 1, h, 4, 1);
  g.rotateY(Math.PI / 4);
  g.scale(w * 0.78, 1, d * 0.78);
  const m = new THREE.Mesh(g, mat);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

/* ---------- pixel-art sprite helpers ---------- */
function makePixelTexture(rows: string[], palette: Record<string, string>, px = 8): THREE.CanvasTexture {
  const h = rows.length;
  const w = Math.max(...rows.map((r) => r.length));
  const c = document.createElement("canvas");
  c.width = w * px;
  c.height = h * px;
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingEnabled = false;
  for (let y = 0; y < h; y++) {
    const row = rows[y];
    for (let x = 0; x < row.length; x++) {
      const col = palette[row[x]];
      if (!col) continue; // "." or unknown = transparent
      ctx.fillStyle = col;
      ctx.fillRect(x * px, y * px, px, px);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// two quads crossed at 90° about Y, base at y=0 — the classic "x-crossed" billboard
function makeCrossedPlane(w: number, h: number): THREE.BufferGeometry {
  const hw = w / 2;
  const positions = new Float32Array([
    -hw, 0, 0, hw, 0, 0, hw, h, 0, -hw, h, 0,
    0, 0, -hw, 0, 0, hw, 0, h, hw, 0, h, -hw,
  ]);
  const uvs = new Float32Array([0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1]);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  g.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  g.setIndex(new THREE.BufferAttribute(new Uint16Array([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]), 1));
  g.computeVertexNormals();
  return g;
}

function spriteMat(tex: THREE.CanvasTexture): THREE.MeshLambertMaterial {
  return new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.5, side: THREE.DoubleSide });
}

// soft radial falloff used for fake contact shadows under plants & props
function makeBlobTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, "rgba(0,0,0,0.9)");
  g.addColorStop(0.5, "rgba(0,0,0,0.45)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  return t;
}

const blobTex = makeBlobTexture();
function shadowMat(): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, fog: false });
}
const shadowGeo = new THREE.CircleGeometry(1, 12);
shadowGeo.rotateX(-Math.PI / 2);

// add one flat fake shadow disc; s = radius
function addShadow(parent: THREE.Object3D, x: number, z: number, s: number, y = 0.035, opacity = 0.5) {
  const m = new THREE.Mesh(shadowGeo, shadowMat());
  m.position.set(x, y, z);
  m.scale.setScalar(s);
  (m.material as THREE.MeshBasicMaterial).opacity = opacity;
  parent.add(m);
  return m;
}

// batch many fake shadow discs in a single draw call
function addShadowField(parent: THREE.Object3D, pts: { x: number; z: number; s: number }[], y = 0.035, opacity = 0.5) {
  if (!pts.length) return;
  const mat = shadowMat();
  mat.opacity = opacity;
  const im = new THREE.InstancedMesh(shadowGeo, mat, pts.length);
  const d = new THREE.Object3D();
  pts.forEach((p, i) => {
    d.position.set(p.x, y, p.z);
    d.scale.setScalar(p.s);
    d.updateMatrix();
    im.setMatrixAt(i, d.matrix);
  });
  im.instanceMatrix.needsUpdate = true;
  parent.add(im);
  return im;
}

/* ---------- pixel art + palettes ---------- */
const GRASS_ART = [
  "...c...b..",
  "..c.b.c...",
  "..b.c.b.c.",
  ".c.b.c.b..",
  ".b.a.b.c.b",
  "..b.a.b.b.",
  "...a.b.a..",
  "...a.a.b..",
  "....a.a...",
];
const GRASS_PAL = { a: "#234d28", b: "#33663a", c: "#4a8a4f" };

const WEED_ART = [
  "...ss...",
  "..s..s..",
  "...ss...",
  "...ww...",
  "..w.w...",
  ".w..w...",
  ".w.w....",
  "..w.w...",
  "..w..w..",
  ".w...w..",
  ".w..w...",
  "..w.w...",
  "...ww...",
];
const WEED_PAL = { w: "#3f6f38", s: "#7d9a4d" };

const BUSH_ART = [
  "...CCCCC....",
  ".CCDCCCCDC..",
  "CCDCCCCCCDC.",
  "CDCCCCCCCCDC",
  "CCCCCCCCCCCC",
  ".CCCCCCCCCC.",
  "..CCCCCCCC..",
  "....BBBB....",
];
const BUSH_PAL = { B: "#274f2c", C: "#35673a", D: "#47824b" };

const CORN_ART = [
  "...t..t...",
  "..t.tt.t..",
  "....gg....",
  ".g..gg..g.",
  "..g.gg.g..",
  ".g..gg..g.",
  "g...gg...g",
  ".g..ge....",
  "..g.geh...",
  "..g.ghe.g.",
  ".g..geh.g.",
  "g...ge..g.",
  ".g..gg.g..",
  "..g.gg....",
  ".g...gg.g.",
  "g....gg.g.",
];
const CORN_PAL = { g: "#2f6b35", e: "#e3c14e", h: "#9aa04a", t: "#7d9147" };

const PINE_ART = [
  ".....p.....",
  ".....pp....",
  "....pqp....",
  "....pqp....",
  "...pqrpq...",
  "...pqrpq...",
  "..pqrqrpq..",
  "..pqrqrpq..",
  ".pqqrqqrpq.",
  ".pqqrqqrpq.",
  "pqqqrqqqrpq",
  "pqqqrqqqrpq",
  ".pqqrqqrpq.",
  "..pqqqrpq..",
  "...pqqqp...",
  "....ppp....",
  ".....tt....",
  ".....tt....",
];
const PINE_PAL = { p: "#1c4527", q: "#2a5c34", r: "#387142", t: "#4a3a26" };

const BLOB_ART = [
  "....dddd....",
  "..ddeeeedd..",
  ".deeeeeeecd.",
  ".deceeeeecd.",
  "deecceeeeed.",
  "decceeeeeecd",
  "deccceeeeed.",
  ".decceeeec..",
  ".dccceeec...",
  "..dccceec...",
  "...dccce....",
  "....dccc....",
  ".....tt.....",
  ".....tt.....",
  ".....tt.....",
];
const BLOB_PAL = { c: "#2c5a32", d: "#3c7242", e: "#4c8a52", t: "#4a3a26" };

function buildSky(scene: THREE.Scene) {
  const geo = new THREE.SphereGeometry(300, 24, 14);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      top: { value: new THREE.Color(0x050a1c) },
      mid: { value: new THREE.Color(0x122844) },
      horizon: { value: new THREE.Color(0x245064) },
      glow: { value: new THREE.Color(0x504768) },
    },
    vertexShader: `
      varying vec3 vPos;
      void main() {
        vPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      varying vec3 vPos;
      uniform vec3 top; uniform vec3 mid; uniform vec3 horizon; uniform vec3 glow;
      void main() {
        float h = normalize(vPos).y;
        vec3 col = mix(horizon, mid, smoothstep(0.0, 0.28, h));
        col = mix(col, top, smoothstep(0.22, 0.75, h));
        float below = smoothstep(0.02, -0.12, h);
        col = mix(col, glow * 0.4, below * 0.6);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const sky = new THREE.Mesh(geo, mat);
  scene.add(sky);

  // stars
  const starCount = 420;
  const pos = new Float32Array(starCount * 3);
  const col = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const az = Math.random() * Math.PI * 2;
    const el = Math.random() * Math.PI * 0.46 + 0.04;
    const r = 280;
    pos[i * 3] = Math.cos(az) * Math.cos(el) * r;
    pos[i * 3 + 1] = Math.sin(el) * r;
    pos[i * 3 + 2] = Math.sin(az) * Math.cos(el) * r;
    const b = 0.55 + Math.random() * 0.45;
    const warm = Math.random() < 0.18;
    col[i * 3] = b * (warm ? 1 : 0.82);
    col[i * 3 + 1] = b * (warm ? 0.9 : 0.88);
    col[i * 3 + 2] = b;
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  sg.setAttribute("color", new THREE.BufferAttribute(col, 3));
  const stars = new THREE.Points(sg, new THREE.PointsMaterial({ size: 1.7, vertexColors: true, sizeAttenuation: false, fog: false }));
  scene.add(stars);

  // moon + halo
  const moonDir = new THREE.Vector3(Math.sin(0.62) * Math.cos(0.66), Math.sin(0.66), -Math.cos(0.62) * Math.cos(0.66));
  const moon = new THREE.Mesh(
    new THREE.CircleGeometry(19, 24),
    new THREE.MeshBasicMaterial({ color: 0xf2f5ff, fog: false })
  );
  moon.position.copy(moonDir).multiplyScalar(272);
  moon.lookAt(0, 0, 0);
  scene.add(moon);
  // craters
  for (let i = 0; i < 5; i++) {
    const c = new THREE.Mesh(new THREE.CircleGeometry(1.4 + Math.random() * 2.4, 8), new THREE.MeshBasicMaterial({ color: 0xc9d0e2, fog: false }));
    c.position.copy(moon.position);
    const right = new THREE.Vector3().crossVectors(moonDir, new THREE.Vector3(0, 1, 0)).normalize();
    const up = new THREE.Vector3().crossVectors(right, moonDir).normalize();
    c.position.addScaledVector(right, (Math.random() - 0.5) * 18).addScaledVector(up, (Math.random() - 0.5) * 18);
    c.position.addScaledVector(moonDir, -0.5);
    c.lookAt(0, 0, 0);
    scene.add(c);
  }
  // halo sprite
  const haloCanvas = document.createElement("canvas");
  haloCanvas.width = haloCanvas.height = 128;
  const hctx = haloCanvas.getContext("2d")!;
  const grad = hctx.createRadialGradient(64, 64, 4, 64, 64, 64);
  grad.addColorStop(0, "rgba(190,205,245,0.5)");
  grad.addColorStop(0.35, "rgba(150,170,225,0.16)");
  grad.addColorStop(1, "rgba(120,140,200,0)");
  hctx.fillStyle = grad;
  hctx.fillRect(0, 0, 128, 128);
  const haloTex = new THREE.CanvasTexture(haloCanvas);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex, fog: false, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  halo.position.copy(moon.position).multiplyScalar(0.99);
  halo.scale.setScalar(185);
  scene.add(halo);
  const halo2 = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex, fog: false, transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending }));
  halo2.position.copy(moon.position).multiplyScalar(0.985);
  halo2.scale.setScalar(360);
  scene.add(halo2);
  return moonDir;
}

export function buildWorld(): WorldRefs {
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x142b40, 46, 335);
  const moonDir = buildSky(scene);

  // mutable ambient refs (assigned below, animated by fx)
  let townBlink: THREE.MeshBasicMaterial | null = null;
  let neonMat: THREE.MeshBasicMaterial | null = null;
  let neonLight: THREE.PointLight | null = null;
  let beaconMat: THREE.MeshBasicMaterial | null = null;
  let beaconLight: THREE.PointLight | null = null;
  let fan: THREE.Group | null = null;

  // lights — a moody moonlit night: dim fill, strong cool key
  scene.add(new THREE.AmbientLight(0x2c3a52, 0.6));
  scene.add(new THREE.HemisphereLight(0x6f8fc4, 0x1a2c1e, 0.5));
  const moonLight = new THREE.DirectionalLight(0xc6dbff, 1.7);
  moonLight.position.copy(moonDir).multiplyScalar(100);
  scene.add(moonLight);

  // a faint warm bounce from the horizon so shadow sides don't go dead black
  const rimLight = new THREE.DirectionalLight(0x3d4a66, 0.4);
  rimLight.position.set(-moonDir.x * 60, 12, -moonDir.z * 60);
  scene.add(rimLight);

  // visible moonshaft — a soft column of pale light falling from the moon
  const shaftMat = new THREE.MeshBasicMaterial({ color: 0xa6c4ff, transparent: true, opacity: 0.05, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const shaft = new THREE.Mesh(new THREE.ConeGeometry(78, 200, 20, 1, true), shaftMat);
  shaft.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), moonDir);
  shaft.position.copy(moonDir).multiplyScalar(112);
  scene.add(shaft);

  // ground
  const ground = new THREE.Mesh(new THREE.CircleGeometry(320, 40), lambert(0x1b3626));
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);
  // mottled patches
  for (let i = 0; i < 22; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 14 + Math.random() * 130;
    const p = new THREE.Mesh(new THREE.CircleGeometry(3 + Math.random() * 7, 7), lambert(Math.random() < 0.5 ? 0x13291b : 0x22422c));
    p.rotation.x = -Math.PI / 2;
    p.position.set(Math.cos(a) * r, 0.015, Math.sin(a) * r);
    scene.add(p);
  }

  // gravel shoulder where the watcher stands
  const gravel = new THREE.Mesh(new THREE.CircleGeometry(7, 12), lambert(0x38352b));
  gravel.rotation.x = -Math.PI / 2;
  gravel.position.set(0, 0.02, 4);
  scene.add(gravel);

  // moonlight pools — broad pale glades where the moon gets through
  const poolMat = new THREE.MeshBasicMaterial({ color: 0x93baff, transparent: true, opacity: 0.075, blending: THREE.AdditiveBlending, depthWrite: false });
  for (const [px, pz, pr] of [[-20, 18, 20], [32, -30, 16], [-56, -40, 22], [62, 22, 18], [0, 62, 24], [86, -48, 14]] as const) {
    const pool = new THREE.Mesh(new THREE.CircleGeometry(pr, 20), poolMat);
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(px, 0.031, pz);
    scene.add(pool);
  }

  // ---------- ground cover: grass, weeds, rocks, bushes ----------
  const gd = new THREE.Object3D();
  const gc = new THREE.Color();

  // grass tufts — x-crossed pixel sprites scattered across the county
  const grassGeo = makeCrossedPlane(0.85, 0.85);
  const grassCount = 1500;
  const grass = new THREE.InstancedMesh(grassGeo, spriteMat(makePixelTexture(GRASS_ART, GRASS_PAL)), grassCount);
  const grassPts: { x: number; z: number; s: number }[] = [];
  let gi = 0;
  while (gi < grassCount) {
    const a = Math.random() * Math.PI * 2;
    const r = 5 + Math.random() * 102;
    const gx = Math.cos(a) * r, gz = Math.sin(a) * r;
    if (Math.abs(gz + 14) < 5) continue; // keep the road clear
    gd.position.set(gx, 0, gz);
    gd.rotation.set(0, Math.random() * Math.PI, 0);
    const s = 0.6 + Math.random() * 1.1;
    gd.scale.set(s, s * (0.7 + Math.random() * 0.9), s);
    gd.updateMatrix();
    grass.setMatrixAt(gi, gd.matrix);
    gc.setScalar(0.75 + Math.random() * 0.5);
    grass.setColorAt(gi, gc);
    grassPts.push({ x: gx, z: gz, s: 0.5 * s });
    gi++;
  }
  grass.instanceMatrix.needsUpdate = true;
  if (grass.instanceColor) grass.instanceColor.needsUpdate = true;
  scene.add(grass);
  addShadowField(scene, grassPts, 0.03, 0.35);

  // tall weeds, sparse — x-crossed pixel sprites
  const weedGeo = makeCrossedPlane(1.1, 2.1);
  const weeds = new THREE.InstancedMesh(weedGeo, spriteMat(makePixelTexture(WEED_ART, WEED_PAL)), 90);
  const weedPts: { x: number; z: number; s: number }[] = [];
  for (let i = 0; i < 90; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 10 + Math.random() * 95;
    const wx = Math.cos(a) * r, wz = Math.sin(a) * r;
    gd.position.set(wx, 0, wz);
    gd.rotation.set(0, Math.random() * Math.PI, 0);
    const s = 0.7 + Math.random() * 0.9;
    gd.scale.set(s, s, s);
    gd.updateMatrix();
    weeds.setMatrixAt(i, gd.matrix);
    weedPts.push({ x: wx, z: wz, s: 0.55 * s });
  }
  weeds.instanceMatrix.needsUpdate = true;
  scene.add(weeds);
  addShadowField(scene, weedPts, 0.032, 0.4);

  // rocks
  const rockGeo = new THREE.DodecahedronGeometry(1, 0);
  const rocks = new THREE.InstancedMesh(rockGeo, lambert(0x4a545e), 34);
  const rockPts: { x: number; z: number; s: number }[] = [];
  for (let i = 0; i < 34; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 12 + Math.random() * 96;
    const s = 0.25 + Math.random() * 0.9;
    const rx = Math.cos(a) * r, rz = Math.sin(a) * r;
    gd.position.set(rx, s * 0.35, rz);
    gd.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
    gd.scale.set(s * (0.8 + Math.random() * 0.5), s * 0.7, s * (0.8 + Math.random() * 0.5));
    gd.updateMatrix();
    rocks.setMatrixAt(i, gd.matrix);
    rockPts.push({ x: rx, z: rz, s: s * 0.9 });
  }
  rocks.instanceMatrix.needsUpdate = true;
  scene.add(rocks);
  addShadowField(scene, rockPts, 0.033, 0.45);

  // low bushes hugging the land — x-crossed pixel sprites
  const bushGeo = makeCrossedPlane(3.2, 2.0);
  const bushes = new THREE.InstancedMesh(bushGeo, spriteMat(makePixelTexture(BUSH_ART, BUSH_PAL)), 55);
  const bushPts: { x: number; z: number; s: number }[] = [];
  for (let i = 0; i < 55; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 16 + Math.random() * 92;
    const s = 0.7 + Math.random() * 1.3;
    const bx = Math.cos(a) * r, bz = Math.sin(a) * r;
    gd.position.set(bx, 0, bz);
    gd.rotation.set(0, Math.random() * Math.PI, 0);
    gd.scale.set(s, s, s);
    gd.updateMatrix();
    bushes.setMatrixAt(i, gd.matrix);
    gc.setScalar(0.8 + Math.random() * 0.4);
    bushes.setColorAt(i, gc);
    bushPts.push({ x: bx, z: bz, s: 1.3 * s });
  }
  bushes.instanceMatrix.needsUpdate = true;
  if (bushes.instanceColor) bushes.instanceColor.needsUpdate = true;
  scene.add(bushes);
  addShadowField(scene, bushPts, 0.034, 0.5);

  // road (runs east-west at z = -14)
  const road = new THREE.Mesh(new THREE.PlaneGeometry(460, 7.5), lambert(0x221b13));
  road.rotation.x = -Math.PI / 2;
  road.position.set(0, 0.03, -14);
  scene.add(road);
  for (const off of [-2.4, 2.4]) {
    const rut = new THREE.Mesh(new THREE.PlaneGeometry(460, 0.7), lambert(0x171008));
    rut.rotation.x = -Math.PI / 2;
    rut.position.set(0, 0.045, -14 + off);
    scene.add(rut);
  }
  // driveway to the farmhouse
  const drive = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 20), lambert(0x2e271d));
  drive.rotation.x = -Math.PI / 2;
  drive.position.set(24, 0.035, -24);
  drive.rotation.z = Math.PI / 2 * 0;
  scene.add(drive);

  // puddles catching the moon
  const puddleGlints: THREE.MeshBasicMaterial[] = [];
  for (const [px, pz, pr] of [[-16, -5, 3.4], [36, 7, 2.6], [72, -34, 3.0], [-7, 32, 2.2], [52, 40, 2.7]] as const) {
    const water = new THREE.Mesh(new THREE.CircleGeometry(pr, 14), new THREE.MeshBasicMaterial({ color: 0x2c5578, transparent: true, opacity: 0.92 }));
    water.rotation.x = -Math.PI / 2;
    water.position.set(px, 0.04, pz);
    scene.add(water);
    const glintMat = new THREE.MeshBasicMaterial({ color: 0xa8d0f0, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false });
    const glint = new THREE.Mesh(new THREE.CircleGeometry(pr * 0.55, 14), glintMat);
    glint.rotation.x = -Math.PI / 2;
    glint.position.set(px, 0.05, pz);
    scene.add(glint);
    puddleGlints.push(glintMat);
  }

  // worn dirt paths — chains of soft patches along a bezier
  const dirtMat = lambert(0x332b1f);
  const dirtPath = (x0: number, z0: number, x1: number, z1: number, cx: number, cz: number, n: number) => {
    for (let i = 0; i <= n; i++) {
      const tt = i / n;
      const u = 1 - tt;
      const px = u * u * x0 + 2 * u * tt * cx + tt * tt * x1;
      const pz = u * u * z0 + 2 * u * tt * cz + tt * tt * z1;
      const patch = new THREE.Mesh(new THREE.CircleGeometry(1.1 + Math.random() * 0.9, 7), dirtMat);
      patch.rotation.x = -Math.PI / 2;
      patch.position.set(px + (Math.random() - 0.5) * 0.7, 0.028, pz + (Math.random() - 0.5) * 0.7);
      scene.add(patch);
    }
  };
  dirtPath(38, -31, 26, -18.6, 33, -24, 12); // farmhouse door to the road
  dirtPath(0, 4, -42, -30, -14, -16, 16); // the watcher's usual route to the corn
  dirtPath(7.5, -9, 58, -18, 30, -12.4, 18); // along the road shoulder to the pasture

  // ---------- farmhouse ----------
  const house = new THREE.Group();
  house.position.set(38, 0, -36);
  scene.add(house);
  box(11, 6, 9, lambert(0x57687c), 0, 3, 0, house);
  prismRoof(12.4, 3.4, 10.4, lambert(0x2b3342), 0, 7.6, 0, house);
  box(1.4, 3.2, 1.4, lambert(0x6b4a42), 3.4, 7.4, -1.5, house); // chimney
  const windowMat = new THREE.MeshBasicMaterial({ color: 0xffc47a });
  for (const [wx, wz] of [[-2.6, 4.52], [2.6, 4.52], [5.52, 0]] as const) {
    const w = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.9), windowMat);
    w.position.set(wx === 5.52 ? 5.52 : wx, 3.4, wz === 0 ? 0 : wz);
    if (wz === 0) w.rotation.y = Math.PI / 2;
    house.add(w);
  }
  box(2, 3.4, 0.4, lambert(0x3c2e26), 0, 1.7, 4.6, house); // door
  box(13, 0.4, 3.4, lambert(0x33404f), 0, 6.1, 5.6, house); // porch roof
  for (const px of [-6, 6]) box(0.35, 3, 0.35, lambert(0x44556a), px, 3, 6.6, house);
  const porchLight = new THREE.PointLight(0xff9a4d, 1.4, 34, 1.6);
  porchLight.position.set(0, 5.4, 6.4);
  house.add(porchLight);
  const porchBulb = new THREE.Mesh(new THREE.SphereGeometry(0.22, 6, 6), new THREE.MeshBasicMaterial({ color: 0xffc47a }));
  porchBulb.position.copy(porchLight.position);
  house.add(porchBulb);

  // ---------- barn ----------
  const barn = new THREE.Group();
  barn.position.set(60, 0, -56);
  barn.rotation.y = -0.3;
  scene.add(barn);
  box(13, 7, 11, lambert(0x6e2a24), 0, 3.5, 0, barn);
  prismRoof(14.4, 4, 12.4, lambert(0x47201c), 0, 8.9, 0, barn);
  box(4.4, 5.2, 0.4, lambert(0x521f1b), 0, 2.6, 5.6, barn);
  box(4.8, 0.5, 0.5, lambert(0xd8d2c4), 0, 5.3, 5.62, barn);
  box(0.5, 5.2, 0.5, lambert(0xd8d2c4), -2.2, 2.6, 5.62, barn);
  box(0.5, 5.2, 0.5, lambert(0xd8d2c4), 2.2, 2.6, 5.62, barn);

  // ---------- silo ----------
  const silo = new THREE.Group();
  silo.position.set(46, 0, -66);
  scene.add(silo);
  const siloBody = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 12, 10), lambert(0x7e8894));
  siloBody.position.y = 6;
  silo.add(siloBody);
  const siloTop = new THREE.Mesh(new THREE.ConeGeometry(2.8, 2.6, 10), lambert(0x5d6570));
  siloTop.position.y = 13.2;
  silo.add(siloTop);

  // ---------- water tower (south-west) ----------
  const tower = new THREE.Group();
  tower.position.set(-78, 0, 46);
  scene.add(tower);
  for (const [lx, lz] of [[-3.4, -3.4], [3.4, -3.4], [-3.4, 3.4], [3.4, 3.4]] as const) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.5, 16, 5), lambert(0x4a5560));
    leg.position.set(lx * 0.7, 8, lz * 0.7);
    tower.add(leg);
  }
  const tank = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 4.2, 5.4, 10), lambert(0x5a6a76));
  tank.position.y = 17.6;
  tower.add(tank);
  const tankRoof = new THREE.Mesh(new THREE.ConeGeometry(4.9, 2.2, 10), lambert(0x424e58));
  tankRoof.position.y = 21.4;
  tower.add(tankRoof);

  // ---------- telephone poles + wires along road ----------
  const poleMat = lambert(0x3a2e22);
  const poleXs: number[] = [];
  for (let x = -150; x <= 150; x += 30) poleXs.push(x);
  const tops: THREE.Vector3[] = [];
  for (const x of poleXs) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 11, 5), poleMat);
    p.position.set(x, 5.5, -19);
    scene.add(p);
    const cross = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.24, 0.24), poleMat);
    cross.position.set(x, 10.6, -19);
    scene.add(cross);
    tops.push(new THREE.Vector3(x, 10.6, -19));
  }
  const wireMat = new THREE.LineBasicMaterial({ color: 0x232c38 });
  for (let i = 0; i < tops.length - 1; i++) {
    for (const off of [-1.4, 1.4]) {
      const a = tops[i].clone(); a.x += off * 0.2; a.y += 0.1;
      const b = tops[i + 1].clone(); b.x += off * 0.2; b.y += 0.1;
      const mid = a.clone().lerp(b, 0.5); mid.y -= 1.4;
      const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
      const wg = new THREE.BufferGeometry().setFromPoints(curve.getPoints(10));
      scene.add(new THREE.Line(wg, wireMat));
    }
  }

  // lone street lamp near the watcher
  const lamp = new THREE.Group();
  lamp.position.set(7.5, 0, -9);
  scene.add(lamp);
  const lampPost = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 7, 5), lambert(0x39424c));
  lampPost.position.y = 3.5;
  lamp.add(lampPost);
  const lampArm = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.16, 0.16), lambert(0x39424c));
  lampArm.position.set(-0.9, 7, 0);
  lamp.add(lampArm);
  const lampBulb = new THREE.MeshBasicMaterial({ color: 0xc9f5b0 });
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.3, 6, 6), lampBulb);
  bulb.position.set(-1.8, 6.8, 0);
  lamp.add(bulb);
  const lampLight = new THREE.PointLight(0xb8e89a, 1.1, 26, 1.8);
  lampLight.position.set(-1.8, 6.4, 0);
  lamp.add(lampLight);

  // moths batting around the lamp bulb
  const mothMat = new THREE.MeshBasicMaterial({ color: 0xf5f0d8, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const mothGeo = new THREE.PlaneGeometry(0.09, 0.09);
  const mothGroup = new THREE.Group();
  mothGroup.position.set(5.7, 6.8, -9);
  scene.add(mothGroup);
  const moths: { m: THREE.Mesh; r: number; sp: number; ph: number; yy: number }[] = [];
  for (let i = 0; i < 9; i++) {
    const mm = new THREE.Mesh(mothGeo, mothMat);
    mothGroup.add(mm);
    moths.push({ m: mm, r: 0.5 + Math.random() * 1.5, sp: 2 + Math.random() * 4, ph: Math.random() * 7, yy: (Math.random() - 0.5) * 1.2 });
  }

  // low ground mist drifting over the hollows
  const mists: THREE.Mesh[] = [];
  for (const [mx, mz, mw, mh] of [[-50, -50, 46, 16], [45, -26, 40, 13], [-10, 42, 50, 15], [72, 12, 36, 12], [20, -60, 42, 14]] as const) {
    const mm = new THREE.MeshBasicMaterial({ color: 0xa8c4e0, transparent: true, opacity: 0.05, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(mw, mh), mm);
    m.rotation.x = -Math.PI / 2;
    m.position.set(mx, 0.9, mz);
    m.userData.baseX = mx;
    m.userData.ph = Math.random() * 10;
    scene.add(m);
    mists.push(m);
  }

  // ---------- mailbox + truck ----------
  const mailbox = new THREE.Group();
  mailbox.position.set(11, 0, -11.4);
  scene.add(mailbox);
  box(0.22, 1.5, 0.22, lambert(0x4a3a2a), 0, 0.75, 0, mailbox);
  box(0.7, 0.5, 1.1, lambert(0x6e4636), 0, 1.7, 0, mailbox);

  const truck = new THREE.Group();
  truck.position.set(17, 0, -22);
  truck.rotation.y = 0.5;
  scene.add(truck);
  box(2.2, 1.1, 4.6, lambert(0x4e5c4a), 0, 0.95, 0, truck);
  box(2.1, 1, 2, lambert(0x43503f), 0, 1.9, -0.9, truck);
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.7), new THREE.MeshBasicMaterial({ color: 0x24384a }));
  glass.position.set(0, 2.05, 0.12);
  glass.rotation.x = -0.12;
  truck.add(glass);
  const wheelMat = lambert(0x141414);
  for (const [wx2, wz2] of [[-1.15, 1.4], [1.15, 1.4], [-1.15, -1.4], [1.15, -1.4]] as const) {
    const wh = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.36, 8), wheelMat);
    wh.rotation.z = Math.PI / 2;
    wh.position.set(wx2, 0.5, wz2);
    truck.add(wh);
  }

  // ---------- fence around pasture ----------
  const fenceMat = lambert(0x3c3122);
  const fPts: [number, number][] = [];
  for (let x = 20; x <= 74; x += 4.5) fPts.push([x, -12]);
  for (let z = -12; z >= -30; z -= 4.5) fPts.push([74, z]);
  for (const [fx, fz] of fPts) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.26, 1.5, 0.26), fenceMat);
    post.position.set(fx, 0.75, fz);
    scene.add(post);
  }
  const rail1 = new THREE.Mesh(new THREE.BoxGeometry(54, 0.16, 0.12), fenceMat);
  rail1.position.set(47, 1.15, -12);
  scene.add(rail1);
  const rail2 = new THREE.Mesh(new THREE.BoxGeometry(54, 0.16, 0.12), fenceMat);
  rail2.position.set(47, 0.6, -12);
  scene.add(rail2);

  // ---------- cows ----------
  const cows: THREE.Group[] = [];
  const cowSpots: [number, number, number][] = [[34, 0, -20], [50, 0, -22], [42, 0, -26], [60, 0, -28]];
  for (const [cx2, , cz2] of cowSpots) {
    const cow = new THREE.Group();
    cow.position.set(cx2, 0, cz2);
    cow.rotation.y = Math.random() * Math.PI * 2;
    cow.userData.homeRot = cow.rotation.y;
    const bodyMat = lambert(0xd8d4c8);
    const cbody = new THREE.Mesh(new THREE.BoxGeometry(2.7, 1.5, 1.35), bodyMat);
    cbody.position.y = 1.55;
    cow.add(cbody);
    const spotMat = lambert(0x1c1a18);
    const spot = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.9, 1.38), spotMat);
    spot.position.set(-0.5, 1.7, 0);
    cow.add(spot);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.85, 0.95), bodyMat);
    head.position.set(1.6, 2.15, 0);
    cow.add(head);
    const muzzle = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.4, 0.7), lambert(0xb8a898));
    muzzle.position.set(2.05, 1.95, 0);
    cow.add(muzzle);
    for (const [lx3, lz3] of [[-0.95, -0.45], [0.95, -0.45], [-0.95, 0.45], [0.95, 0.45]] as const) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.32, 1.5, 0.32), bodyMat);
      leg.position.set(lx3, 0.75, lz3);
      cow.add(leg);
    }
    cow.userData.home = cow.position.clone();
    scene.add(cow);
    cows.push(cow);
    addShadow(scene, cx2, cz2, 1.7, 0.042, 0.5);
  }

  // ---------- cornfield (instanced, NW) ----------
  const cornCenter = new THREE.Vector2(-56, -52);
  const cornRadius = 15;
  const stalkGeo = makeCrossedPlane(2.2, 3.6);
  const capacity = 700;
  const corn = new THREE.InstancedMesh(stalkGeo, spriteMat(makePixelTexture(CORN_ART, CORN_PAL)), capacity);
  const stalks: { x: number; z: number; phase: number }[] = [];
  const dummy = new THREE.Object3D();
  let idx = 0;
  for (let x = -90; x <= -24 && idx < capacity; x += 3.3) {
    for (let z = -86; z <= -24 && idx < capacity; z += 3.3) {
      const jx = x + (Math.random() - 0.5) * 1.6;
      const jz = z + (Math.random() - 0.5) * 1.6;
      dummy.position.set(jx, 0, jz);
      dummy.rotation.set(0, Math.random() * Math.PI, (Math.random() - 0.5) * 0.14);
      const s = 0.8 + Math.random() * 0.45;
      dummy.scale.set(1, s, 1);
      dummy.updateMatrix();
      corn.setMatrixAt(idx, dummy.matrix);
      stalks.push({ x: jx, z: jz, phase: Math.random() * Math.PI * 2 });
      idx++;
    }
  }
  corn.instanceMatrix.needsUpdate = true;
  {
    const cc = new THREE.Color();
    for (let i = 0; i < idx; i++) {
      cc.setScalar(0.72 + Math.random() * 0.55); // brightness-only, keeps the ear yellow
      corn.setColorAt(i, cc);
    }
    if (corn.instanceColor) corn.instanceColor.needsUpdate = true;
  }
  scene.add(corn);

  const baseMatrices: THREE.Matrix4[] = [];
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < stalks.length; i++) {
    corn.getMatrixAt(i, m4);
    baseMatrices.push(m4.clone());
  }

  const flattenCircle = (cx: number, cz: number, radius: number, amount: number) => {
    const p = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    for (let i = 0; i < stalks.length; i++) {
      const d = Math.hypot(stalks[i].x - cx, stalks[i].z - cz);
      if (d > radius) continue;
      baseMatrices[i].decompose(p, q, s);
      const t = Math.max(0, Math.min(1, amount * (1.25 - (d / radius) * 0.25)));
      const flat = 1 - t * 0.94;
      dummy.position.copy(p);
      dummy.rotation.set(t * 1.35 * Math.sign(stalks[i].z - cz || 1), 0, t * 0.4 * Math.sign(stalks[i].x - cx || 1));
      dummy.scale.set(s.x, Math.max(0.05, s.y * flat), s.z);
      dummy.updateMatrix();
      corn.setMatrixAt(i, dummy.matrix);
    }
    corn.instanceMatrix.needsUpdate = true;
  };

  const resetCorn = () => {
    for (let i = 0; i < stalks.length; i++) corn.setMatrixAt(i, baseMatrices[i]);
    corn.instanceMatrix.needsUpdate = true;
  };

  // fake shadows grounding the corn stalks
  addShadowField(scene, stalks.map((st) => ({ x: st.x, z: st.z, s: 0.85 })), 0.036, 0.45);

  // ---------- treeline ring — x-crossed pixel trees ----------
  const pineGeo = makeCrossedPlane(7.5, 13);
  const blobGeo = makeCrossedPlane(9, 12);
  const pines = new THREE.InstancedMesh(pineGeo, spriteMat(makePixelTexture(PINE_ART, PINE_PAL)), 45);
  const blobs = new THREE.InstancedMesh(blobGeo, spriteMat(makePixelTexture(BLOB_ART, BLOB_PAL)), 45);
  const treePts: { x: number; z: number; s: number }[] = [];
  for (let i = 0; i < 90; i++) {
    const a = (i / 90) * Math.PI * 2 + Math.random() * 0.12;
    const r = 118 + Math.random() * 60;
    const s = 0.75 + Math.random() * 0.85;
    const tx = Math.cos(a) * r, tz = Math.sin(a) * r;
    dummy.position.set(tx, 0, tz);
    dummy.rotation.set(0, Math.random() * Math.PI, 0);
    dummy.scale.set(s, s * (0.85 + Math.random() * 0.45), s);
    dummy.updateMatrix();
    if (i % 2 === 0) pines.setMatrixAt(i / 2, dummy.matrix);
    else blobs.setMatrixAt((i - 1) / 2, dummy.matrix);
    gc.setScalar(0.8 + Math.random() * 0.4);
    (i % 2 === 0 ? pines : blobs).setColorAt(i % 2 === 0 ? i / 2 : (i - 1) / 2, gc);
    treePts.push({ x: tx, z: tz, s: 3.4 * s });
  }
  pines.instanceMatrix.needsUpdate = true;
  blobs.instanceMatrix.needsUpdate = true;
  if (pines.instanceColor) pines.instanceColor.needsUpdate = true;
  if (blobs.instanceColor) blobs.instanceColor.needsUpdate = true;
  scene.add(pines, blobs);
  addShadowField(scene, treePts, 0.037, 0.5);

  // distant ridge silhouettes
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + 0.4;
    const hill = new THREE.Mesh(new THREE.ConeGeometry(70 + Math.random() * 40, 22 + Math.random() * 16, 7), lambert(0x081018));
    hill.position.set(Math.cos(a) * 245, -2, Math.sin(a) * 245);
    scene.add(hill);
  }
  // nearer blue ridge layer
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + 0.9;
    const hill = new THREE.Mesh(new THREE.ConeGeometry(42 + Math.random() * 30, 13 + Math.random() * 12, 6), lambert(0x0b1a2c));
    hill.position.set(Math.cos(a) * 196, -2, Math.sin(a) * 196);
    scene.add(hill);
  }

  // ---------- distant town glow (south-east horizon) ----------
  {
    const base = new THREE.Vector3(178, 0, 150);
    const town = new THREE.Group();
    town.position.copy(base);
    town.lookAt(0, 0, 0);
    scene.add(town);
    const winColors = [0xffc47a, 0x9db4e8, 0xffc47a, 0xffa05a, 0x8de8c0];
    for (let i = 0; i < 8; i++) {
      const w = 5 + Math.random() * 7;
      const h = 6 + Math.random() * 16;
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, 6), lambert(0x0d1420));
      b.position.set((i - 3.5) * 11 + Math.random() * 4, h / 2 - 1, Math.random() * 10 - 5);
      town.add(b);
      const nWin = 2 + Math.floor(Math.random() * 4);
      for (let k = 0; k < nWin; k++) {
        const wm = new THREE.Mesh(
          new THREE.PlaneGeometry(0.9, 0.7),
          new THREE.MeshBasicMaterial({ color: winColors[Math.floor(Math.random() * winColors.length)], fog: false })
        );
        wm.position.set(b.position.x + (Math.random() - 0.5) * (w - 1.5), 1.5 + Math.random() * (h - 3), 3.06);
        town.add(wm);
      }
    }
    // blinking red tower in town
    const tb = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 1, 30, 4), lambert(0x0d1420));
    tb.position.set(12, 15, 4);
    town.add(tb);
    townBlink = new THREE.MeshBasicMaterial({ color: 0xff3344, fog: false });
    const td = new THREE.Mesh(new THREE.SphereGeometry(0.9, 6, 5), townBlink);
    td.position.set(12, 30.5, 4);
    town.add(td);
  }

  // ---------- gas station (south-west field) ----------
  const gas = new THREE.Group();
  gas.position.set(-34, 0, 20);
  gas.rotation.y = 0.45;
  scene.add(gas);
  for (const [px, pz] of [[-5.4, -3.2], [5.4, -3.2], [-5.4, 3.2], [5.4, 3.2]] as const) box(0.42, 5.2, 0.42, lambert(0x5c6672), px, 2.6, pz, gas);
  box(13, 0.55, 8.4, lambert(0x7c3038), 0, 5.4, 0, gas);
  const canopyGlow = new THREE.Mesh(new THREE.PlaneGeometry(11.8, 7.2), new THREE.MeshBasicMaterial({ color: 0x39504a }));
  canopyGlow.rotation.x = Math.PI / 2;
  canopyGlow.position.y = 5.1;
  gas.add(canopyGlow);
  for (const px of [-2.2, 2.2]) {
    box(1, 1.8, 0.8, lambert(0xa83232), px, 0.9, 0, gas);
    box(0.72, 0.5, 0.06, new THREE.MeshBasicMaterial({ color: 0x1a2a26 }), px, 1.25, 0.44, gas);
  }
  const gasLight = new THREE.PointLight(0x9ad8c0, 0.7, 24, 1.8);
  gasLight.position.set(0, 4.6, 0);
  gas.add(gasLight);
  box(5.4, 3.6, 4.4, lambert(0x49546a), -8.6, 1.8, -1, gas);
  const officeWin = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.5), new THREE.MeshBasicMaterial({ color: 0xffb46a }));
  officeWin.position.set(-8.6, 2.1, 1.22);
  gas.add(officeWin);
  box(1.2, 2.4, 0.3, lambert(0x33404f), -6.9, 1.2, 1.2, gas);
  neonMat = new THREE.MeshBasicMaterial({ color: 0xff5a76, fog: false });
  box(3.4, 0.85, 0.18, neonMat, -8.6, 4.2, 1.2, gas);
  neonLight = new THREE.PointLight(0xff5a76, 0.9, 20, 1.9);
  neonLight.position.set(-8.6, 4.4, 2.2);
  gas.add(neonLight);

  // ---------- little church (west) ----------
  const church = new THREE.Group();
  church.position.set(-88, 0, -18);
  church.rotation.y = 1.05;
  scene.add(church);
  box(7, 5, 11, lambert(0x878d96), 0, 2.5, 0, church);
  prismRoof(8.2, 3.2, 12.4, lambert(0x3a4149), 0, 6.5, 0, church);
  box(2.5, 8.4, 2.5, lambert(0x878d96), 0, 4.2, 6.6, church);
  const steeple = new THREE.Mesh(new THREE.ConeGeometry(2, 3.8, 4), lambert(0x3a4149));
  steeple.rotation.y = Math.PI / 4;
  steeple.position.set(0, 10.2, 6.6);
  church.add(steeple);
  box(0.18, 1.7, 0.18, lambert(0xc9cdd4), 0, 12.8, 6.6, church);
  box(0.9, 0.18, 0.18, lambert(0xc9cdd4), 0, 13.1, 6.6, church);
  const churchWin = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 2.4), new THREE.MeshBasicMaterial({ color: 0xffc47a }));
  churchWin.position.set(0, 2.4, 7.87);
  church.add(churchWin);
  const rose = new THREE.Mesh(new THREE.CircleGeometry(0.7, 10), new THREE.MeshBasicMaterial({ color: 0x9db4e8 }));
  rose.position.set(0, 5.9, 7.87);
  church.add(rose);

  // ---------- radio mast (east) ----------
  const mast = new THREE.Group();
  mast.position.set(84, 0, 34);
  scene.add(mast);
  const mastBody = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 1.25, 34, 4), lambert(0x424c58));
  mastBody.position.y = 17;
  mast.add(mastBody);
  for (const my of [8, 16, 24]) {
    const ring = new THREE.Mesh(new THREE.BoxGeometry(3.4 - my * 0.06, 0.22, 3.4 - my * 0.06), lambert(0x424c58));
    ring.position.y = my;
    ring.rotation.y = Math.PI / 4;
    mast.add(ring);
  }
  beaconMat = new THREE.MeshBasicMaterial({ color: 0xff2233, fog: false });
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.55, 6, 5), beaconMat);
  beacon.position.y = 34.6;
  mast.add(beacon);
  beaconLight = new THREE.PointLight(0xff3344, 0, 26, 2);
  beaconLight.position.y = 34.6;
  mast.add(beaconLight);
  const guyMat = new THREE.LineBasicMaterial({ color: 0x2a333f });
  for (let gi = 0; gi < 3; gi++) {
    const ga = (gi / 3) * Math.PI * 2 + 0.5;
    const gg = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 33, 0),
      new THREE.Vector3(Math.cos(ga) * 13, 0.2, Math.sin(ga) * 13),
    ]);
    mast.add(new THREE.Line(gg, guyMat));
  }

  // ---------- machine shed ----------
  const shed = new THREE.Group();
  shed.position.set(28, 0, -4);
  scene.add(shed);
  box(7, 4, 5.5, lambert(0x4f5a46), 0, 2, 0, shed);
  prismRoof(7.9, 1.9, 6.3, lambert(0x333b2f), 0, 4.9, 0, shed);
  box(4.6, 3, 0.2, new THREE.MeshBasicMaterial({ color: 0x0a0d0a }), 0, 1.5, 2.78, shed);

  // ---------- tractor ----------
  const tractor = new THREE.Group();
  tractor.position.set(66, 0, -44);
  tractor.rotation.y = 2.2;
  scene.add(tractor);
  box(2, 1.5, 3.6, lambert(0x54703c), 0, 1.25, 0, tractor);
  box(1.7, 1.2, 1.5, lambert(0x47602f), 0, 2.5, -0.6, tractor);
  const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 1.6, 5), lambert(0x3a3f44));
  stack.position.set(0.6, 2.8, 1.1);
  tractor.add(stack);
  for (const side of [-1, 1]) {
    const rear = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.05, 0.5, 9), lambert(0x181818));
    rear.rotation.z = Math.PI / 2;
    rear.position.set(side * 1.35, 1.05, -0.9);
    tractor.add(rear);
    const front = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.4, 8), lambert(0x181818));
    front.rotation.z = Math.PI / 2;
    front.position.set(side * 1.15, 0.55, 1.25);
    tractor.add(front);
  }

  // ---------- hay rolls + scarecrow + sign + windmill ----------
  const hayMat = lambert(0x8a7a42);
  const rollGeo = new THREE.CylinderGeometry(1.15, 1.15, 1.7, 9);
  for (const [hx, hz, hr] of [[72, -14.5, 0.4], [74.4, -16.8, 1.1], [71.4, -17.8, 2.4]] as const) {
    const roll = new THREE.Mesh(rollGeo, hayMat);
    roll.rotation.z = Math.PI / 2;
    roll.rotation.y = hr;
    roll.position.set(hx, 1.15, hz);
    scene.add(roll);
  }

  const scare = new THREE.Group();
  scare.position.set(-38, 0, -30);
  scare.rotation.z = 0.06;
  scene.add(scare);
  const scarePost = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 3.4, 5), lambert(0x3c2e20));
  scarePost.position.y = 1.7;
  scare.add(scarePost);
  box(2.2, 0.16, 0.16, lambert(0x3c2e20), 0, 2.6, 0, scare);
  const coat = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.55, 1.5, 6), lambert(0x6a4a3a));
  coat.position.y = 2.2;
  scare.add(coat);
  const sHead = new THREE.Mesh(new THREE.SphereGeometry(0.34, 7, 6), lambert(0xc9a86a));
  sHead.position.y = 3.2;
  scare.add(sHead);
  const hat = new THREE.Mesh(new THREE.ConeGeometry(0.5, 0.5, 7), lambert(0x3a3226));
  hat.position.y = 3.6;
  scare.add(hat);

  const sign = new THREE.Group();
  sign.position.set(16, 0, -10.2);
  scene.add(sign);
  box(0.16, 2.4, 0.16, lambert(0x55605c), 0, 1.2, 0, sign);
  const diamond = new THREE.Mesh(new THREE.BoxGeometry(1.05, 1.05, 0.08), lambert(0xc9a832));
  diamond.rotation.z = Math.PI / 4;
  diamond.position.y = 2.5;
  sign.add(diamond);

  const mill = new THREE.Group();
  mill.position.set(-18, 0, 28);
  scene.add(mill);
  for (const [lx, lz] of [[-1.1, -1.1], [1.1, -1.1], [-1.1, 1.1], [1.1, 1.1]] as const) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.16, 8.4, 4), lambert(0x4a5560));
    leg.position.set(lx * 0.72, 4.2, lz * 0.72);
    leg.rotation.z = lx * 0.14;
    leg.rotation.x = -lz * 0.14;
    mill.add(leg);
  }
  fan = new THREE.Group();
  fan.position.y = 8.8;
  mill.add(fan);
  const bladeGeo = new THREE.BoxGeometry(0.16, 3.4, 0.5);
  for (let bi = 0; bi < 8; bi++) {
    const blade = new THREE.Mesh(bladeGeo, lambert(0x8a949e));
    blade.position.y = 1.7;
    const holder = new THREE.Group();
    holder.rotation.z = (bi / 8) * Math.PI * 2;
    holder.add(blade);
    fan.add(holder);
  }
  const fanHub = new THREE.Mesh(new THREE.SphereGeometry(0.3, 6, 5), lambert(0x5a646e));
  fan.add(fanHub);
  box(0.14, 0.14, 2.2, lambert(0x8a949e), 0, 8.8, -1.3, mill);
  mill.lookAt(new THREE.Vector3(0, 0, 0));

  // ---------- drifting clouds ----------
  const clouds: THREE.Mesh[] = [];
  for (let ci = 0; ci < 6; ci++) {
    const cm = new THREE.Mesh(
      new THREE.SphereGeometry(1, 9, 6),
      new THREE.MeshBasicMaterial({ color: 0x0d1522, transparent: true, opacity: 0.42, depthWrite: false })
    );
    const ca = Math.random() * Math.PI * 2;
    const cr = 110 + Math.random() * 110;
    cm.position.set(Math.cos(ca) * cr, 88 + Math.random() * 40, Math.sin(ca) * cr);
    cm.scale.set(24 + Math.random() * 18, 4 + Math.random() * 2.5, 13 + Math.random() * 8);
    scene.add(cm);
    clouds.push(cm);
  }

  // ---------- fireflies near corn & pasture ----------
  const ffCount = 42;
  const ffPos = new Float32Array(ffCount * 3);
  for (let fi = 0; fi < ffCount; fi++) {
    const nearCorn = fi < 15;
    const cx = nearCorn ? cornCenter.x : 48;
    const cz = nearCorn ? cornCenter.y : -22;
    ffPos[fi * 3] = cx + (Math.random() - 0.5) * (nearCorn ? 30 : 30);
    ffPos[fi * 3 + 1] = 0.6 + Math.random() * 2.4;
    ffPos[fi * 3 + 2] = cz + (Math.random() - 0.5) * (nearCorn ? 30 : 16);
  }
  const ffGeo = new THREE.BufferGeometry();
  ffGeo.setAttribute("position", new THREE.BufferAttribute(ffPos, 3));
  const ffMat = new THREE.PointsMaterial({
    color: 0xd8ff9a, size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0.7,
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
  });
  const fireflies = new THREE.Points(ffGeo, ffMat);
  scene.add(fireflies);

  // ---------- shooting star ----------
  const streak = new THREE.Mesh(
    new THREE.BoxGeometry(0.5, 0.5, 16),
    new THREE.MeshBasicMaterial({ color: 0xcfe4ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })
  );
  streak.visible = false;
  scene.add(streak);

  // ---------- fake contact shadows under structures & props ----------
  const structShadows: [number, number, number, number?][] = [
    [38, -36, 7],      // farmhouse
    [60, -56, 8],      // barn
    [46, -66, 3.4],    // silo
    [17, -22, 3],      // truck
    [-78, 46, 4],      // water tower
    [-34, 20, 7],      // gas station
    [-88, -18, 5.5],   // church
    [84, 34, 2],       // radio mast
    [28, -4, 4.6],     // machine shed
    [66, -44, 2.6],    // tractor
    [72.6, -16.2, 3],  // hay rolls
    [-18, 28, 2.4],    // windmill
  ];
  for (const [sx2, sz2, ss, so] of structShadows) addShadow(scene, sx2, sz2, ss, 0.045, so ?? 0.55);

  // ---------- colliders (axis-aligned approximations) ----------
  const colliders: Collider[] = [
    { x: 38, z: -36, hw: 6.4, hd: 7.2 },   // farmhouse + porch
    { x: 60, z: -56, hw: 7.6, hd: 6.8 },   // barn
    { x: 46, z: -66, hw: 3.1, hd: 3.1 },   // silo
    { x: 17, z: -22, hw: 2.9, hd: 2.9 },   // truck
    { x: 7.5, z: -9, hw: 0.6, hd: 0.6 },   // street lamp
    { x: 11, z: -11.4, hw: 0.7, hd: 0.7 }, // mailbox
    { x: -78, z: 46, hw: 4.2, hd: 4.2 },   // water tower
    { x: -34, z: 20, hw: 8.4, hd: 5.4 },   // gas station
    { x: -88, z: -18, hw: 4.6, hd: 6.6 },  // church
    { x: 84, z: 34, hw: 1.7, hd: 1.7 },    // radio mast
    { x: 28, z: -4, hw: 4, hd: 3.2 },      // machine shed
    { x: 66, z: -44, hw: 2.4, hd: 2.4 },   // tractor
    { x: 72.6, z: -16.2, hw: 2.8, hd: 2.8 }, // hay rolls
    { x: -18, z: 28, hw: 1.9, hd: 1.9 },   // windmill
  ];

  // ---------- dynamic lights ----------
  // two wandering firefly lanterns that cast real light on nearby grass & corn
  const ffLight1 = new THREE.PointLight(0xc8f08a, 0, 26, 2);
  const ffLight2 = new THREE.PointLight(0xbfe87f, 0, 22, 2);
  scene.add(ffLight1, ffLight2);
  // occasional distant heat-lightning that briefly washes the whole county
  const boltLight = new THREE.DirectionalLight(0xdfe9ff, 0);
  boltLight.position.set(0.35, 0.9, -0.2).multiplyScalar(120);
  scene.add(boltLight);

  // ---------- ambient fx ----------
  let shootTimer = 9;
  let shootLife = 0;
  let boltTimer = 14 + Math.random() * 10;
  let boltLife = 0;
  let boltFlicker = 0;
  const shootVel = new THREE.Vector3();
  const fx = {
    update(t: number, dt: number) {
      // clouds drift
      for (const c of clouds) {
        c.position.x += dt * 1.1;
        if (c.position.x > 260) c.position.x = -260;
      }
      // fireflies pulse & sway
      ffMat.opacity = 0.28 + 0.5 * (0.5 + 0.5 * Math.sin(t * 2.1)) * (0.55 + 0.45 * Math.sin(t * 7.9));
      fireflies.position.y = Math.sin(t * 1.3) * 0.3;
      fireflies.rotation.y = Math.sin(t * 0.21) * 0.05;
      // windmill
      if (fan) fan.rotation.z -= dt * (0.7 + 0.4 * Math.sin(t * 0.3));
      // neon sign sputter
      if (neonMat) {
        const sputter = Math.sin(t * 37.7) > 0.965 || Math.sin(t * 3.1) > 0.995;
        neonMat.color.setHex(sputter ? 0x4a1a26 : 0xff5a76);
        if (neonLight) neonLight.intensity = sputter ? 0.1 : 0.85;
      }
      // radio mast beacon
      if (beaconMat) {
        const on = Math.sin(t * 2.4) > 0.2;
        beaconMat.color.setHex(on ? 0xff2233 : 0x331116);
        if (beaconLight) beaconLight.intensity = on ? 1.2 : 0;
      }
      // town blinker
      if (townBlink) townBlink.color.setHex(Math.sin(t * 1.7 + 2) > 0.55 ? 0xff3344 : 0x2a1116);
      // moonshaft breathes
      shaftMat.opacity = 0.045 + Math.sin(t * 0.4) * 0.012;
      // moonlight gently swells & dims, so the whole county breathes
      moonLight.intensity = 1.7 + Math.sin(t * 0.22) * 0.18;

      // firefly lanterns drift and pulse, throwing soft light on the grass
      const fa = t * 0.35;
      ffLight1.position.set(cornCenter.x + Math.cos(fa) * 10, 2.2 + Math.sin(t * 1.1) * 0.8, cornCenter.y + Math.sin(fa) * 10);
      ffLight2.position.set(48 + Math.cos(fa * 1.3 + 2) * 8, 1.8 + Math.sin(t * 0.9 + 1) * 0.7, -22 + Math.sin(fa * 1.3 + 2) * 8);
      const fpulse = 0.5 + 0.5 * Math.sin(t * 2.1);
      ffLight1.intensity = 0.9 * fpulse + 0.15;
      ffLight2.intensity = 0.8 * (1 - fpulse) + 0.12;

      // distant heat-lightning: slow build, sharp double-flicker, fade
      if (boltLife > 0) {
        boltLife -= dt;
        boltFlicker += dt * 40;
        const env = Math.max(0, boltLife / 0.9);
        const flick = Math.sin(boltFlicker) > 0.1 ? 1 : 0.25;
        boltLight.intensity = 2.6 * env * flick;
      } else {
        boltLight.intensity = Math.max(0, boltLight.intensity - dt * 8);
        boltTimer -= dt;
        if (boltTimer <= 0) {
          boltLife = 0.9;
          boltFlicker = 0;
          boltTimer = 18 + Math.random() * 22;
        }
      }
      // ground mist drifts
      for (const m of mists) {
        m.position.x = (m.userData.baseX as number) + Math.sin(t * 0.1 + (m.userData.ph as number)) * 6;
        (m.material as THREE.MeshBasicMaterial).opacity = 0.05 + Math.sin(t * 0.23 + (m.userData.ph as number)) * 0.022;
      }
      // moths around the lamp
      for (const mo of moths) {
        const a = t * mo.sp + mo.ph;
        mo.m.position.set(Math.cos(a) * mo.r, mo.yy + Math.sin(t * 2.3 + mo.ph) * 0.35, Math.sin(a) * mo.r);
        mo.m.rotation.z = a * 2;
      }
      // puddles catch shifting light
      puddleGlints.forEach((pm, i) => {
        pm.opacity = 0.16 + Math.sin(t * 1.7 + i * 2.1) * 0.08;
      });
      // cows idle — a slow sway and breathing
      cows.forEach((c, i) => {
        if (!c.visible || c.userData.abducted) return;
        c.rotation.y = (c.userData.homeRot as number) + Math.sin(t * 0.4 + i * 2.3) * 0.07;
        c.scale.y = 1 + Math.sin(t * 1.4 + i * 1.7) * 0.008;
      });
      // shooting stars
      const smat = streak.material as THREE.MeshBasicMaterial;
      if (shootLife > 0) {
        shootLife -= dt;
        streak.position.addScaledVector(shootVel, dt);
        smat.opacity = Math.max(0, Math.min(0.9, shootLife * 2));
        if (shootLife <= 0) streak.visible = false;
      } else {
        shootTimer -= dt;
        if (shootTimer <= 0) {
          shootTimer = 13 + Math.random() * 16;
          shootLife = 1.1;
          const a = Math.random() * Math.PI * 2;
          streak.position.set(Math.cos(a) * 210, 95 + Math.random() * 60, Math.sin(a) * 210);
          const dirA = a + Math.PI / 2 + (Math.random() - 0.5);
          shootVel.set(Math.cos(dirA) * 90, -(25 + Math.random() * 25), Math.sin(dirA) * 90);
          streak.lookAt(streak.position.clone().add(shootVel));
          streak.visible = true;
          smat.opacity = 0.9;
        }
      }
    },
  };

  return {
    scene,
    corn: { mesh: corn, stalks, capacity },
    cornCenter,
    cornRadius,
    cows,
    porchLight,
    lampLight,
    lampBulb,
    windowMat,
    flattenCircle,
    resetCorn,
    colliders,
    fx,
  };
}
