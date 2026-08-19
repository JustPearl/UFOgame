import * as THREE from "three";
import type { EntityKind } from "./types";
import type { AudioMan } from "./audio";
import type { WorldRefs } from "./world";

export interface EntityApi {
  audio: AudioMan;
  notify: (msg: string, tone?: "info" | "spook" | "good") => void;
  world: WorldRefs;
  night: number;
}

export interface ActiveEntity {
  id: number;
  kind: EntityKind;
  group: THREE.Group;
  born: number;
  life: number;
  base: number;
  sizeRadius: number;
  dead: boolean;
  /** world-space point used for camera framing checks */
  center: THREE.Vector3;
  update(dt: number, t: number, camPos: THREE.Vector3, api: EntityApi): void;
  killedByPhoto?: boolean;
}

/* shared geo/mat cache */
const G: Record<string, THREE.BufferGeometry> = {};
const M: Record<string, THREE.Material> = {};
function geo(key: string, make: () => THREE.BufferGeometry) {
  if (!G[key]) G[key] = make();
  return G[key];
}
function mat(key: string, make: () => THREE.Material) {
  if (!M[key]) M[key] = make();
  return M[key];
}

let nextId = 1;

const rand = (a: number, b: number) => a + Math.random() * (b - a);

export function spawnPos(bearing: number, dist: number, y: number): THREE.Vector3 {
  const a = (bearing * Math.PI) / 180;
  return new THREE.Vector3(Math.sin(a) * dist, y, -Math.cos(a) * dist);
}

/* ================= CLASSIC SAUCER ================= */
function makeSaucer(id: number, bearing: number, dist: number, api: EntityApi): ActiveEntity {
  const g = new THREE.Group();
  const y = rand(30, 58);
  g.position.copy(spawnPos(bearing, dist, y));
  const hullMat = mat("saucerHull", () => new THREE.MeshLambertMaterial({ color: 0x8b96a8, flatShading: true, emissive: 0x141a24 })) as THREE.MeshLambertMaterial;
  const hull = new THREE.Mesh(geo("saucerHull", () => {
    const gg = new THREE.SphereGeometry(4.6, 12, 7);
    gg.scale(1, 0.32, 1);
    return gg;
  }), hullMat);
  g.add(hull);
  const dome = new THREE.Mesh(geo("saucerDome", () => new THREE.SphereGeometry(2.1, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2)),
    mat("saucerDome", () => new THREE.MeshLambertMaterial({ color: 0xbfd8d8, emissive: 0x2a4a4a, flatShading: true, transparent: true, opacity: 0.9 })));
  dome.position.y = 0.5;
  g.add(dome);
  // rim lights — own materials so they can blink
  const rimMats: THREE.MeshBasicMaterial[] = [];
  const lightGeo = geo("saucerLight", () => new THREE.SphereGeometry(0.34, 6, 5));
  const palette = [0xffb648, 0x8dffb0, 0xb7c9ff, 0xffb648, 0x8dffb0];
  for (let i = 0; i < 8; i++) {
    const lm = new THREE.MeshBasicMaterial({ color: palette[i % palette.length] });
    rimMats.push(lm);
    const l = new THREE.Mesh(lightGeo, lm);
    const a = (i / 8) * Math.PI * 2;
    l.position.set(Math.cos(a) * 4.3, -0.35, Math.sin(a) * 4.3);
    g.add(l);
  }
  const glow = new THREE.PointLight(0x9ad8c0, 1.6, 60, 1.8);
  glow.position.y = -1;
  g.add(glow);

  // tractor beam
  const beamMat = new THREE.MeshBasicMaterial({ color: 0xc9f5d8, transparent: true, opacity: 0.22, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false });
  const beam = new THREE.Mesh(geo("beam", () => new THREE.CylinderGeometry(1.1, 3.2, 1, 10, 1, true)), beamMat);
  beam.visible = false;
  g.add(beam);

  const ent: ActiveEntity = {
    id, kind: "saucer", group: g, born: 0, life: rand(20, 27), base: 400, sizeRadius: 5.2,
    dead: false, center: g.position.clone(),
    update(dt, t, camPos) {
      const age = t - this.born;
      const p = g.position;
      // slow tangential drift + bobbing
      const dir = Math.atan2(p.x, -p.z);
      const speed = 2.6;
      p.x += Math.cos(dir) * speed * dt;
      p.z += Math.sin(dir) * speed * dt;
      p.y = y + Math.sin(age * 0.7) * 2.2;
      g.rotation.y += dt * 1.4;
      rimMats.forEach((rm, i) => {
        const on = Math.sin(t * 6 + i * 1.9) > -0.2;
        rm.color.setHex(on ? palette[i % palette.length] : 0x222c33);
      });
      glow.intensity = 1.4 + Math.sin(t * 6) * 0.5;

      // abduction attempt mid-life
      if (age > this.life * 0.35 && age < this.life * 0.72 && !cowTarget && Math.random() < dt * 0.12) {
        const free = api.world.cows.filter((c) => c.visible && !c.userData.abducted);
        if (free.length) {
          cowTarget = free[Math.floor(Math.random() * free.length)];
          api.notify("Something is lifting a cow out of the Miller pasture!", "spook");
          api.audio.beam();
        }
      }
      if (cowTarget) {
        // glide over the cow
        const cx = cowTarget.position.x, cz = cowTarget.position.z;
        p.x += (cx - p.x) * Math.min(1, dt * 0.8);
        p.z += (cz - p.z) * Math.min(1, dt * 0.8);
        p.y += (24 - p.y) * Math.min(1, dt * 0.7);
        beam.visible = true;
        beam.scale.set(1, p.y, 1);
        beam.position.y = -p.y / 2;
        if (!cowLifting && p.distanceTo(new THREE.Vector3(cx, p.y, cz)) < 4) {
          cowLifting = true;
          api.audio.cowMoo();
        }
        if (cowLifting) {
          cowTarget.position.y += dt * 4.2;
          cowTarget.rotation.y += dt * 2;
          cowTarget.rotation.z = Math.sin(t * 3) * 0.15;
          if (cowTarget.position.y > p.y - 2.4) {
            cowTarget.visible = false;
            cowTarget.userData.abducted = true;
            cowTarget.userData.returnAt = t + 26;
            cowTarget.position.y = 0;
            api.notify("...and the cow is gone. The beam is gone. Your hands are shaking.", "spook");
            cowGone = true;
          }
        }
      }
      if (cowGone) {
        p.y += dt * 22;
        p.x += Math.cos(dir) * 30 * dt;
        if (p.y > 120) this.dead = true;
      }
      if (age > this.life) this.dead = true;
      this.center.copy(p);
      void camPos;
    },
  };
  let cowTarget: THREE.Group | null = null;
  let cowLifting = false;
  let cowGone = false;
  return ent;
}

