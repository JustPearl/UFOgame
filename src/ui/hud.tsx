import type { HudState, ShotResult } from "../game/types";
import { KIND_SHORT } from "../game/types";

export interface TickerMsg {
  id: number;
  text: string;
  tone: "info" | "spook" | "good";
}

function fmtClock(timeLeft: number, total: number) {
  const elapsedFrac = 1 - timeLeft / total;
  const mins = Math.floor(elapsedFrac * 205);
  const h = (23 + Math.floor((47 + mins) / 60)) % 24;
  const m = (47 + mins) % 60;
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`;
}

const NIGHT_SECONDS = [140, 150, 160];

function Compass({ heading, alerts }: { heading: number; alerts: HudState["alerts"] }) {
  const W = 460;
  const PXD = 3.1;
  const wrap = (d: number) => ((d + 540) % 360) - 180;
  const ticks: { deg: number; label: string | null; major: boolean }[] = [];
  for (let d = 0; d < 360; d += 15) {
    const labels: Record<number, string> = { 0: "N", 45: "NE", 90: "E", 135: "SE", 180: "S", 225: "SW", 270: "W", 315: "NW" };
    ticks.push({ deg: d, label: labels[d] ?? null, major: d % 45 === 0 });
  }
  return (
    <div className="pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 select-none">
      <div className="relative h-10 overflow-hidden opacity-90" style={{ width: W, maskImage: "linear-gradient(to right, transparent, black 18%, black 82%, transparent)" }}>
        {ticks.map((tk) => {
          const off = wrap(tk.deg - heading) * PXD;
          if (Math.abs(off) > W / 2 + 20) return null;
          return (
            <div key={tk.deg} className="absolute top-0 flex flex-col items-center" style={{ left: W / 2 + off, transform: "translateX(-50%)" }}>
              <div className={tk.major ? "h-2.5 w-px bg-phos-400/90" : "h-1.5 w-px bg-phos-400/45"} />
              {tk.label && <div className="font-lcd text-sm leading-3 text-phos-300">{tk.label}</div>}
            </div>
          );
        })}
        {alerts.map((a, i) => {
          const off = wrap(a.bearing - heading) * PXD;
          if (Math.abs(off) > W / 2 + 10) return null;
          return (
            <div key={i} className="hud-pulse absolute bottom-0 flex flex-col items-center" style={{ left: W / 2 + off, transform: "translateX(-50%)" }}>
              <div className="font-lcd text-[11px] leading-3 text-alarm">{KIND_SHORT[a.kind]}</div>
              <div className="h-2 w-2 rotate-45 bg-alarm shadow-[0_0_8px_rgba(255,77,94,0.9)]" />
            </div>
          );
        })}
        <div className="absolute left-1/2 top-0 h-9 w-px -translate-x-1/2 bg-amber-hud" />
      </div>
    </div>
  );
}

function EmfMeter({ emf }: { emf: number }) {
  const segs = 12;
  const lit = Math.round(emf * segs);
  return (
    <div className={`pointer-events-none absolute bottom-28 left-5 flex flex-col items-center gap-1 ${emf > 0.65 ? "emf-high" : ""}`}>
      <div className="font-lcd text-sm tracking-widest text-phos-300/80">SPOOK</div>
      <div className="flex h-36 flex-col-reverse gap-[3px] border border-phos-400/30 bg-night-950/70 p-1">
        {Array.from({ length: segs }).map((_, i) => (
          <div
            key={i}
            className="w-3"
            style={{
              height: 8,
              background: i < lit ? (i > 8 ? "#ff4d5e" : i > 5 ? "#ffb648" : "#4fe37e") : "rgba(141,255,176,0.08)",
              boxShadow: i < lit && i > 8 ? "0 0 8px rgba(255,77,94,0.8)" : undefined,
            }}
          />
        ))}
      </div>
      <div className="font-lcd text-sm text-phos-300/80">EMF</div>
    </div>
  );
}

function PolaroidCard({ shot, index, total }: { shot: ShotResult; index: number; total: number }) {
  const tilt = ((shot.id * 37) % 7) - 3;
  const isNewest = index === total - 1;
  return (
    <div
      className="polaroid w-[104px]"
      style={{ "--tilt": `${tilt}deg`, transform: `rotate(${tilt * 0.4}deg)`, zIndex: index } as React.CSSProperties}
    >
      <div className={isNewest ? "polaroid-eject" : ""} style={{ "--tilt": `${tilt}deg` } as React.CSSProperties}>
        <img
          src={shot.url}
          alt={shot.label}
          className={`h-[88px] w-[92px] object-cover ${shot.blank ? "polaroid-img-blank" : "polaroid-img"}`}
        />
        <div className="mt-0.5 px-0.5">
          <div className="font-lcd text-[13px] leading-3 text-[#3a352c]">
            {shot.blank ? shot.label.slice(0, 18) : `${shot.score} pts`}
          </div>
        </div>
      </div>
    </div>
  );
}

export function Hud({ hud, shots, msg, flashKey, recoilKey }: {
  hud: HudState;
  shots: ShotResult[];
  msg: TickerMsg | null;
  flashKey: number;
  recoilKey: number;
}) {
  const tray = shots.slice(-3);
  const emf = hud.emf;
  return (
    <div className="pointer-events-none absolute inset-0">
    <div key={recoilKey} className={`pointer-events-none absolute inset-0 ${recoilKey ? "recoil" : ""}`}>
      {/* frame brackets */}
      <div className="absolute inset-4 border border-phos-400/12" />
      {[
        "left-4 top-4 border-l-2 border-t-2",
        "right-4 top-4 border-r-2 border-t-2",
        "left-4 bottom-4 border-l-2 border-b-2",
        "right-4 bottom-4 border-r-2 border-b-2",
      ].map((c) => (
        <div key={c} className={`absolute h-8 w-8 border-phos-400/60 ${c}`} />
      ))}

      <Compass heading={hud.heading} alerts={hud.alerts} />

      {/* top-left: battery / AF */}
      <div className="absolute left-6 top-5 font-lcd text-lg leading-5 text-phos-300/90">
        <div className="flex items-center gap-2">
          <span className="hard-blink text-alarm">●</span> WATCH
          <span className="text-phos-300/50">|</span>
          <span className="text-amber-hud">AF</span>
        </div>
        <div className="flex items-center gap-1 text-phos-300/60">
          <span className="inline-flex h-3 w-6 items-center border border-phos-300/60 p-[1px]">
            <span className="h-full w-3/4 bg-phos-400/80" />
          </span>
          <span className="text-sm">NIGHT {hud.night}/3</span>
        </div>
      </div>

      {/* top-right: film + score */}
      <div className="absolute right-6 top-5 text-right font-lcd text-lg leading-5">
        <div className={hud.film <= 3 ? "text-alarm" : "text-amber-hud"}>
          FILM {String(hud.film).padStart(2, "0")}<span className="text-amber-hud/50">/{hud.filmMax}</span>
        </div>
        <div className="text-phos-300/90">{String(hud.score).padStart(6, "0")} pts</div>
        <div className="text-sm text-phos-300/50">tonight +{hud.nightScore}</div>
      </div>

      {/* clock */}
      <div className="absolute left-1/2 top-14 -translate-x-1/2 font-lcd text-2xl text-moon/90 drop-shadow-[0_0_8px_rgba(183,201,255,0.4)]">
        {fmtClock(hud.timeLeft, NIGHT_SECONDS[hud.night - 1])}
        <span className="ml-3 text-lg text-phos-300/70">
          T-{Math.floor(Math.ceil(hud.timeLeft) / 60)}:{String(Math.ceil(hud.timeLeft) % 60).padStart(2, "0")}
        </span>
      </div>

      {/* credibility */}
      <div className="absolute right-6 top-24 text-right">
        <div className="font-lcd text-sm tracking-widest text-phos-300/70">CREDIBILITY</div>
        <div className="mt-1 flex justify-end gap-1">
          {Array.from({ length: hud.credMax }).map((_, i) => (
            <div
              key={i}
              className="h-4 w-3 border"
              style={{
                borderColor: i < hud.credibility ? "#ffb648" : "rgba(255,182,72,0.25)",
                background: i < hud.credibility ? (hud.credibility <= 1 ? "#ff4d5e" : "#ffb648") : "transparent",
                boxShadow: i < hud.credibility ? "0 0 8px rgba(255,182,72,0.6)" : undefined,
              }}
            />
          ))}
        </div>
      </div>

      {/* crosshair */}
      <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
        <div className={`relative h-16 w-16 transition-colors duration-150 ${hud.locked ? "text-phos-400" : "text-paper/50"}`}>
          <svg viewBox="0 0 64 64" className="h-full w-full" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M20 8 H8 V20" /><path d="M44 8 H56 V20" />
            <path d="M20 56 H8 V44" /><path d="M44 56 H56 V44" />
            <circle cx="32" cy="32" r="1.6" fill="currentColor" stroke="none" />
          </svg>
          {hud.locked && (
            <span className="absolute -right-14 top-1/2 -translate-y-1/2 font-lcd text-sm text-phos-400 drop-shadow-[0_0_6px_rgba(79,227,126,0.8)]">
              CONTACT
            </span>
          )}
          {hud.zoom && (
            <span className="absolute -left-12 top-1/2 -translate-y-1/2 font-lcd text-sm text-amber-hud">2.4×</span>
          )}
        </div>
      </div>

      <EmfMeter emf={emf} />

      {/* zoom bar right */}
      <div className="absolute bottom-28 right-5 flex flex-col items-center gap-1">
        <div className="font-lcd text-sm tracking-widest text-amber-hud/80">LENS</div>
        <div className="h-36 w-5 border border-amber-hud/30 bg-night-950/70 p-1">
          <div className="flex h-full flex-col-reverse">
            <div className="w-full bg-amber-hud transition-all duration-150" style={{ height: hud.zoom ? "100%" : "18%", boxShadow: "0 0 10px rgba(255,182,72,0.6)" }} />
          </div>
        </div>
        <div className="font-lcd text-sm text-amber-hud/80">{hud.zoom ? "ZOOM" : "WIDE"}</div>
      </div>

      {/* cooldown / status line */}
      <div className="absolute bottom-[70px] left-1/2 -translate-x-1/2 font-lcd text-lg tracking-widest">
        {hud.cooldown ? (
          <span className="text-paper/70">◐ DEVELOPING...</span>
        ) : hud.film <= 0 ? (
          <span className="hard-blink text-alarm">FILM EMPTY</span>
        ) : (
          <span className="text-phos-300/40">[ LMB ] SHUTTER · [ RMB ] ZOOM · [ WASD ] MOVE · [ SHIFT ] SPRINT</span>
        )}
      </div>
    </div>

      {/* message ticker */}
      {msg && (
        <div key={msg.id} className="msg-in absolute bottom-24 left-1/2 w-full max-w-xl -translate-x-1/2 px-6 text-center">
          <span
            className="font-type text-base leading-snug"
            style={{
              color: msg.tone === "spook" ? "#ff9aa5" : msg.tone === "good" ? "#8dffb0" : "#d8e6d8",
              textShadow: "0 0 12px rgba(0,0,0,0.9), 0 0 24px rgba(0,0,0,0.6)",
            }}
          >
            {msg.text}
          </span>
        </div>
      )}

      {/* polaroid tray */}
      <div className="absolute bottom-4 left-5 flex items-end">
        {tray.map((s, i) => (
          <div key={s.id} style={{ marginLeft: i === 0 ? 0 : -18 }}>
            <PolaroidCard shot={s} index={i} total={tray.length} />
          </div>
        ))}
      </div>

      {/* flash */}
      {flashKey > 0 && <div key={flashKey} className="flash-fire absolute inset-0 bg-[#fff8e8]" />}

      {/* dread vignette */}
      <div className="dread-vignette absolute inset-0" style={{ opacity: emf > 0.55 ? (emf - 0.55) * 1.6 : 0 }} />
    </div>
  );
}
