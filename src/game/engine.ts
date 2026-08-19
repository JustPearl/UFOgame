import * as THREE from "three";
import { buildWorld, type WorldRefs } from "./world";
import { spawnEntity, setCamDirFn, randomBearing, type ActiveEntity, type EntityApi } from "./entities";
import { AudioMan } from "./audio";
import {
  CRED_MAX, CRED_START, KIND_LABEL, NIGHT_CONFIG,
  type EngineCallbacks, type EntityKind, type HudState, type NightSummary, type ShotResult,
} from "./types";

type Mode = "attract" | "playing" | "paused";

const MOVE_KEYS = new Set([
  "KeyW", "KeyA", "KeyS", "KeyD",
  "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight",
]);

const PLAY_RADIUS = 112;

const BLANKS = [
  "Just moths and regret.",
  "Your thumb. Classic.",
  "A tree. Probably.",
  "Breath fog on the lens.",
  "Darkness, developing darker.",
  "The void stared back, unimpressed.",
];

export class Game {
  readonly audio = new AudioMan();
  private world: WorldRefs;
  private renderer: THREE.WebGLRenderer;
  private camera: THREE.PerspectiveCamera;
  private canvas: HTMLCanvasElement;
  private cbs: EngineCallbacks;
  private raf = 0;
  private lastT = 0;
  private elapsed = 0;
  private mode: Mode = "attract";
  private disposed = false;

  // look
  private yaw = 0.65;
  private pitch = 0.1;
  private fov = 62;
  private zoomHeld = false;
  private locked = false;
  private lockAt = 0;

  // movement
  private pos = new THREE.Vector3(0, 0, 4);
  private eyeY = 2.35;
  private keys = new Set<string>();
  private sprint = false;
  private bobPhase = 0;
  private stepPhase = 0;

  // run state
  private night = 1;
  private film = 12;
  private timeLeft = 140;
  private score = 0;
  private nightScore = 0;
  private credibility = CRED_START;
  private shots: ShotResult[] = [];
  private shotId = 1;
  private cooldown = 0;
  private entities: ActiveEntity[] = [];
  private spawnTimer = 3.5;
  private hudTimer = 0;
  private geigerTimer = 0;
  private emf = 0;
  private flashLight: THREE.PointLight;
  private flashPower = 0;
  private endingNight = false;
  private cropCooldown = 0;
  private mothActive = false;

  constructor(canvas: HTMLCanvasElement, cbs: EngineCallbacks) {
    this.canvas = canvas;
    this.cbs = cbs;
    this.world = buildWorld();

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(1);
    this.camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.1, 600);
    this.camera.position.set(0, 2.3, 4);
    this.world.scene.add(this.camera);
    this.flashLight = new THREE.PointLight(0xfff0d0, 0, 90, 1.6);
    this.camera.add(this.flashLight);

    setCamDirFn((v) => this.camera.getWorldDirection(v));

    this.onResize();
    window.addEventListener("resize", this.onResize);
    document.addEventListener("mousemove", this.onMouseMove);
    document.addEventListener("mousedown", this.onMouseDown);
    document.addEventListener("mouseup", this.onMouseUp);
    document.addEventListener("keydown", this.onKeyDown);
    document.addEventListener("keyup", this.onKeyUp);
    document.addEventListener("pointerlockchange", this.onLockChange);
    window.addEventListener("blur", this.onBlur);
    canvas.addEventListener("contextmenu", this.onCtx);

