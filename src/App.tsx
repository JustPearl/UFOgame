import { useCallback, useEffect, useRef, useState } from "react";
import { Game } from "./game/engine";
import type { GamePhase, HudState, NightSummary, ShotResult } from "./game/types";
import { NIGHT_CONFIG } from "./game/types";
import { Hud, type TickerMsg } from "./ui/hud";
import {
  FinalScreen, GameOverScreen, ManualScreen, NightIntro, PauseScreen, SummaryScreen, TitleScreen,
} from "./ui/screens";

const HS_KEY = "vigil94-highscore";

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<Game | null>(null);
  const [phase, setPhase] = useState<GamePhase>("title");
  const [hud, setHud] = useState<HudState | null>(null);
  const [shots, setShots] = useState<ShotResult[]>([]);
  const [msg, setMsg] = useState<TickerMsg | null>(null);
  const [summary, setSummary] = useState<NightSummary | null>(null);
  const [night, setNight] = useState(1);
  const [flashKey, setFlashKey] = useState(0);
  const [recoilKey, setRecoilKey] = useState(0);
  const [highScore, setHighScore] = useState(0);
  const [pointerLocked, setPointerLocked] = useState(false);
  const msgId = useRef(1);
  const allShots = useRef<ShotResult[]>([]);
  const totalCaptures = useRef(0);
  const finalTotal = useRef(0);
  const lastHud = useRef<HudState | null>(null);
  const [isRecord, setIsRecord] = useState(false);

  useEffect(() => {
    try { setHighScore(parseInt(localStorage.getItem(HS_KEY) || "0", 10) || 0); } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const game = new Game(canvas, {
      onHud: (h) => { lastHud.current = h; setHud(h); },
      onPhase: (p) => setPhase(p),
      onShot: (s) => {
        setShots((prev) => [...prev, s]);
        setFlashKey(s.id);
        setRecoilKey(s.id);
      },
      onMessage: (text, tone = "info") => setMsg({ id: msgId.current++, text, tone }),
      onSummary: (s) => {
        setSummary(s);
        allShots.current.push(...s.shots);
        totalCaptures.current += s.captures;
        finalTotal.current = s.totalScore;
      },
    });
    engineRef.current = game;
    const onLock = () => setPointerLocked(document.pointerLockElement === canvas);
    document.addEventListener("pointerlockchange", onLock);
    return () => {
      document.removeEventListener("pointerlockchange", onLock);
      game.destroy();
      engineRef.current = null;
    };
  }, []);

  // night intro auto-advance
  useEffect(() => {
    if (phase !== "intro") return;
    const t = window.setTimeout(() => {
      engineRef.current?.beginNight(night);
      engineRef.current?.requestLock();
      setShots([]);
      setPhase("playing");
    }, 3100);
    return () => clearTimeout(t);
  }, [phase, night]);

  const startRun = useCallback(() => {
    const g = engineRef.current;
    if (!g) return;
    g.audio.init();
    g.audio.ui();
    g.resetRun();
    allShots.current = [];
    totalCaptures.current = 0;
    finalTotal.current = 0;
    setIsRecord(false);
    setNight(1);
    setShots([]);
    setSummary(null);
    setPhase("intro");
  }, []);

  const continueFromSummary = useCallback(() => {
    const g = engineRef.current;
    if (!g) return;
    g.audio.ui();
    if (night < 3) {
      setNight(night + 1);
      setPhase("intro");
    } else {
      // final report
      const total = finalTotal.current;
      const rec = total > highScore;
      setIsRecord(rec);
      if (rec) {
        setHighScore(total);
        try { localStorage.setItem(HS_KEY, String(total)); } catch { /* ignore */ }
      }
      g.toAttract();
      setPhase("final");
    }
  }, [night, highScore]);

  const bestShots = [...allShots.current].filter((s) => !s.blank).sort((a, b) => b.score - a.score);

  return (
    <div className="relative h-full w-full overflow-hidden bg-night-950 font-mono2">
      <canvas ref={canvasRef} className="game-canvas absolute inset-0 h-full w-full" />

      {/* ambient screen dressing */}
      <div className="scanlines absolute inset-0 z-20" />
      <div className="crt-vignette absolute inset-0 z-20" />

      {(phase === "playing" || phase === "paused") && hud && (
        <div className="absolute inset-0 z-10">
          <Hud hud={hud} shots={shots} msg={msg} flashKey={flashKey} recoilKey={recoilKey} />
        </div>
      )}

      {/* click-to-focus hint when playing but unlocked */}
      {phase === "playing" && !pointerLocked && (
        <div className="fade-in absolute inset-0 z-30 flex items-center justify-center bg-night-950/60">
          <div className="cursor-pointer border-2 border-phos-400/40 bg-night-900/90 px-8 py-6 text-center"
            onClick={() => engineRef.current?.requestLock()}>
            <div className="font-type text-3xl text-phos-300">Click to raise the camera</div>
            <div className="mt-2 font-lcd text-lg text-paper/60">MOUSE aim · LMB shoot · RMB zoom · WASD move · SHIFT sprint · ESC pause</div>
          </div>
        </div>
      )}

      {phase === "title" && (
        <div className="absolute inset-0 z-40">
          <TitleScreen
            onStart={startRun}
            onManual={() => { engineRef.current?.audio.init(); engineRef.current?.audio.ui(); setPhase("howto"); }}
            highScore={highScore}
          />
        </div>
      )}
      {phase === "howto" && (
        <div className="absolute inset-0 z-40">
          <ManualScreen onBack={() => { engineRef.current?.audio.uiBack(); setPhase("title"); }} />
        </div>
      )}
      {phase === "intro" && (
        <div className="absolute inset-0 z-40"><NightIntro night={night} /></div>
      )}
      {phase === "paused" && hud && (
        <div className="absolute inset-0 z-40">
          <PauseScreen
            onResume={() => engineRef.current?.resume()}
            onAbandon={() => { engineRef.current?.audio.uiBack(); engineRef.current?.abandon(); }}
            muted={hud.muted}
            onMute={() => engineRef.current?.toggleMute()}
          />
        </div>
      )}
      {phase === "summary" && summary && (
        <div className="absolute inset-0 z-40">
          <SummaryScreen summary={summary} onContinue={continueFromSummary} isLast={night >= 3} />
        </div>
      )}
      {phase === "gameover" && (
        <div className="absolute inset-0 z-40">
          <GameOverScreen
            totalScore={lastHud.current?.score ?? 0}
            night={night}
            captures={totalCaptures.current + shots.filter((s) => !s.blank).length}
            onRetry={startRun}
            onTitle={() => { engineRef.current?.abandon(); }}
          />
        </div>
      )}
      {phase === "final" && (
        <div className="absolute inset-0 z-40">
          <FinalScreen
            totalScore={finalTotal.current}
            bestShots={bestShots}
            captures={totalCaptures.current}
            isRecord={isRecord}
            onReplay={startRun}
            onTitle={() => { engineRef.current?.abandon(); }}
          />
        </div>
      )}

      {/* footer chip while playing */}
      {phase === "playing" && pointerLocked && (
        <div className="pointer-events-none absolute bottom-4 right-5 z-10 font-lcd text-sm text-phos-300/35">
          {NIGHT_CONFIG[night - 1].date} · CH 03
        </div>
      )}
    </div>
  );
}
