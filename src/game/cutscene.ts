/**
 * cutscene.ts — data-driven cinematic engine: backgrounds, actors (the cropped
 * reference sprites), tweened actions, dialogue boxes with typewriter text,
 * title cards, ZZZ/dream/hearts effects and scene transitions.
 */
import Phaser from "phaser";
import { audio, type SfxId, type MusicTheme } from "./audio";

export type ActorId = "agus" | "titu" | "lola" | "booster" | "couple";

export type CSStep =
  | { t: "fade"; dir: "in" | "out"; dur?: number }
  | { t: "bg"; key: string; dark?: number }
  | { t: "actor"; id: ActorId; as: string; x: number; y: number; scale?: number; flip?: boolean; alpha?: number; angle?: number }
  | { t: "swap"; id: ActorId; as: string }
  | { t: "move"; id: ActorId; x?: number; y?: number; dx?: number; dy?: number; scale?: number; alpha?: number; angle?: number; dur: number; ease?: string }
  | { t: "remove"; id: ActorId; fade?: boolean }
  | { t: "clearActors" }
  | { t: "prop"; kind: "blanket" | "pillow" | "door" | "pawprint" | "circle" | "night" | "paper"; x: number; y: number; w?: number; h?: number; angle?: number; color?: number; alpha?: number; front?: boolean }
  | { t: "clearProps" }
  | { t: "say"; who: string; color: string; text: string }
  | { t: "card"; text: string; sub?: string; dur?: number }
  | { t: "wait"; ms: number }
  | { t: "sfx"; id: SfxId }
  | { t: "music"; theme: MusicTheme }
  | { t: "shake"; ms: number; intensity?: number }
  | { t: "zzz"; x: number; y: number; ms: number }
  | { t: "hearts"; x: number; y: number; n: number }
  | { t: "dream"; ms: number }
  | { t: "goto"; scene: string; data?: Record<string, unknown> };

export interface CutsceneInit {
  script: CSStep[];
  next: string;
  nextData?: Record<string, unknown>;
}

const W = 960, H = 540;

export class CutsceneScene extends Phaser.Scene {
  private script: CSStep[] = [];
  private idx = 0;
  private next = "title";
  private nextData: Record<string, unknown> = {};
  private actors = new Map<ActorId, Phaser.GameObjects.Image>();
  private propLayer!: Phaser.GameObjects.Container;
  private actorLayer!: Phaser.GameObjects.Container;
  private bgLayer!: Phaser.GameObjects.Container;
  private fxLayer!: Phaser.GameObjects.Container;
  private dlgLayer!: Phaser.GameObjects.Container;
  private waiting = false;
  private skipped = false;
  private tweensRunning = 0;
  private advanceHandler?: () => void;
  private typeTimer?: Phaser.Time.TimerEvent;

  constructor() { super("cutscene"); }

  init(data: CutsceneInit): void {
    this.script = data.script;
    this.next = data.next;
    this.nextData = data.nextData ?? {};
    this.idx = 0;
    this.skipped = false;
    this.waiting = false;
    this.actors.clear();
  }

  create(): void {
    this.bgLayer = this.add.container(0, 0);
    this.propLayer = this.add.container(0, 0);
    this.actorLayer = this.add.container(0, 0);
    this.fxLayer = this.add.container(0, 0);
    this.dlgLayer = this.add.container(0, 0).setDepth(100);
    this.cameras.main.setBackgroundColor("#292832");

    // advance input: click / tap / Space / Enter
    this.advanceHandler = () => this.advance();
    this.input.on("pointerdown", this.advanceHandler);
    this.input.keyboard?.on("keydown-SPACE", this.advanceHandler);
    this.input.keyboard?.on("keydown-ENTER", this.advanceHandler);

    // skip button
    const skip = this.add.text(W - 18, 14, "Saltar ▸", {
      fontFamily: "'Press Start 2P', monospace", fontSize: "11px", color: "#FFF9F4",
      backgroundColor: "#292832aa", padding: { x: 8, y: 6 },
    }).setOrigin(1, 0).setDepth(200).setInteractive({ useHandCursor: true });
    skip.on("pointerdown", (e: PointerEvent) => { e.stopPropagation(); this.skip(); });

    this.run();
  }

  /* Global advance — dialogue steps own their input; this is a safety no-op. */
  private advance(): void { /* handled per-dialogue */ }

  /* ---------------------------------------------------------------- */
  private run(): void {
    while (this.idx < this.script.length && !this.waiting && !this.skipped) {
      const step = this.script[this.idx++];
      this.exec(step);
    }
    if (this.idx >= this.script.length && !this.waiting && !this.skipped) this.finish();
  }