    this.lastT = performance.now();
    const loop = (t: number) => {
      if (this.disposed) return;
      this.raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (t - this.lastT) / 1000);
      this.lastT = t;
      this.update(dt, t / 1000);
      this.renderer.render(this.world.scene, this.camera);
    };
    this.raf = requestAnimationFrame(loop);
  }

  /* ---------------- input ---------------- */
  private onCtx = (e: Event) => e.preventDefault();
  private onResize = () => {
    const w = window.innerWidth, h = window.innerHeight;
    const scale = 2.7;
    const iw = Math.max(320, Math.min(780, Math.round(w / scale)));
    const ih = Math.max(180, Math.round((iw * h) / w));
    this.renderer.setSize(iw, ih, false);
    this.canvas.style.width = "100%";
    this.canvas.style.height = "100%";
    this.camera.aspect = iw / ih;
    this.camera.updateProjectionMatrix();
  };
  private onMouseMove = (e: MouseEvent) => {
    if (!this.locked || this.mode !== "playing") return;
    this.yaw -= e.movementX * 0.0023;
    this.pitch = Math.max(-0.45, Math.min(1.15, this.pitch - e.movementY * 0.0021));
  };
  private onMouseDown = (e: MouseEvent) => {
    if (e.button === 2) { this.zoomHeld = true; return; }
    if (e.button !== 0) return;
    if (this.mode === "playing") {
      if (!this.locked) this.requestLock();
      else this.shoot();
    }
  };
  private onMouseUp = (e: MouseEvent) => { if (e.button === 2) this.zoomHeld = false; };
  private onKeyDown = (e: KeyboardEvent) => {
    if (e.code === "Space") {
      if (this.mode === "playing" && this.locked) { e.preventDefault(); this.shoot(); }
      return;
    }
    if (e.code === "KeyM") { this.toggleMute(); return; }
    if (e.code === "ShiftLeft" || e.code === "ShiftRight") { this.sprint = true; return; }
    if (MOVE_KEYS.has(e.code)) {
      this.keys.add(e.code);
      if (e.code.startsWith("Arrow")) e.preventDefault();
    }
  };
  private onKeyUp = (e: KeyboardEvent) => {
    if (e.code === "ShiftLeft" || e.code === "ShiftRight") this.sprint = false;
    this.keys.delete(e.code);
  };
  private onLockChange = () => {
    this.locked = document.pointerLockElement === this.canvas;
    if (this.locked) {
      this.lockAt = performance.now();
      return;
    }
    // ignore lock refusals right after resume (browser cooldown) — the click-to-focus layer handles it
    if (this.mode === "playing" && performance.now() - this.lockAt > 1000) this.pause();
  };
  private onBlur = () => { if (this.mode === "playing") this.pause(); };

  requestLock() {
    this.audio.init();
    const tryLock = (retries: number) => {
      if (this.disposed) return;
      try {
        const p = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
        if (p && typeof p.catch === "function") {
          p.catch(() => {
            // Chrome refuses re-lock for ~1.25s after ESC — retry quietly
            if (retries > 0 && this.mode === "playing") window.setTimeout(() => tryLock(retries - 1), 380);
          });
        }
      } catch {
        if (retries > 0 && this.mode === "playing") window.setTimeout(() => tryLock(retries - 1), 380);
      }
    };
    tryLock(6);
  }

  toggleMute() {
    this.audio.setMuted(!this.audio.muted);
    this.emitHud();
  }

  /* ---------------- flow ---------------- */
  toAttract() {
    this.mode = "attract";
    this.keys.clear();
    this.sprint = false;
    this.audio.stopGeiger();
    this.clearEntities();
  }

  resetRun() {
    this.score = 0;
    this.credibility = CRED_START;
    this.night = 1;
  }

  beginNight(n: number) {
    const cfg = NIGHT_CONFIG[n - 1];
    this.night = n;
    this.film = cfg.film;
    this.timeLeft = cfg.seconds;
    this.nightScore = 0;
    this.shots = [];
    this.endingNight = false;
    this.spawnTimer = 3.2;
    this.cooldown = 0;
    this.cropCooldown = 0;
    this.clearEntities();
    this.world.resetCorn();
    for (const c of this.world.cows) {
      c.visible = true;
      c.position.copy(c.userData.home as THREE.Vector3);
        c.position.y = 0;
        c.rotation.set(0, Math.random() * Math.PI * 2, 0);
        c.userData.homeRot = c.rotation.y;
        c.userData.abducted = false;    }
    this.yaw = 0.65;
    this.pitch = 0.1;
    this.pos.set(0, 0, 4);
    this.eyeY = 2.35;
    this.keys.clear();
    this.sprint = false;
    this.mode = "playing";
    this.audio.startAmbient();
    this.emitHud();
  }

  pause() {
    if (this.mode !== "playing") return;
    this.mode = "paused";
    this.keys.clear();
    this.sprint = false;
    this.audio.stopGeiger();
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    this.cbs.onPhase("paused");
  }

  resume() {
    this.mode = "playing";
    this.cbs.onPhase("playing"); // UI must unblock even if the browser refuses the lock
    this.requestLock();
  }

  abandon() {
    this.toAttract();
    this.audio.stopAmbient();
    this.cbs.onPhase("title");
  }

  destroy() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener("resize", this.onResize);
    document.removeEventListener("mousemove", this.onMouseMove);
    document.removeEventListener("mousedown", this.onMouseDown);
    document.removeEventListener("mouseup", this.onMouseUp);
    document.removeEventListener("keydown", this.onKeyDown);
    document.removeEventListener("keyup", this.onKeyUp);
    document.removeEventListener("pointerlockchange", this.onLockChange);
    window.removeEventListener("blur", this.onBlur);
    this.canvas.removeEventListener("contextmenu", this.onCtx);
    this.audio.destroy();
    this.renderer.dispose();
  }

  private clearEntities() {
    for (const e of this.entities) this.world.scene.remove(e.group);
    this.entities = [];
    this.mothActive = false;
  }

  /* ---------------- main update ---------------- */
  private update(dt: number, t: number) {
    this.elapsed += this.mode === "playing" ? dt : 0;

    // camera look (attract = slow drift)
    if (this.mode === "attract") {
      this.yaw += dt * 0.05;
      this.pitch = 0.16 + Math.sin(t * 0.13) * 0.08;
    }
    const targetFov = this.zoomHeld && this.mode === "playing" ? 26 : 62;
    this.fov += (targetFov - this.fov) * Math.min(1, dt * 11);
    this.camera.fov = this.fov;
    this.camera.updateProjectionMatrix();
    const euler = new THREE.Euler(this.pitch, this.yaw, 0, "YXZ");
    this.camera.quaternion.setFromEuler(euler);

    // ---- position: free roam while playing, slow drift in attract ----
    if (this.mode === "playing") {
      const f = (this.keys.has("KeyW") || this.keys.has("ArrowUp") ? 1 : 0) -
        (this.keys.has("KeyS") || this.keys.has("ArrowDown") ? 1 : 0);
      const st = (this.keys.has("KeyD") || this.keys.has("ArrowRight") ? 1 : 0) -
        (this.keys.has("KeyA") || this.keys.has("ArrowLeft") ? 1 : 0);
      const moving = f !== 0 || st !== 0;
      if (moving) {
        const spd = this.sprint ? 7.8 : 4.2;
        const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
        let dx = -sy * f + cy * st;
        let dz = -cy * f - sy * st;
        const len = Math.hypot(dx, dz) || 1;
        dx = (dx / len) * spd * dt;
        dz = (dz / len) * spd * dt;
        this.pos.x += dx;
        this.pos.z += dz;
        // push out of buildings / props
        for (const c of this.world.colliders) {
          const ox = c.hw + 0.55 - Math.abs(this.pos.x - c.x);
          const oz = c.hd + 0.55 - Math.abs(this.pos.z - c.z);
          if (ox > 0 && oz > 0) {
            if (ox < oz) this.pos.x += ox * (this.pos.x >= c.x ? 1 : -1);
            else this.pos.z += oz * (this.pos.z >= c.z ? 1 : -1);
          }
        }
        const rr = Math.hypot(this.pos.x, this.pos.z);
        if (rr > PLAY_RADIUS) {
          this.pos.x *= PLAY_RADIUS / rr;
          this.pos.z *= PLAY_RADIUS / rr;
        }
        // head bob + footsteps
        this.bobPhase += dt * (this.sprint ? 11.5 : 7.6);
        this.stepPhase += dt * (this.sprint ? 3.1 : 2.1);
        if (this.stepPhase >= 1) {
          this.stepPhase -= 1;
          this.audio.footstep(this.sprint);
        }
      }
      const targetY = 2.35 + (moving ? Math.sin(this.bobPhase) * 0.055 * (this.sprint ? 1.35 : 1) : 0);
      this.eyeY += (targetY - this.eyeY) * Math.min(1, dt * 12);
    } else if (this.mode === "attract") {
      this.pos.x = Math.sin(t * 0.05) * 5;
      this.pos.z = 4 + Math.cos(t * 0.05) * 2;
      this.eyeY = 2.35 + Math.sin(t * 0.4) * 0.05;
    }
    this.camera.position.set(this.pos.x, this.eyeY, this.pos.z);
    this.world.fx.update(t, dt);

    // ambient life: porch + lamp flicker
    this.world.porchLight.intensity = 1.35 + Math.sin(t * 0.9) * 0.1 + (Math.sin(t * 23.7) > 0.985 ? -0.9 : 0);
    const lampFlicker = Math.sin(t * 31.3) > 0.992 || Math.sin(t * 7.7) > 0.9985;
    this.world.lampLight.intensity = lampFlicker ? 0.25 : 1.15;
    this.world.lampBulb.color.setHex(lampFlicker ? 0x3a4a38 : 0xc9f5b0);
    this.world.windowMat.color.setHex(0xffc47a);

    // flash decay
    if (this.flashPower > 0) {
      this.flashPower = Math.max(0, this.flashPower - dt * 260);
      this.flashLight.intensity = this.flashPower;
    }

    if (this.mode !== "playing") return;

    // night timer
    this.timeLeft -= dt;
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.cropCooldown = Math.max(0, this.cropCooldown - dt);

    // cows returning home
    for (const c of this.world.cows) {
      if (c.userData.abducted && c.userData.returnAt !== undefined && this.elapsed >= (c.userData.returnAt as number)) {
        c.userData.abducted = false;
        delete c.userData.returnAt;
        c.visible = true;
        c.position.y = 0;
        c.rotation.z = 0;
        c.userData.homeRot = c.rotation.y;
        this.notify("Bessie wandered home. She will not discuss it.", "good");
        this.audio.cowMoo();
      }
    }

    // spawning
    this.spawnTimer -= dt;
    const cfg = NIGHT_CONFIG[this.night - 1];
    if (this.spawnTimer <= 0) {
      if (this.entities.length < cfg.maxActive) this.trySpawn();
      this.spawnTimer = THREE.MathUtils.randFloat(cfg.spawnMin, cfg.spawnMax);
    }

    // entities
    const api: EntityApi = { audio: this.audio, notify: (m, tone) => this.notify(m, tone), world: this.world, night: this.night };
    const camPos = this.camera.position;
    for (const e of this.entities) e.update(dt, this.elapsed, camPos, api);
    for (const e of this.entities) {
      if (e.dead) {
        this.world.scene.remove(e.group);
        if (e.kind === "mothman") this.mothActive = false;
      }
    }
    this.entities = this.entities.filter((e) => !e.dead);

    // EMF + geiger
    let nearest = 1e9;
    for (const e of this.entities) {
      if (e.kind === "cropcircle") continue;
      nearest = Math.min(nearest, camPos.distanceTo(e.center));
    }
    const targetEmf = this.entities.length ? Math.max(0, Math.min(1, 1 - (nearest - 20) / 130)) : 0;
    this.emf += (targetEmf - this.emf) * Math.min(1, dt * 3);
    this.geigerTimer -= dt;
    if (this.geigerTimer <= 0) {
      this.audio.setGeigerRate(this.emf);
      this.geigerTimer = 0.4;
    }

    // HUD throttle
    this.hudTimer -= dt;
    if (this.hudTimer <= 0) {
      this.emitHud();
      this.hudTimer = 0.1;
    }

    // end conditions
    if (this.endingNight) {
      if (this.elapsed >= this.endAt) this.finishNight();
      return;
    }
    if (this.timeLeft <= 0) {
      this.timeLeft = 0;
      this.beginEndSequence(0.6);
      this.notify("The sky is lightening. Night's over.", "info");
    } else if (this.film <= 0 && this.cooldown <= 0.01) {
      this.beginEndSequence(1.4);
      this.notify("Out of film. The darkroom calls.", "info");
    }
  }

  private endAt = 0;
  private beginEndSequence(delay: number) {
    if (this.endingNight) return;
    this.endingNight = true;
    this.endAt = this.elapsed + delay;
    this.audio.stopGeiger();
    this.audio.nightChime();
  }

  private finishNight() {
    this.endingNight = false;
    this.mode = "attract";
    this.clearEntities();
    const captures = this.shots.filter((s) => !s.blank);
    const best = captures.length ? captures.reduce((a, b) => (b.score > a.score ? b : a)) : null;
    const summary: NightSummary = {
      night: this.night,
      nightScore: this.nightScore,
      totalScore: this.score,
      captures: captures.length,
      blanks: this.shots.filter((s) => s.blank).length,
      best,
      shots: this.shots,
      credibility: this.credibility,
    };
    this.cbs.onSummary(summary);
    this.cbs.onPhase("summary");
  }

  /* ---------------- spawning ---------------- */
  private trySpawn() {
    const n = this.night;
    const pool: [EntityKind, number][] =
      n === 1
        ? [["saucer", 0.34], ["orbs", 0.3], ["ghost", 0.2], ["cropcircle", 0.16]]
        : n === 2
          ? [["saucer", 0.3], ["orbs", 0.24], ["ghost", 0.18], ["cropcircle", 0.12], ["mothman", 0.16]]
          : [["saucer", 0.26], ["orbs", 0.2], ["ghost", 0.15], ["cropcircle", 0.11], ["mothman", 0.28]];
    let kind: EntityKind = "orbs";
    let r = Math.random();
    for (const [k, w] of pool) { r -= w; if (r <= 0) { kind = k; break; } }
    if (kind === "mothman" && this.mothActive) kind = "orbs";
    if (kind === "cropcircle" && (this.cropCooldown > 0 || this.entities.some((e) => e.kind === "cropcircle"))) kind = "saucer";

    const usedBearings = this.entities.map((e) => {
      const a = Math.atan2(e.center.x, -e.center.z) * (180 / Math.PI);
      return (a + 360) % 360;
    });
    const bearing = randomBearing(usedBearings);
    const dist = kind === "orbs" ? THREE.MathUtils.randFloat(42, 88) : THREE.MathUtils.randFloat(60, 128);
    const api: EntityApi = { audio: this.audio, notify: (m, tone) => this.notify(m, tone), world: this.world, night: this.night };
    const e = spawnEntity(kind, bearing, dist, api);
    e.born = this.elapsed;
    this.entities.push(e);
    this.world.scene.add(e.group);
    if (kind === "mothman") this.mothActive = true;
    if (kind === "cropcircle") this.cropCooldown = 45;
    this.audio.spawnSting(kind);

    const bStr = String(bearing).padStart(3, "0");
    const msgs: Record<EntityKind, string> = {
      saucer: `Contact: disc-shaped craft, bearing ${bStr}.`,
      abduction: `Something is lifting a cow out of the pasture.`,
      orbs: `Lights dancing over the fields — bearing ${bStr}.`,
      ghost: `Pale figure on Route 9. It is waving. Slowly.`,
      cropcircle: `A low hum rising from the cornfield...`,
      mothman: `Red eyes at the treeline, bearing ${bStr}. Stay calm.`,
    };
    this.notify(msgs[kind], kind === "cropcircle" ? "info" : "spook");
    this.emitHud();
  }

  /* ---------------- shooting ---------------- */
  private shoot() {
    if (this.cooldown > 0 || this.film <= 0 || this.endingNight) return;
    this.film--;
    this.cooldown = 0.95;
    this.audio.shutter();
    this.flashPower = 85;

    // crisp frame + capture
    this.camera.fov = this.fov;
    this.camera.updateProjectionMatrix();
    this.renderer.render(this.world.scene, this.camera);
    const url = this.capturePolaroid();

    const result = this.scoreShot(url);
    this.shots.push(result);
    this.cbs.onShot(result);

    if (result.blank) {
      this.credibility = Math.max(0, this.credibility - 1);
      this.audio.blankThud();
      if (this.credibility <= 0) {
        this.audio.stopGeiger();
        this.audio.gameOverSting();
        this.endingNight = false;
        this.timeLeft = Math.max(this.timeLeft, 2.5);
        window.setTimeout(() => {
          if (!this.disposed && this.mode === "playing") { this.mode = "attract"; this.clearEntities(); this.cbs.onPhase("gameover"); }
        }, 1500);
      } else {
        this.notify(`Nothing on film. The town's faith in you wanes. (trust -1)`, "spook");
      }
    } else {
      this.nightScore += result.score;
      this.score += result.score;
      this.audio.success(result.score >= 500);
      if (result.score >= 700 && this.credibility < CRED_MAX) {
        this.credibility++;
        this.notify(`A perfect exposure. Credibility restored. (trust +1)`, "good");
      }
      // photographed entities react
      for (const e of this.entities) {
        if ((e as { lastScored?: boolean }).lastScored) {
          if (e.kind === "ghost" || e.kind === "mothman") {
            e.dead = true;
            if (e.kind === "mothman") this.mothActive = false;
            this.notify(e.kind === "mothman" ? "The flash froze it mid-step. It is gone." : "Caught. It fades, almost smiling.", "good");
          }
        }
      }
      this.entities = this.entities.filter((e) => !e.dead);
      for (const e of this.entities) this.world.scene.remove(e.group);
    }
    this.emitHud();
  }

  private scoreShot(url: string): ShotResult {
    const inv = this.camera.matrixWorldInverse;
    const tanV = Math.tan((this.fov * Math.PI) / 360);
    const tanH = tanV * this.camera.aspect;
    const zoomed = this.fov < 45;
    const hits: { kind: EntityKind; score: number; dist: number }[] = [];

    const v = new THREE.Vector3();
    for (const e of this.entities) (e as { lastScored?: boolean }).lastScored = false;
    for (const e of this.entities) {
      v.copy(e.center).applyMatrix4(inv);
      const z = -v.z;
      if (z < 1) continue;
      const sr = e.sizeRadius / z;
      const nx = Math.abs(v.x / z);
      const ny = Math.abs(v.y / z);
      if (nx > tanH + sr || ny > tanV + sr) continue;
      const centering = 1 - Math.min(1, Math.max(nx / tanH, ny / tanV));
      const dist = this.camera.position.distanceTo(e.center);
      let mult = 0.72 + 0.58 * centering;
      const distMult = Math.max(0.75, Math.min(2.0, 0.75 + dist / 100));
      mult *= distMult;
      if (zoomed && dist > 55) mult *= 1.35;
      else if (zoomed && dist < 25) mult *= 0.85;
      else if (!zoomed && dist > 95) mult *= 0.7;
      (e as { lastScored?: boolean }).lastScored = true;
      hits.push({ kind: e.kind, score: Math.round(e.base * mult), dist });
    }

    if (!hits.length) {
      return {
        id: this.shotId++, url, score: 0, blank: true, credibilityDelta: -1,
        label: BLANKS[Math.floor(Math.random() * BLANKS.length)],
        breakdown: "No contact in frame.",
      };
    }
    hits.sort((a, b) => b.score - a.score);
    let total = hits.reduce((s, h) => s + h.score, 0);
    if (hits.length > 1) total = Math.round(total * 1.15);
    const best = hits[0];
    return {
      id: this.shotId++, url, score: total, blank: false, credibilityDelta: best.score >= 700 ? 1 : 0,
      label: `${KIND_LABEL[best.kind]} · ${Math.round(best.dist)}m`,
      breakdown: hits.length > 1 ? `DOUBLE EXPOSURE ×${hits.length} +15%` : "Subject locked.",
    };
  }

  private capturePolaroid(): string {
    const src = this.renderer.domElement;
    const side = Math.min(src.width, src.height);
    const sx = (src.width - side) / 2;
    const sy = (src.height - side) / 2;
    const out = document.createElement("canvas");
    out.width = out.height = 240;
    const ctx = out.getContext("2d")!;
    ctx.imageSmoothingEnabled = false;
    ctx.filter = "saturate(0.92) contrast(1.12) brightness(1.02)";
    ctx.drawImage(src, sx, sy, side, side, 0, 0, 240, 240);
    ctx.filter = "none";
    // grain
    for (let i = 0; i < 340; i++) {
      ctx.fillStyle = `rgba(255,255,255,${Math.random() * 0.05})`;
      ctx.fillRect(Math.random() * 240, Math.random() * 240, 1.5, 1.5);
    }
    // date stamp
    const cfg = NIGHT_CONFIG[this.night - 1];
    const total = cfg.seconds;
    const elapsedInNight = total - this.timeLeft;
    const mins = Math.floor((elapsedInNight / total) * 205); // 23:47 → 03:12
    const clockH = (23 + Math.floor((47 + mins) / 60)) % 24;
    const clockM = (47 + mins) % 60;
    const ampm = clockH >= 12 ? "PM" : "AM";
    const h12 = clockH % 12 === 0 ? 12 : clockH % 12;
    const stamp = `${cfg.date.slice(0, 6)} '${cfg.date.slice(9)}  ${h12}:${String(clockM).padStart(2, "0")}${ampm}`;
    ctx.font = "bold 15px 'VT323', monospace";
    ctx.textAlign = "right";
    ctx.fillStyle = "rgba(0,0,0,0.55)";
    ctx.fillText(stamp, 231, 229);
    ctx.fillStyle = "#ff8c3a";
    ctx.fillText(stamp, 230, 228);
    return out.toDataURL("image/jpeg", 0.85);
  }

  /* ---------------- hud ---------------- */
  private notify(msg: string, tone: "info" | "spook" | "good" = "info") {
    this.cbs.onMessage(msg, tone);
  }

  private emitHud() {
    const cp = this.camera.position;
    const alerts = this.entities.map((e) => {
      const a = Math.atan2(e.center.x - cp.x, -(e.center.z - cp.z)) * (180 / Math.PI);
      return { bearing: (a + 360) % 360, kind: e.kind };
    });
    // crosshair lock check
    let lock = false;
    const fwd = new THREE.Vector3();
    this.camera.getWorldDirection(fwd);
    const v = new THREE.Vector3();
    for (const e of this.entities) {
      v.copy(e.center).sub(this.camera.position).normalize();
      if (fwd.dot(v) > 0.993) { lock = true; break; }
    }
    const cfg = NIGHT_CONFIG[this.night - 1];
    const heading = ((-this.yaw * 180) / Math.PI % 360 + 360) % 360;
    const hud: HudState = {
      night: this.night,
      timeLeft: Math.max(0, this.timeLeft),
      film: this.film,
      filmMax: cfg.film,
      score: this.score,
      nightScore: this.nightScore,
      credibility: this.credibility,
      credMax: CRED_MAX,
      zoom: this.zoomHeld && this.mode === "playing",
      locked: lock,
      cooldown: this.cooldown > 0,
      emf: this.emf,
      heading,
      muted: this.audio.muted,
      alerts,
    };
    this.cbs.onHud(hud);
  }
}
