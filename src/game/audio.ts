/**
 * audio.ts — Web Audio chiptune sequencer + synthesized SFX (no audio files).
 * Everything is generated at runtime: a lead square voice + triangle bass voice
 * play looping themes, and one-shot SFX cover jump/pickup/hurt/key/dialog/etc.
 * Autoplay-compliant: the context unlocks on the first user gesture; the mute
 * flag persists in localStorage.
 */

export type MusicTheme = "none" | "title" | "cutscene" | "forest" | "garden" | "mountain" | "tower" | "ending";
export type SfxId =
  | "jump" | "pickup" | "hurt" | "key" | "blip" | "bark" | "snore"
  | "win" | "fanfare" | "thud" | "checkpoint" | "heart" | "door" | "pop" | "wrong";

const MUTE_KEY = "rescate-titu.muted";

function readMuted(): boolean {
  try { return localStorage.getItem(MUTE_KEY) === "1"; } catch { return false; }
}
function writeMuted(v: boolean): void {
  try { localStorage.setItem(MUTE_KEY, v ? "1" : "0"); } catch { /* in-memory only */ }
}

/* ------------------------------------------------------------------ */
/* Note helpers                                                        */
/* ------------------------------------------------------------------ */
// note name -> frequency (A4 = 440). Supports e.g. "C4", "F#3", "Bb5", "A-1"? no; rests = "R".
const SEMI: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
function noteFreq(name: string): number {
  if (name === "R") return 0;
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(name);
  if (!m) return 0;
  let s = SEMI[m[1]];
  if (m[2] === "#") s += 1;
  if (m[2] === "b") s -= 1;
  const oct = parseInt(m[3], 10);
  const midi = (oct + 1) * 12 + s;
  return 440 * Math.pow(2, (midi - 69) / 12);
}

// "C4:1 E4:0.5" -> [{f, beats}] ; beat unit = quarter note.
type N = { f: number; b: number };
function seq(src: string): N[] {
  return src.trim().split(/\s+/).map((tok) => {
    const [n, b] = tok.split(":");
    return { f: noteFreq(n), b: b ? parseFloat(b) : 1 };
  });
}

interface Theme { bpm: number; lead: N[]; bass: N[]; wave: OscillatorType; leadVol: number; }
const N_ = "R";