  private exec(step: CSStep): void {
    switch (step.t) {
      case "fade": {
        const dur = step.dur ?? 600;
        const cam = this.cameras.main;
        if (step.dir === "out") cam.fadeOut(dur, 41, 40, 50);
        else cam.fadeIn(dur, 41, 40, 50);
        this.wait(dur);
        break;
      }
      case "bg": {
        this.bgLayer.removeAll(true);
        const img = this.add.image(0, 0, step.key).setOrigin(0, 0);
        const s = Math.max(W / img.width, H / img.height);
        img.setScale(s);
        img.setPosition((W - img.width * s) / 2, (H - img.height * s) / 2);
        this.bgLayer.add(img);
        if (step.dark) this.bgLayer.add(this.add.rectangle(0, 0, W, H, 0x14121c, step.dark).setOrigin(0));
        break;
      }
      case "actor": {
        this.setActor(step.id, step.as, step.x, step.y, step.scale, step.flip, step.alpha, step.angle);
        break;
      }
      case "swap": {
        const a = this.actors.get(step.id);
        if (a) {
          const { x, y, scaleX, flipX } = a;
          a.setTexture(step.as);
          a.setPosition(x, y).setScale(scaleX, Math.abs(a.scaleY)).setFlipX(flipX);
        }
        break;
      }
      case "move": {
        const a = this.actors.get(step.id);
        if (a) {
          this.tweensRunning++;
          const to: Record<string, number> = {};
          if (step.x !== undefined) to.x = step.x;
          if (step.y !== undefined) to.y = step.y;
          if (step.dx !== undefined) to.x = a.x + step.dx;
          if (step.dy !== undefined) to.y = a.y + step.dy;
          if (step.scale !== undefined) { to.scaleX = step.scale * (a.flipX ? -1 : 1); to.scaleY = step.scale; }
          if (step.alpha !== undefined) to.alpha = step.alpha;
          if (step.angle !== undefined) to.angle = step.angle;
          this.tweens.add({
            targets: a, ...to, duration: step.dur, ease: step.ease ?? "Sine.easeInOut",
            onComplete: () => { this.tweensRunning--; this.waiting = false; this.run(); },
          });
          this.waiting = true;
        }
        break;
      }
      case "remove": {
        const a = this.actors.get(step.id);
        if (a) {
          this.actors.delete(step.id);
          if (step.fade) {
            this.tweensRunning++;
            this.tweens.add({ targets: a, alpha: 0, duration: 350, onComplete: () => { a.destroy(); this.tweensRunning--; this.waiting = false; this.run(); } });
            this.waiting = true;
          } else a.destroy();
        }
        break;
      }
      case "clearActors": {
        for (const [, a] of this.actors) a.destroy();
        this.actors.clear();
        break;
      }
      case "prop": this.addProp(step); break;
      case "clearProps": this.propLayer.removeAll(true); break;
      case "say": this.say(step.who, step.color, step.text); break;
      case "card": this.showCard(step); break;
      case "wait": this.wait(step.ms); break;
      case "sfx": audio.play(step.id); break;
      case "music": audio.startMusic(step.theme); break;
      case "shake": this.cameras.main.shake(step.ms, step.intensity ?? 0.01); break;
      case "zzz": this.spawnZzz(step.x, step.y, step.ms); break;
      case "hearts": this.burstHearts(step.x, step.y, step.n); break;
      case "dream": this.dream(step.ms); break;
      case "goto": this.go(step.scene, step.data); break;
    }
  }

  private wait(ms: number): void {
    this.waiting = true;
    this.time.delayedCall(ms, () => { if (!this.skipped) { this.waiting = false; this.run(); } });
  }

  private go(scene: string, data?: Record<string, unknown>): void {
    audio.stopMusic();
    this.cameras.main.fadeOut(400, 41, 40, 50);
    this.time.delayedCall(420, () => this.scene.start(scene, { ...(this.nextData ?? {}), ...(data ?? {}) }));
  }

  private finish(): void {
    this.go(this.next, this.nextData);
  }

  private skip(): void {
    if (this.skipped) return;
    this.skipped = true;
    this.typeTimer?.remove(false);
    this.tweens.killAll();
    this.go(this.next, this.nextData);
  }

  /* ---------------- actors ---------------- */
  private setActor(id: ActorId, tex: string, x: number, y: number, scale?: number, flip?: boolean, alpha?: number, angle?: number): void {
    this.actors.get(id)?.destroy();
    const img = this.add.image(x, y, tex).setOrigin(0.5, 1);
    const s = scale ?? 150 / img.height;
    img.setScale(s);
    if (flip) img.setFlipX(true);
    if (alpha !== undefined) img.setAlpha(alpha);
    if (angle !== undefined) img.setAngle(angle);
    this.actors.set(id, img);
    this.actorLayer.add(img);
  }