/* ================= DANCING ORBS ================= */
function makeOrbs(id: number, bearing: number, dist: number): ActiveEntity {
  const g = new THREE.Group();
  const anchor = spawnPos(bearing, dist, rand(9, 24));
  g.position.copy(anchor);
  const orbMat = new THREE.MeshBasicMaterial({ color: 0xd8ffb0 });
  const orbGeo = geo("orb", () => new THREE.SphereGeometry(0.55, 7, 6));
  const orbs: THREE.Mesh[] = [];
  for (let i = 0; i < 4; i++) {
    const o = new THREE.Mesh(orbGeo, orbMat);
    g.add(o);
    orbs.push(o);
  }
  const glow = new THREE.PointLight(0xb8e89a, 1.2, 40, 2);
  g.add(glow);
  const s1 = rand(0.8, 1.4), s2 = rand(0.9, 1.6), ph = rand(0, 6);
  return {
    id, kind: "orbs", group: g, born: 0, life: rand(11, 15), base: 250, sizeRadius: 3.2,
    dead: false, center: g.position.clone(),
    update(dt, t) {
      const age = t - this.born;
      orbs.forEach((o, i) => {
        const k = i * 1.7 + ph;
        o.position.set(Math.sin(age * s1 + k) * 4.2, Math.sin(age * s2 * 1.3 + k * 2) * 2.4, Math.cos(age * s1 * 0.8 + k) * 3.4);
      });
      g.position.x = anchor.x + Math.sin(age * 0.5 + ph) * 8;
      g.position.y = anchor.y + Math.sin(age * 0.9) * 3;
      orbMat.color.setHex(Math.sin(t * 8) > 0 ? 0xd8ffb0 : 0xfff0b0);
      glow.intensity = 1 + Math.sin(t * 8) * 0.4;
      this.center.copy(g.position);
      if (age > this.life) this.dead = true;
      void dt;
    },
  };
}

