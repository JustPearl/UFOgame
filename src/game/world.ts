import * as THREE from "three";

export interface CornField {
  mesh: THREE.InstancedMesh;
  stalks: { x: number; z: number; phase: number }[];
  capacity: number;
}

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

function buildSky(scene: THREE.Scene) {
  const geo = new THREE.SphereGeometry(300, 24, 14);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      top: { value: new THREE.Color(0x02030a) },
      mid: { value: new THREE.Color(0x0a1728) },
      horizon: { value: new THREE.Color(0x16333f) },
      glow: { value: new THREE.Color(0x3d3547) },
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
    const b = 0.45 + Math.random() * 0.55;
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
    new THREE.CircleGeometry(15, 24),
    new THREE.MeshBasicMaterial({ color: 0xe9edf7, fog: false })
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
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(haloCanvas), fog: false, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  halo.position.copy(moon.position).multiplyScalar(0.99);
  halo.scale.setScalar(110);
  scene.add(halo);
  return moonDir;
}

export function buildWorld(): WorldRefs {
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x0a1420, 36, 292);
  const moonDir = buildSky(scene);

  // lights
  scene.add(new THREE.AmbientLight(0x33455f, 0.85));
  const moonLight = new THREE.DirectionalLight(0x9db4e8, 1.05);
  moonLight.position.copy(moonDir).multiplyScalar(100);
  scene.add(moonLight);

  // ground
  const ground = new THREE.Mesh(new THREE.CircleGeometry(320, 40), lambert(0x0e1c14));
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);
  // mottled patches
  for (let i = 0; i < 22; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 14 + Math.random() * 130;
    const p = new THREE.Mesh(new THREE.CircleGeometry(3 + Math.random() * 7, 7), lambert(Math.random() < 0.5 ? 0x0b1710 : 0x12241a));
    p.rotation.x = -Math.PI / 2;
    p.position.set(Math.cos(a) * r, 0.015, Math.sin(a) * r);
    scene.add(p);
  }

  // gravel shoulder where the watcher stands
  const gravel = new THREE.Mesh(new THREE.CircleGeometry(7, 12), lambert(0x2c2a22));
  gravel.rotation.x = -Math.PI / 2;
  gravel.position.set(0, 0.02, 4);
  scene.add(gravel);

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
  const drive = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 20), lambert(0x241d15));
  drive.rotation.x = -Math.PI / 2;
  drive.position.set(24, 0.035, -24);
  drive.rotation.z = Math.PI / 2 * 0;
  scene.add(drive);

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
  }

  // ---------- cornfield (instanced, NW) ----------
  const cornCenter = new THREE.Vector2(-56, -52);
  const cornRadius = 15;
  const stalkGeo = new THREE.ConeGeometry(0.42, 3.6, 5);
  stalkGeo.translate(0, 1.8, 0);
  const stalkMat = lambert(0x1d3a20);
  const capacity = 700;
  const corn = new THREE.InstancedMesh(stalkGeo, stalkMat, capacity);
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

  // ---------- treeline ring ----------
  const treeCount = 90;
  const canopyGeo = new THREE.ConeGeometry(3.4, 9.5, 6);
  canopyGeo.translate(0, 7.5, 0);
  const canopy = new THREE.InstancedMesh(canopyGeo, lambert(0x0a2415), treeCount);
  const trunkGeo = new THREE.CylinderGeometry(0.42, 0.55, 4, 5);
  trunkGeo.translate(0, 2, 0);
  const trunks = new THREE.InstancedMesh(trunkGeo, lambert(0x241a10), treeCount);
  for (let i = 0; i < treeCount; i++) {
    const a = (i / treeCount) * Math.PI * 2 + Math.random() * 0.12;
    const r = 118 + Math.random() * 60;
    const s = 0.7 + Math.random() * 0.9;
    dummy.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
    dummy.rotation.set(0, Math.random() * Math.PI, 0);
    dummy.scale.set(s, s * (0.8 + Math.random() * 0.5), s);
    dummy.updateMatrix();
    canopy.setMatrixAt(i, dummy.matrix);
    trunks.setMatrixAt(i, dummy.matrix);
  }
  canopy.instanceMatrix.needsUpdate = true;
  trunks.instanceMatrix.needsUpdate = true;
  scene.add(canopy, trunks);

  // distant ridge silhouettes
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + 0.4;
    const hill = new THREE.Mesh(new THREE.ConeGeometry(70 + Math.random() * 40, 22 + Math.random() * 16, 7), lambert(0x081018));
    hill.position.set(Math.cos(a) * 245, -2, Math.sin(a) * 245);
    scene.add(hill);
  }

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
  };
}