  /* ---------------- props (runtime pixel-art furniture) ---------------- */
  private addProp(p: Extract<CSStep, { t: "prop" }>): void {
    const layer = p.front ? this.fxLayer : this.propLayer;
    if (p.kind === "night") {
      layer.add(this.add.rectangle(0, 0, W, H, 0x1a1630, p.alpha ?? 0.45).setOrigin(0).setDepth(-5));
      return;
    }
    if (p.kind === "blanket") {
      const r = this.add.rectangle(p.x, p.y, p.w ?? 200, p.h ?? 60, p.color ?? 0xefb2c3, 1)
        .setStrokeStyle(4, 0xc96883).setAngle(p.angle ?? 0);
      layer.add(r);
      // plaid lines
      for (let i = -2; i <= 2; i++) layer.add(this.add.rectangle(p.x + i * 24, p.y, 6, (p.h ?? 60) - 8, 0xf8ede4, 0.5).setAngle(p.angle ?? 0));
      return;
    }
    if (p.kind === "paper") {
      const paper = this.add.rectangle(p.x, p.y, p.w ?? 118, p.h ?? 66, 0xf8ede4).setStrokeStyle(2, 0xbba99c).setAngle(-8);
      const note = this.add.text(p.x, p.y, "ME SECUESTRARON\nAYUDA, FUERON...", { fontFamily: "monospace", fontSize: "8px", color: "#514454", align: "center", fontStyle: "bold" }).setOrigin(.5).setAngle(-8);
      layer.add([paper, note]);
      return;
    }
    if (p.kind === "pillow") {
      layer.add(this.add.rectangle(p.x, p.y, p.w ?? 60, p.h ?? 30, 0xfff9f4).setStrokeStyle(3, 0xd8c8bd));
      return;
    }
    if (p.kind === "door") {
      const d = this.add.rectangle(p.x, p.y, p.w ?? 60, p.h ?? 120, p.color ?? 0x6b4632)
        .setStrokeStyle(4, 0x4a2f22).setOrigin(0.5, 1);
      const knob = this.add.circle(p.x + (p.w ?? 60) / 2 - 10, p.y - (p.h ?? 120) / 2, 4, 0xd9b24a);
      layer.add([d, knob]);
      return;
    }
    if (p.kind === "pawprint") {
      const g = this.add.graphics();
      g.fillStyle(p.color ?? 0x765444, p.alpha ?? 0.9);
      g.fillCircle(p.x, p.y, 7);
      g.fillCircle(p.x - 8, p.y - 9, 3.4); g.fillCircle(p.x, p.y - 12, 3.4); g.fillCircle(p.x + 8, p.y - 9, 3.4);
      layer.add(g);
      return;
    }
    if (p.kind === "circle") {
      layer.add(this.add.circle(p.x, p.y, p.w ?? 40, p.color ?? 0xf8ede4, p.alpha ?? 1));
      return;
    }
  }

  /* ---------------- dialogue ---------------- */
  private say(who: string, color: string, text: string): void {
    this.waiting = true;
    const dlg = this.dlgLayer;
    dlg.removeAll(true);

    const boxH = 108;
    const box = this.add.rectangle(W / 2, H - boxH / 2 - 14, W - 48, boxH, 0x292832, 0.96)
      .setStrokeStyle(3, 0xc96883);
    dlg.add(box);
    // name tag
    const tag = this.add.text(52, H - boxH - 8, who, {
      fontFamily: "'Press Start 2P', monospace", fontSize: "12px", color: "#FFF9F4",
      backgroundColor: color, padding: { x: 10, y: 6 },
    }).setOrigin(0, 1);
    dlg.add(tag);
    const txt = this.add.text(64, H - boxH + 16, "", {
      fontFamily: "'Press Start 2P', monospace", fontSize: "13px", color: "#FFF9F4",
      lineSpacing: 8, wordWrap: { width: W - 128 },
    });
    dlg.add(txt);
    const hint = this.add.text(W - 60, H - 40, "▼", { fontFamily: "'Press Start 2P', monospace", fontSize: "13px", color: "#EFB2C3" })
      .setOrigin(0.5).setAlpha(0);
    dlg.add(hint);
    this.tweens.add({ targets: hint, alpha: { from: 0, to: 1 }, duration: 500, yoyo: true, repeat: -1 });

    // typewriter
    let i = 0;
    let done = false;
    const full = text;
    this.typeTimer = this.time.addEvent({
      delay: 26, loop: true, callback: () => {
        i++;
        txt.setText(full.slice(0, i));
        if (i % 2 === 0) audio.play("blip");
        if (i >= full.length) { done = true; this.typeTimer?.remove(false); }
      },
    });

    // first advance: complete text; second: continue
    const onAdvance = () => {
      if (!done) {
        this.typeTimer?.remove(false);
        txt.setText(full);
        done = true;
        return;
      }
      cleanup();
      this.waiting = false;
      this.run();
    };
    const cleanup = () => {
      this.input.off("pointerdown", onAdvance);
      this.input.keyboard?.off("keydown-SPACE", onAdvance);
      this.input.keyboard?.off("keydown-ENTER", onAdvance);
      dlg.removeAll(true);
    };
    this.input.on("pointerdown", onAdvance);
    this.input.keyboard?.on("keydown-SPACE", onAdvance);
    this.input.keyboard?.on("keydown-ENTER", onAdvance);
  }