/* ================= MOTHMAN ================= */
function makeMothman(id: number, bearing: number): ActiveEntity {
  const g = new THREE.Group();
  const dist = rand(92, 120);
  g.position.copy(spawnPos(bearing, dist, 0));
  const dark = mat("moth", () => new THREE.MeshLambertMaterial({ color: 0x12121a, flatShading: true })) as THREE.MeshLambertMaterial;
  const body = new THREE.Mesh(geo("mothBody", () => {
    const gg = new THREE.CylinderGeometry(0.55, 1.15, 4.6, 6);
    gg.translate(0, 2.3, 0);
    return gg;
  }), dark);
  g.add(body);
  const head = new THREE.Mesh(geo("mothHead", () => new THREE.SphereGeometry(0.62, 7, 6)), dark);
  head.position.y = 4.9;
  g.add(head);
  const wingMat = mat("mothWing", () => new THREE.MeshLambertMaterial({ color: 0x181822, side: THREE.DoubleSide, flatShading: true })) as THREE.MeshLambertMaterial;
  const wingGeo = geo("mothWing", () => {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.quadraticCurveTo(2.2, 3.4, 4.6, 3.1);
    shape.quadraticCurveTo(3.2, 1.2, 3.9, 0.2);
    shape.quadraticCurveTo(2, 0.9, 0, 0);
    return new THREE.ShapeGeometry(shape, 4);
  });
  const wl = new THREE.Mesh(wingGeo, wingMat);
  wl.position.set(0.3, 2.4, 0);
  g.add(wl);
  const wr = new THREE.Mesh(wingGeo, wingMat);
  wr.position.set(-0.3, 2.4, 0);
  wr.scale.x = -1;
  g.add(wr);
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff2233 });
  const eyeGeo = geo("mothEye", () => new THREE.SphereGeometry(0.13, 5, 4));
  const e1 = new THREE.Mesh(eyeGeo, eyeMat);
  e1.position.set(0.22, 4.95, 0.52);
  g.add(e1);
  const e2 = new THREE.Mesh(eyeGeo, eyeMat);
  e2.position.set(-0.22, 4.95, 0.52);
  g.add(e2);

  let nextStep = 2.2;
  let steps = 0;
  let leaving = -1;
  return {
    id, kind: "mothman", group: g, born: 0, life: 40, base: 700, sizeRadius: 3.4,
    dead: false, center: g.position.clone().setY(3),
    update(dt, t, camPos, api) {
      const age = t - this.born;
      const p = g.position;
      g.lookAt(camPos.x, 0, camPos.z);
      const d = Math.hypot(camPos.x - p.x, camPos.z - p.z);
      eyeMat.color.setHex(Math.sin(t * 5) > -0.6 ? 0xff2233 : 0x551118);
      const flap = Math.sin(t * 2.2) * 0.12;
      wl.rotation.y = flap;
      wr.rotation.y = -flap;
      if (leaving > 0) {
        p.y += dt * 9;
        if (age > leaving + 1.4) this.dead = true;
      } else if (age > nextStep) {
        if (d > 27) {
          // step closer — blink movement
          const dirA = Math.atan2(camPos.x - p.x, camPos.z - p.z);
          const step = Math.min(17, d - 24);
          p.x += Math.sin(dirA) * step;
          p.z += Math.cos(dirA) * step;
          api.audio.mothStep();
          steps++;
          if (steps >= 2) api.notify("The winged figure is closer. Do not stop filming.", "spook");
        } else {
          leaving = age;
          api.notify("It saw you first. It is leaving.", "spook");
          api.audio.spawnSting("ghost");
        }
        nextStep = age + rand(2.6, 3.8);
      }
      this.center.set(p.x, 3, p.z);
      if (age > this.life) this.dead = true;
    },
  };
}