const THEMES: Record<Exclude<MusicTheme, "none">, Theme> = {
  title: {
    bpm: 92, wave: "triangle", leadVol: 0.16,
    lead: seq("E5:1 G5:1 A5:2 G5:1 E5:2 D5:1 C5:2 D5:1 E5:3 R:1 E5:1 G5:1 A5:2 C6:1 B5:2 A5:1 G5:2 A5:1 G5:4 R:1"),
    bass: seq("C3:2 G3:2 A2:2 E3:2 F2:2 C3:2 G2:2 D3:2 C3:2 G3:2 A2:2 E3:2 F2:2 C3:2 G2:2 G3:2"),
  },
  cutscene: {
    bpm: 76, wave: "sine", leadVol: 0.18,
    lead: seq("G4:2 E4:2 A4:2 G4:4 R:2 E4:2 G4:2 F4:2 E4:2 D4:4 R:2 G4:2 A4:2 B4:2 C5:4 B4:2 A4:2 G4:2 A4:6 R:2"),
    bass: seq("C3:4 A2:4 F2:4 G2:4 C3:4 E3:4 D3:4 G2:4"),
  },
  forest: {
    bpm: 120, wave: "square", leadVol: 0.07,
    lead: seq("C5:0.5 E5:0.5 G5:0.5 A5:1 G5:0.5 E5:0.5 G5:1 R:0.5 F5:0.5 A5:0.5 C6:0.5 B5:1 A5:0.5 G5:0.5 A5:1 R:0.5 E5:0.5 G5:0.5 A5:0.5 G5:1 E5:0.5 D5:0.5 C5:1 R:0.5 D5:0.5 E5:0.5 F5:0.5 G5:1 A5:0.5 B5:0.5 C6:1 R:1"),
    bass: seq("C3:1 G3:1 C3:1 G3:1 F3:1 A3:1 F3:1 A3:1 A2:1 E3:1 A2:1 E3:1 G2:1 D3:1 G2:1 B2:1"),
  },
  garden: {
    bpm: 132, wave: "square", leadVol: 0.07,
    lead: seq("G4:0.5 A4:0.5 B4:0.5 D5:1 B4:0.5 A4:0.5 B4:1 R:0.5 G4:0.5 A4:0.5 B4:0.5 C5:1 B4:0.5 A4:0.5 G4:1 R:0.5 E5:0.5 D5:0.5 C5:0.5 D5:1 C5:0.5 B4:0.5 A4:1 R:0.5 G4:0.5 A4:0.5 B4:0.5 D5:1 E5:0.5 D5:0.5 G5:1 R:1"),
    bass: seq("G2:1 D3:1 G2:1 D3:1 C3:1 G3:1 C3:1 G3:1 D3:1 A3:1 D3:1 A3:1 G2:1 D3:1 B2:1 D3:1"),
  },
  mountain: {
    bpm: 108, wave: "square", leadVol: 0.08,
    lead: seq("A4:1 C5:1 E5:1 A5:2 G5:1 E5:1 F5:1 E5:1 D5:1 C5:1 D5:2 R:1 A4:1 C5:1 E5:1 A5:2 B5:1 C6:1 B5:1 A5:1 G5:1 E5:1 A5:3 R:1 E5:1 D5:1 C5:1 D5:2 E5:1 C5:1 A4:1 G4:1 A4:1 C5:1 E5:3 R:1"),
    bass: seq("A2:1 E3:1 A2:1 E3:1 F2:1 C3:1 F2:1 C3:1 D3:1 A3:1 D3:1 A3:1 A2:1 E3:1 A2:1 E3:1"),
  },
  tower: {
    bpm: 84, wave: "triangle", leadVol: 0.16,
    lead: seq("E4:2 G4:2 B4:2 E5:4 D5:2 B4:2 G4:2 A4:2 B4:2 D5:4 B4:2 G4:2 A4:2 B4:2 C5:2 B4:2 A4:2 G4:2 F4:2 E4:6 R:2"),
    bass: seq("E3:4 B2:4 G3:4 D3:4 C3:4 G3:4 A2:4 B2:4"),
  },
  ending: {
    bpm: 96, wave: "triangle", leadVol: 0.17,
    lead: seq("C5:1 E5:1 G5:2 A5:1 G5:1 E5:2 D5:1 E5:1 C5:2 R:1 C5:1 D5:1 E5:1 G5:2 A5:1 B5:1 C6:2 B5:1 A5:1 G5:2 A5:1 G5:1 E5:1 G5:1 A5:1 G5:1 E5:1 D5:1 C5:4 R:2"),
    bass: seq("C3:2 G3:2 F3:2 C3:2 A2:2 E3:2 G2:2 D3:2 C3:2 G3:2 F3:2 A3:2 G2:2 D3:2 C3:2 G2:2"),
  },
};

/* ------------------------------------------------------------------ */
/* Audio system                                                        */
/* ------------------------------------------------------------------ */
export class AudioSystem {
  muted = readMuted();
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private timer: number | null = null;
  private theme: MusicTheme = "none";
  private nextNoteTime = 0;
  private stepIdx = 0;
  private disposed = false;

  private readonly unlock = () => { this.ensure(); };

  constructor() {
    window.addEventListener("pointerdown", this.unlock);
    window.addEventListener("keydown", this.unlock);
    window.addEventListener("touchstart", this.unlock, { passive: true });
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stopMusic();
    window.removeEventListener("pointerdown", this.unlock);
    window.removeEventListener("keydown", this.unlock);
    window.removeEventListener("touchstart", this.unlock);
    try { void this.ctx?.close(); } catch { /* already closed */ }
    this.ctx = null;
  }

  private ensure(): AudioContext | null {
    if (this.disposed) return null;
    if (!this.ctx) {
      try {
        this.ctx = new AudioContext();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 1;
        this.master.connect(this.ctx.destination);
        this.musicBus = this.ctx.createGain();
        this.musicBus.gain.value = 0.9;
        this.musicBus.connect(this.master);
        this.sfxBus = this.ctx.createGain();
        this.sfxBus.gain.value = 1;
        this.sfxBus.connect(this.master);
      } catch {
        return null;
      }
    }
    if (this.ctx.state === "suspended") void this.ctx.resume();
    return this.ctx;
  }

  setMuted(m: boolean): void {
    this.muted = m;
    writeMuted(m);
    if (this.master && this.ctx) this.master.gain.linearRampToValueAtTime(m ? 0 : 1, this.ctx.currentTime + 0.08);
  }
  toggleMuted(): boolean { this.setMuted(!this.muted); return this.muted; }

