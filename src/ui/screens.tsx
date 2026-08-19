import { useEffect, useRef } from "react";
import type { NightSummary, ShotResult } from "../game/types";
import { NIGHT_CONFIG, rankForScore } from "../game/types";

/* ---------- TV static ---------- */
export function TvStatic({ className }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    let raf = 0;
    let last = 0;
    const draw = (t: number) => {
      raf = requestAnimationFrame(draw);
      if (t - last < 70) return;
      last = t;
      const img = ctx.createImageData(c.width, c.height);
      const d = img.data;
      for (let i = 0; i < d.length; i += 4) {
        const v = Math.random() * 255;
        d[i] = v; d[i + 1] = v; d[i + 2] = v; d[i + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <canvas ref={ref} width={150} height={84} className={className} style={{ imageRendering: "pixelated" }} />;
}

function UfoSil({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 90" className={className} fill="none">
      <path d="M60 8 C70 8 78 14 80 22 L40 22 C42 14 50 8 60 8 Z" fill="#2a3648" />
      <ellipse cx="60" cy="26" rx="46" ry="11" fill="#3d4d63" />
      <ellipse cx="60" cy="29" rx="46" ry="8" fill="#1d2836" />
      <circle cx="30" cy="27" r="3" fill="#ffb648" className="hud-pulse" />
      <circle cx="60" cy="31" r="3" fill="#8dffb0" className="hud-pulse" />
      <circle cx="90" cy="27" r="3" fill="#ffb648" className="hud-pulse" />
      <path d="M44 34 L30 86 L90 86 L76 34 Z" fill="rgba(141,255,176,0.08)" />
    </svg>
  );
}

/* ---------- TITLE ---------- */
export function TitleScreen({ onStart, onManual, highScore }: { onStart: () => void; onManual: () => void; highScore: number }) {
  return (
    <div className="absolute inset-0 overflow-hidden bg-night-950">
      <TvStatic className="tv-static absolute inset-0 h-full w-full opacity-[0.13]" />
      <div className="absolute inset-0 bg-[linear-gradient(to_bottom,rgba(4,10,20,0.55),rgba(6,16,28,0.35)_45%,rgba(20,26,20,0.75))]" />
      <div className="tracking-line" />
      <div className="ufo-drift absolute left-0 top-[12%] w-28 opacity-80">
        <UfoSil className="w-full" />
      </div>

      {/* VHS OSD */}
      <div className="absolute left-6 top-5 font-lcd text-xl text-paper/80 drop-shadow-[2px_2px_0_rgba(0,0,0,0.9)]">
        <span className="hard-blink text-alarm">▶</span> PLAY <span className="ml-2 text-paper/50">SP 0:00:00</span>
      </div>
      <div className="absolute right-6 top-5 text-right font-lcd text-xl text-paper/80 drop-shadow-[2px_2px_0_rgba(0,0,0,0.9)]">
        OCT 12 1994<br /><span className="text-paper/50">AM 12:03</span>
      </div>

      <div className="relative flex h-full flex-col items-center justify-center px-6">
        <div className="rise-in text-center" style={{ animationDelay: "0.1s" }}>
          <div className="font-lcd text-2xl tracking-[0.5em] text-moon/80">THE HOLLOW CREEK</div>
          <h1 className="title-glow font-type text-[17vw] leading-[0.95] text-phos-300 sm:text-9xl">
            VIGIL '94
          </h1>
          <div className="mx-auto mt-3 max-w-md font-mono2 text-sm text-paper/70">
            Three nights. One Polaroid. The whole county to wander — and it wanders back.
          </div>
        </div>

        <div className="rise-in mt-10 flex flex-col items-center gap-3" style={{ animationDelay: "0.35s" }}>
          <button className="btn-night text-3xl" onClick={onStart}>▶ Begin the Watch</button>
          <button className="btn-night btn-ghost" onClick={onManual}>Field Manual</button>
        </div>

        <div className="rise-in mt-10 text-center font-lcd text-lg" style={{ animationDelay: "0.6s" }}>
          {highScore > 0 ? (
            <span className="text-amber-hud">COUNTY RECORD · {highScore.toLocaleString()} pts</span>
          ) : (
            <span className="text-phos-300/50">NO EVIDENCE ON FILE</span>
          )}
          <div className="mt-2 text-phos-300/40">headphones recommended · WASD walk · RMB zoom · LMB shutter</div>
        </div>
      </div>

      <div className="absolute bottom-4 left-1/2 -translate-x-1/2 font-mono2 text-[11px] tracking-wider text-paper/30">
        A FIELD RECORDING OF UNEXPLAINED COUNTY PHENOMENA · CH 03
      </div>
    </div>
  );
}

/* ---------- FIELD MANUAL ---------- */
export function ManualScreen({ onBack }: { onBack: () => void }) {
  const Row = ({ k, v }: { k: string; v: string }) => (
    <div className="flex gap-3 py-1">
      <span className="w-40 shrink-0 font-lcd text-xl text-amber-hud">{k}</span>
      <span className="font-mono2 text-[13px] leading-5 text-paper/85">{v}</span>
    </div>
  );
  return (
    <div className="absolute inset-0 flex items-center justify-center bg-night-950/95 p-6">
      <div className="rise-in max-h-full w-full max-w-2xl overflow-y-auto border-2 border-phos-400/25 bg-night-900/90 p-6 sm:p-8">
        <div className="font-lcd text-sm tracking-[0.4em] text-alarm">EYES ONLY</div>
        <h2 className="font-type text-4xl text-phos-300">Field Manual — Night Watch</h2>
        <div className="mt-5 space-y-0.5">
          <Row k="MOUSE" v="Aim the camera. The whole county turns around you." />
          <Row k="WASD / ARROWS" v="Walk the property. Get closer to the corn, the pasture, the road — whatever you dare." />
          <Row k="SHIFT" v="Sprint. Useful for reaching a landing site before the lights leave. Not useful for staying calm." />
          <Row k="LEFT CLICK / SPACE" v="Fire the shutter. Each exposure costs one frame of film and takes a moment to develop." />
          <Row k="RIGHT CLICK (HOLD)" v="Zoom the lens (2.4×). Distant contacts score far better through a zoomed lens — close ones worse." />
          <Row k="M" v="Mute the radio and the night." />
          <Row k="ESC" v="Pause. The phenomena will wait. Probably." />
        </div>
        <h3 className="mt-6 font-type text-2xl text-amber-hud">The Ledger</h3>
        <p className="mt-2 font-mono2 text-[13px] leading-6 text-paper/85">
          Every contact you frame earns points: rarer phenomena pay more, centered subjects pay more,
          and <em className="text-phos-300">distance</em> pays a lot more — a distant saucer through zoom can be worth triple.
          A photo of <strong className="text-alarm">nothing</strong> costs one point of the town's <strong className="text-amber-hud">credibility</strong> in you.
          An exposure worth 700+ gives one back. At zero credibility you are <span className="text-alarm">debunked</span> and the watch ends.
        </p>
        <h3 className="mt-6 font-type text-2xl text-amber-hud">Known Contacts</h3>
        <div className="mt-2 grid grid-cols-1 gap-x-6 gap-y-1 font-mono2 text-[13px] text-paper/85 sm:grid-cols-2">
          <div><span className="text-phos-300">Disc craft</span> — slow, bright, sometimes hungry for cattle.</div>
          <div><span className="text-phos-300">Dancing lights</span> — fast orbs. Lead your shot.</div>
          <div><span className="text-phos-300">Roadside apparition</span> — do not stare. Film it before it notices.</div>
          <div><span className="text-phos-300">Field formation</span> — the corn folds itself. Wide lens, easy points.</div>
          <div><span className="text-alarm">Winged figure</span> — it steps closer when you blink. Highest value. Stay calm.</div>
        </div>
        <p className="mt-5 font-mono2 text-[13px] text-paper/60">
          Survive three nights to close the case. The compass up top marks every live contact by bearing.
        </p>
        <button className="btn-night mt-6" onClick={onBack}>◀ Back to the porch</button>
      </div>
    </div>
  );
}

/* ---------- NIGHT INTRO ---------- */
export function NightIntro({ night }: { night: number }) {
  const cfg = NIGHT_CONFIG[night - 1];
  return (
    <div className="fade-in absolute inset-0 flex items-center justify-center bg-night-950/92 p-6">
      <div className="w-full max-w-lg text-center">
        <div className="font-lcd text-xl tracking-[0.5em] text-amber-hud">{cfg.date}</div>
        <h2 className="mt-2 font-type text-7xl text-phos-300 title-glow">NIGHT {night}</h2>
        <p className="mt-4 font-mono2 text-sm italic leading-6 text-paper/80">"{cfg.tagline}"</p>
        <div className="mx-auto mt-6 flex max-w-xs justify-center gap-8 font-lcd text-xl">
          <span className="text-amber-hud">FILM {cfg.film}</span>
          <span className="text-moon">UNTIL ~3 AM</span>
        </div>
        <div className="mx-auto mt-6 h-1 w-64 overflow-hidden bg-night-700">
          <div className="h-full bg-phos-400" style={{ animation: "nightload 3s linear both" }} />
        </div>
        <div className="mt-3 font-lcd text-phos-300/60 type-cursor">loading film cartridge</div>
        <style>{`@keyframes nightload { from { width: 0% } to { width: 100% } }`}</style>
      </div>
    </div>
  );
}

/* ---------- PAUSE ---------- */
export function PauseScreen({ onResume, onAbandon, muted, onMute }: { onResume: () => void; onAbandon: () => void; muted: boolean; onMute: () => void }) {
  return (
    <div className="fade-in absolute inset-0 flex items-center justify-center bg-night-950/85 p-6">
      <div className="rise-in w-full max-w-md border-2 border-phos-400/25 bg-night-900/90 p-8 text-center">
        <div className="font-lcd text-sm tracking-[0.4em] text-amber-hud">TAPE PAUSED</div>
        <h2 className="mt-1 font-type text-5xl text-phos-300">The Dark Waits</h2>
        <p className="mt-3 font-mono2 text-[13px] text-paper/70">The phenomena are frozen mid-haunt. They don't like it.</p>
        <div className="mt-6 flex flex-col items-center gap-3">
          <button className="btn-night text-2xl" onClick={onResume}>▶ Resume the Watch</button>
          <button className="btn-night btn-amber" onClick={onMute}>{muted ? "Unmute the night" : "Mute the night"}</button>
          <button className="btn-night btn-ghost" onClick={onAbandon}>Abandon investigation</button>
        </div>
        <p className="mt-6 font-lcd text-base text-phos-300/50">MOUSE aim · LMB shoot · RMB zoom · WASD move · SHIFT sprint · M mute</p>
      </div>
    </div>
  );
}

/* ---------- SHARED: shot strip ---------- */
function ShotStrip({ shots, limit }: { shots: ShotResult[]; limit: number }) {
  const shown = shots.slice(0, limit);
  if (!shown.length)
    return <div className="font-mono2 text-sm italic text-paper/50">No exposures survived the night.</div>;
  return (
    <div className="flex flex-wrap items-end justify-center gap-3">
      {shown.map((s) => (
        <div key={s.id} className="polaroid w-[92px]" style={{ transform: `rotate(${((s.id * 53) % 9) - 4}deg)` }}>
          <img src={s.url} alt={s.label} className="h-[76px] w-[80px] object-cover sepia-[0.2]" />
          <div className="px-0.5 font-lcd text-[12px] leading-4 text-[#3a352c]">
            {s.blank ? "dud" : `${s.score}`}
          </div>
        </div>
      ))}
    </div>
  );
}

/* ---------- DARKROOM SUMMARY ---------- */
export function SummaryScreen({ summary, onContinue, isLast }: { summary: NightSummary; onContinue: () => void; isLast: boolean }) {
  return (
    <div className="darkroom absolute inset-0 flex items-center justify-center overflow-y-auto p-6">
      <div className="rise-in w-full max-w-2xl pb-4 text-center">
        <div className="font-lcd text-sm tracking-[0.4em] text-[#ff6b78]">SAFE-LIGHT ON · DARKROOM</div>
        <h2 className="mt-1 font-type text-5xl text-[#ffd9a0]">Night {summary.night} Developed</h2>
        <div className="mt-6"><ShotStrip shots={summary.shots} limit={10} /></div>
        <div className="mx-auto mt-6 grid max-w-md grid-cols-3 gap-2 font-lcd text-lg">
          <div className="border border-[#ff6b78]/30 bg-black/30 p-2">
            <div className="text-[#ff6b78]">{summary.captures}</div>
            <div className="text-[13px] text-paper/60">CAPTURES</div>
          </div>
          <div className="border border-[#ff6b78]/30 bg-black/30 p-2">
            <div className="text-[#ff6b78]">{summary.blanks}</div>
            <div className="text-[13px] text-paper/60">DUDS</div>
          </div>
          <div className="border border-[#ff6b78]/30 bg-black/30 p-2">
            <div className="text-[#ffd9a0]">{summary.best ? summary.best.score : 0}</div>
            <div className="text-[13px] text-paper/60">BEST FRAME</div>
          </div>
        </div>
        <div className="mt-4 font-lcd text-2xl">
          <span className="text-phos-300">+{summary.nightScore.toLocaleString()}</span>
          <span className="ml-3 text-paper/60">TOTAL {summary.totalScore.toLocaleString()}</span>
        </div>
        <div className="mt-2 font-lcd text-lg text-amber-hud">
          CREDIBILITY {"▮".repeat(summary.credibility)}{"▯".repeat(5 - summary.credibility)}
        </div>
        {summary.best && (
          <p className="mt-3 font-mono2 text-[13px] italic text-paper/70">
            Best frame: {summary.best.label}. {summary.best.breakdown}
          </p>
        )}
        <button className="btn-night btn-amber mt-7 text-2xl" onClick={onContinue}>
          {isLast ? "Read the final report ▶" : `Develop night ${summary.night + 1} ▶`}
        </button>
      </div>
    </div>
  );
}

/* ---------- GAME OVER ---------- */
export function GameOverScreen({ totalScore, night, captures, onRetry, onTitle }: {
  totalScore: number; night: number; captures: number; onRetry: () => void; onTitle: () => void;
}) {
  return (
    <div className="absolute inset-0 flex items-center justify-center bg-night-950 p-6">
      <TvStatic className="absolute inset-0 h-full w-full opacity-[0.06]" />
      <div className="rise-in relative w-full max-w-xl border-2 border-alarm/40 bg-night-900/90 p-8 text-center">
        <div className="stamp stamp-in absolute right-4 top-4 text-3xl text-alarm">DEBUNKED</div>
        <div className="font-lcd text-sm tracking-[0.4em] text-alarm/80">HOLLOW CREEK GAZETTE · MORNING EDITION</div>
        <h2 className="mt-2 font-type text-5xl leading-tight text-paper">"LOCAL WATCHER PHOTOS<br />TEN MOTH, ONE THUMB"</h2>
        <p className="mx-auto mt-4 max-w-md font-mono2 text-[13px] leading-6 text-paper/75">
          The county's faith in your vigil has run out. Someone has already taped a "MISSING: CREDIBILITY"
          flyer to the Grange Hall door. The night keeps its secrets, and the porch light feels lonelier.
        </p>
        <div className="mt-5 flex justify-center gap-8 font-lcd text-2xl">
          <div><span className="text-phos-300">{totalScore.toLocaleString()}</span><div className="text-sm text-paper/50">POINTS</div></div>
          <div><span className="text-amber-hud">{night}</span><div className="text-sm text-paper/50">NIGHTS</div></div>
          <div><span className="text-moon">{captures}</span><div className="text-sm text-paper/50">CAPTURES</div></div>
        </div>
        <div className="mt-7 flex justify-center gap-3">
          <button className="btn-night text-2xl" onClick={onRetry}>↻ Try again</button>
          <button className="btn-night btn-ghost" onClick={onTitle}>Porch</button>
        </div>
      </div>
    </div>
  );
}

/* ---------- FINAL REPORT ---------- */
export function FinalScreen({ totalScore, bestShots, captures, isRecord, onReplay, onTitle }: {
  totalScore: number; bestShots: ShotResult[]; captures: number; isRecord: boolean; onReplay: () => void; onTitle: () => void;
}) {
  const { rank, blurb } = rankForScore(totalScore);
  return (
    <div className="absolute inset-0 overflow-y-auto bg-night-950 p-6">
      <TvStatic className="pointer-events-none fixed inset-0 h-full w-full opacity-[0.05]" />
      <div className="rise-in relative mx-auto w-full max-w-2xl border-2 border-phos-400/25 bg-night-900/90 p-8">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="font-lcd text-sm tracking-[0.4em] text-phos-300/70">COUNTY BUREAU OF UNEXPLAINED MATTERS</div>
            <h2 className="mt-1 font-type text-6xl text-phos-300 title-glow">CASE CLOSED</h2>
          </div>
          <div className="stamp stamp-in shrink-0 text-2xl text-phos-400" style={{ animationDelay: "0.9s" }}>{rank}</div>
        </div>

        {isRecord && (
          <div className="mt-4 inline-block border border-amber-hud/60 bg-amber-hud/10 px-3 py-1 font-lcd text-lg text-amber-hud hud-pulse">
            ★ NEW COUNTY RECORD ★
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-end gap-8 font-lcd">
          <div className="text-5xl text-amber-hud">{totalScore.toLocaleString()}<span className="ml-2 text-xl text-paper/60">PTS</span></div>
          <div className="text-xl text-paper/70">{captures} verified contacts across 3 nights</div>
        </div>

        <p className="mt-4 font-mono2 text-[13px] italic leading-6 text-paper/80">{blurb}</p>

        <h3 className="mt-6 font-type text-2xl text-amber-hud">Evidence Locker — best frames</h3>
        <div className="mt-3"><ShotStrip shots={bestShots} limit={4} /></div>

        <p className="mt-6 border-t border-phos-400/15 pt-4 font-mono2 text-[12px] leading-5 text-paper/55">
          Filed by the watcher of Route 9. The bureau thanks you for your service, your film budget,
          and your remaining sleep. The sky will misbehave again next October.
        </p>

        <div className="mt-6 flex gap-3">
          <button className="btn-night text-2xl" onClick={onReplay}>↻ Run it back</button>
          <button className="btn-night btn-ghost" onClick={onTitle}>Back to the porch</button>
        </div>
      </div>
    </div>
  );
}