/* ================= ROADSIDE GHOST ================= */
function makeGhost(id: number, api: EntityApi): ActiveEntity {
  const g = new THREE.Group();
  const x = rand(-70, 70);
  g.position.set(x, 0, -14 + (Math.random() < 0.5 ? 1.6 : -1.6));
  const ghostMat = new THREE.MeshBasicMaterial({ color: 0xcfd8e8, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false });
  const body = new THREE.Mesh(geo("ghostBody", () => {
    const gg = new THREE.CylinderGeometry(0.3, 0.75, 2.6, 7, 3);
    gg.translate(0, 1.3, 0);
    return gg;
  }), ghostMat);
  g.add(body);
  const head = new THREE.Mesh(geo("ghostHead", () => new THREE.SphereGeometry(0.36, 7, 6)), ghostMat);
  head.position.y = 2.85;
  g.add(head);
  let stare = 0;
  return {
    id, kind: "ghost", group: g, born: 0, life: rand(16, 22), base: 500, sizeRadius: 2.6,
    dead: false, center: g.position.clone().setY(1.6),
    update(dt, t, camPos) {
      const age = t - this.born;
      const p = g.position;
      p.x += Math.sin(age * 0.4) * dt * 1.4;
      g.position.y = Math.sin(age * 1.1) * 0.12;
      ghostMat.opacity = 0.34 + Math.sin(t * 2.6) * 0.14 + Math.sin(t * 13.7) * 0.05;
      g.rotation.y = Math.atan2(camPos.x - p.x, camPos.z - p.z);
      // staring check
      const toC = new THREE.Vector3(camPos.x - p.x, 0, camPos.z - p.z).normalize();
      const fwd = new THREE.Vector3();
      camDir(fwd);
      fwd.y = 0;
      fwd.normalize();
      const dot = toC.dot(fwd);
      if (dot > 0.985) stare += dt; else stare = Math.max(0, stare - dt * 0.5);
      if (stare > 1.7) {
        this.dead = true;
        this.killedByPhoto = false;
        api.notify("The hitchhiker dissolved under your gaze.", "info");
      }
      this.center.set(p.x, 1.6, p.z);
      if (age > this.life) this.dead = true;
    },
  };
}

let camDirFn: ((v: THREE.Vector3) => void) | null = null;
export function setCamDirFn(fn: (v: THREE.Vector3) => void) { camDirFn = fn; }
function camDir(v: THREE.Vector3) { if (camDirFn) camDirFn(v); else v.set(0, 0, -1); }

/* ================= CROP CIRCLE ================= */
function makeCropCircle(id: number, api: EntityApi): ActiveEntity {
  const g = new THREE.Group();
  const cc = api.world.cornCenter;
  const cx = cc.x + rand(-5, 5);
  const cz = cc.y + rand(-5, 5);
  const radius = rand(9, 13);
  g.position.set(cx, 0, cz);
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xd8e8a0, transparent: true, opacity: 0, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false });
  const ring = new THREE.Mesh(geo("ring", () => new THREE.RingGeometry(0.92, 1, 28)), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.35;
  ring.scale.setScalar(radius);
  g.add(ring);
  return {
    id, kind: "cropcircle", group: g, born: 0, life: 32, base: 120, sizeRadius: 11,
    dead: false, center: new THREE.Vector3(cx, 1.4, cz),
    update(dt, t) {
      const age = t - this.born;
      const form = Math.min(1, age / 5);
      api.world.flattenCircle(cx, cz, radius, form);
      ringMat.opacity = form * (0.16 + Math.sin(t * 2) * 0.05) * (age > this.life - 6 ? Math.max(0, (this.life - age) / 6) : 1);
      if (age > this.life) {
        this.dead = true;
        api.world.resetCorn();
        api.notify("The corn stands up again, like nothing happened.", "info");
      }
      void dt;
    },
  };
}

/* ================= factory ================= */
export function spawnEntity(kind: EntityKind, bearing: number, dist: number, api: EntityApi): ActiveEntity {
  const id = nextId++;
  let e: ActiveEntity;
  switch (kind) {
    case "saucer":
    case "abduction":
      e = makeSaucer(id, bearing, dist, api);
      break;
    case "orbs":
      e = makeOrbs(id, bearing, dist);
      break;
    case "mothman":
      e = makeMothman(id, bearing);
      break;
    case "ghost":
      e = makeGhost(id, api);
      break;
    case "cropcircle":
      e = makeCropCircle(id, api);
      break;
  }
  return e;
}

export function randomBearing(avoid: number[], spread = 40): number {
  for (let tries = 0; tries < 24; tries++) {
    const b = Math.floor(Math.random() * 36) * 10;
    if (avoid.every((a) => Math.abs(((b - a + 540) % 360) - 180) >= spread)) return b;
  }
  return Math.floor(Math.random() * 360);
}
