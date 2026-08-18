export type EntityKind = "saucer" | "orbs" | "mothman" | "ghost" | "cropcircle" | "abduction";

export type GamePhase =
  | "title"
  | "howto"
  | "intro"
  | "playing"
  | "paused"
  | "summary"
  | "gameover"
  | "final";

export interface AlertMarker {
  bearing: number; // 0..360, 0 = North
  kind: EntityKind;
}

export interface HudState {
  night: number;
  timeLeft: number;
  film: number;
  filmMax: number;
  score: number; // total across nights
  nightScore: number;
  credibility: number;
  credMax: number;
  zoom: boolean;
  locked: boolean; // crosshair has a contact
  cooldown: boolean; // camera recharging
  emf: number; // 0..1
  heading: number; // camera heading degrees
  muted: boolean;
  alerts: AlertMarker[];
}

export interface ShotResult {
  id: number;
  url: string;
  score: number;
  label: string;
  blank: boolean;
  credibilityDelta: number;
  breakdown: string;
}

export interface NightSummary {
  night: number;
  nightScore: number;
  totalScore: number;
  captures: number;
  blanks: number;
  best: ShotResult | null;
  shots: ShotResult[];
  credibility: number;
}

export interface EngineCallbacks {
  onHud: (hud: HudState) => void;
  onPhase: (phase: GamePhase, payload?: unknown) => void;
  onShot: (shot: ShotResult) => void;
  onMessage: (text: string, tone?: "info" | "spook" | "good") => void;
  onSummary: (summary: NightSummary) => void;
}

export const KIND_LABEL: Record<EntityKind, string> = {
  saucer: "UNIDENTIFIED CRAFT",
  orbs: "DANCING LIGHTS",
  mothman: "WINGED FIGURE",
  ghost: "ROADSIDE APPARITION",
  cropcircle: "FIELD FORMATION",
  abduction: "CATTLE EVENT",
};

export const KIND_SHORT: Record<EntityKind, string> = {
  saucer: "UFO",
  orbs: "ORB",
  mothman: "MTH",
  ghost: "GHO",
  cropcircle: "CRP",
  abduction: "ABD",
};

export const NIGHT_CONFIG = [
  { night: 1, date: "OCT 12 1994", film: 12, seconds: 140, spawnMin: 6.5, spawnMax: 11, maxActive: 2, tagline: "Clear skies over the county. Radio says quiet. Radio is wrong." },
  { night: 2, date: "OCT 13 1994", film: 14, seconds: 150, spawnMin: 5, spawnMax: 9, maxActive: 2, tagline: "The cattle won't come in from the north pasture. Something is humming." },
  { night: 3, date: "OCT 14 1994", film: 16, seconds: 160, spawnMin: 3.8, spawnMax: 7.5, maxActive: 3, tagline: "Last night of the watch. Everything knows it. So do you." },
] as const;

export const CRED_MAX = 5;
export const CRED_START = 4;

export function rankForScore(s: number): { rank: string; blurb: string } {
  if (s >= 16000)
    return { rank: "CONTACTEE", blurb: "They left you a note under the mailbox. It says 'keep it up.' You frame it." };
  if (s >= 11000)
    return { rank: "TRUE BELIEVER", blurb: "The Gazette runs your photos on page one. The editor adds 'allegedly.' You know what you saw." };
  if (s >= 7000)
    return { rank: "FIELD AGENT", blurb: "A man in a dark sedan nods at you from Route 9. Your negatives develop themselves now." };
  if (s >= 3500)
    return { rank: "CURIOUS", blurb: "Half the county thinks you're onto something. The other half thinks you need sleep. Both are right." };
  return { rank: "SKEPTIC", blurb: "Your photos came out mostly thumb. The sky keeps its secrets — for now." };
}