  private showCard(step: Extract<CSStep, { t: "card" }>): void {
    const dur = step.dur ?? 2200;
    this.waiting = true;
    const c = this.add.container(W / 2, H / 2).setDepth(150);
    c.add(this.add.rectangle(0, 0, W, 130, 0x292832, 0.92));
    c.add(this.add.rectangle(0, 0, W, 130, 0x000000, 0).setStrokeStyle(0, 0));
    const lines = step.text.split("\n");
    lines.forEach((ln, i) => {
      c.add(this.add.text(0, (i - (lines.length - 1) / 2) * 34, ln, {
        fontFamily: "'Press Start 2P', monospace", fontSize: "24px", color: "#EFB2C3", align: "center",
      }).setOrigin(0.5));
    });
    if (step.sub) c.add(this.add.text(0, 52, step.sub, { fontFamily: "'Press Start 2P', monospace", fontSize: "11px", color: "#A8B69B" }).setOrigin(0.5));
    c.setAlpha(0);
    this.tweens.add({ targets: c, alpha: 1, duration: 260, ease: "Sine.easeOut" });
    this.time.delayedCall(dur, () => {
      this.tweens.add({
        targets: c, alpha: 0, duration: 300, onComplete: () => { c.destroy(); if (!this.skipped) { this.waiting = false; this.run(); } },
      });
    });
  }

  /* ---------------- fx ---------------- */
  private spawnZzz(x: number, y: number, ms: number): void {
    const end = this.time.now + ms;
    const tick = () => {
      if (this.time.now > end || this.skipped) return;
      const z = this.add.image(x + Phaser.Math.Between(-6, 6), y, "zzz").setScale(0.6).setAlpha(0.9);
      this.fxLayer.add(z);
      this.tweens.add({
        targets: z, y: y - 90, x: z.x + 30, scale: 1.1, alpha: 0, duration: 2200, ease: "Sine.easeOut",
        onComplete: () => z.destroy(),
      });
      this.time.delayedCall(700, tick);
    };
    tick();
  }

  private burstHearts(x: number, y: number, n: number): void {
    for (let i = 0; i < n; i++) {
      const h = this.add.image(x + Phaser.Math.Between(-40, 40), y + Phaser.Math.Between(-10, 10), "heart")
        .setScale(Phaser.Math.FloatBetween(0.5, 1.1));
      this.fxLayer.add(h);
      this.tweens.add({
        targets: h, y: h.y - Phaser.Math.Between(70, 140), x: h.x + Phaser.Math.Between(-30, 30),
        alpha: 0, scale: h.scale * 0.4, angle: Phaser.Math.Between(-40, 40),
        duration: Phaser.Math.Between(900, 1600), delay: i * 90, ease: "Sine.easeOut",
        onComplete: () => h.destroy(),
      });
    }
  }

  private dream(ms: number): void {
    const end = this.time.now + ms;
    const tick = () => {
      if (this.time.now > end || this.skipped) return;
      const key = Math.random() < 0.5 ? "bone" : "heart";
      const s = this.add.image(Phaser.Math.Between(120, W - 120), H + 30, key)
        .setScale(key === "bone" ? 0.8 : 0.6).setAlpha(0.85);
      this.fxLayer.add(s);
      this.tweens.add({
        targets: s, y: -60, x: s.x + Phaser.Math.Between(-50, 50), angle: Phaser.Math.Between(-60, 60),
        duration: Phaser.Math.Between(2600, 4200), ease: "Sine.easeInOut", onComplete: () => s.destroy(),
      });
      this.time.delayedCall(420, tick);
    };
    tick();
  }

  shutdown(): void {
    this.typeTimer?.remove(false);
    this.actors.clear();
  }
}