  /* ---------------- music sequencer ---------------- */
  startMusic(theme: MusicTheme): void {
    if (theme === this.theme && this.timer !== null) return;
    this.stopMusic();
    this.theme = theme;
    if (theme === "none") return;
    const ctx = this.ensure();
    if (!ctx || !this.musicBus) return;
    this.stepIdx = 0;
    this.nextNoteTime = ctx.currentTime + 0.06;
    const tick = () => {
      if (this.disposed || this.theme === "none" || !this.ctx || !this.musicBus) return;
      const t = THEMES[this.theme as Exclude<MusicTheme, "none">];
      const spb = 60 / t.bpm; // seconds per quarter
      while (this.nextNoteTime < this.ctx.currentTime + 0.25) {
        const i = this.stepIdx;
        const lead = t.lead[i % t.lead.length];
        const bass = t.bass[i % t.bass.length];
        if (lead.f > 0) this.voice(this.musicBus, lead.f, this.nextNoteTime, lead.b * spb, t.wave, t.leadVol, 0.01);
        if (bass.f > 0) this.voice(this.musicBus, bass.f, this.nextNoteTime, Math.min(bass.b, lead.b) * spb, "triangle", 0.12, 0.02);
        this.nextNoteTime += lead.b * spb;
        this.stepIdx += 1;
      }
      this.timer = window.setTimeout(tick, 90);
    };
    tick();
  }

  stopMusic(): void {
    if (this.timer !== null) { clearTimeout(this.timer); this.timer = null; }
    this.theme = "none";
  }

  private voice(bus: GainNode, freq: number, when: number, dur: number, type: OscillatorType, vol: number, attack: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(vol, when + attack);
    g.gain.setValueAtTime(vol, when + Math.max(attack, dur - 0.05));
    g.gain.linearRampToValueAtTime(0.0001, when + dur);
    osc.connect(g).connect(bus);
    osc.start(when);
    osc.stop(when + dur + 0.05);
  }

  /* ---------------- SFX ---------------- */
  play(id: SfxId): void {
    const ctx = this.ensure();
    if (!ctx || !this.sfxBus || this.muted) return;
    const t = ctx.currentTime;
    const v = (freq: number, dur: number, type: OscillatorType, vol: number, slideTo?: number, delay = 0) => {
      if (!this.sfxBus) return;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t + delay);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + delay + dur);
      g.gain.setValueAtTime(vol, t + delay);
      g.gain.exponentialRampToValueAtTime(0.0001, t + delay + dur);
      osc.connect(g).connect(this.sfxBus);
      osc.start(t + delay);
      osc.stop(t + delay + dur + 0.02);
    };
    switch (id) {
      case "jump": v(280, 0.18, "square", 0.12, 640); break;
      case "pickup": v(880, 0.07, "square", 0.1); v(1320, 0.09, "square", 0.1, undefined, 0.07); break;
      case "heart": v(660, 0.1, "sine", 0.14); v(990, 0.16, "sine", 0.12, undefined, 0.08); break;
      case "hurt": v(220, 0.25, "sawtooth", 0.16, 90); break;
      case "wrong": v(330, 0.2, "sawtooth", 0.12, 160); break;
      case "key": [660, 880, 1100, 1320].forEach((f, i) => v(f, 0.12, "triangle", 0.12, undefined, i * 0.07)); break;
      case "blip": v(1150, 0.035, "square", 0.05); break;
      case "bark": v(420, 0.09, "sawtooth", 0.18, 190); v(390, 0.08, "sawtooth", 0.14, 180, 0.12); break;
      case "snore": v(90, 0.5, "sine", 0.14, 60); break;
      case "thud": v(140, 0.18, "triangle", 0.2, 55); break;
      case "checkpoint": v(587, 0.1, "triangle", 0.12); v(880, 0.18, "triangle", 0.12, undefined, 0.09); break;
      case "door": v(180, 0.45, "sawtooth", 0.07, 320); break;
      case "pop": v(500, 0.08, "square", 0.12, 900); break;
      case "win": [523, 659, 784, 1047].forEach((f, i) => v(f, 0.16, "square", 0.1, undefined, i * 0.1)); break;
      case "fanfare": [523, 523, 523, 659, 784, 1047].forEach((f, i) => v(f, i === 5 ? 0.5 : 0.12, "square", 0.1, undefined, i * 0.11)); break;
    }
  }
}

/** Shared singleton so scenes can reach audio without Phaser registry plumbing. */
export const audio = new AudioSystem();
