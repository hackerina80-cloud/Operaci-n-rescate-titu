/**
 * title.ts — Title screen («Operación: Rescate de Titu») and the final
 * anniversary victory card.
 */
import Phaser from "phaser";
import { audio } from "./audio";
import { ESCENA_1, ESCENA_2, ESCENA_3, ESCENA_4, ESCENA_5 } from "./data";

const W = 960, H = 540;
const FONT = "'Press Start 2P', monospace";

function introChain(): Record<string, unknown> {
  return {
    script: ESCENA_1,
    next: "cutscene",
    nextData: {
      script: ESCENA_2,
      next: "cutscene",
      nextData: {
        script: ESCENA_3,
        next: "cutscene",
        nextData: {
          script: ESCENA_4,
          next: "cutscene",
          nextData: { script: ESCENA_5, next: "level", nextData: { level: 0 } },
        },
      },
    },
  };
}

export class TitleScene extends Phaser.Scene {
  constructor() { super("title"); }

  create(): void {
    this.cameras.main.setBackgroundColor("#292832");
    const bg = this.add.image(0, 0, "bg-tower").setOrigin(0, 0);
    const s = Math.max(W / bg.width, H / bg.height);
    bg.setScale(s).setPosition((W - bg.width * s) / 2, (H - bg.height * s) / 2);
    this.add.rectangle(0, 0, W, H, 0x1a1630, 0.35).setOrigin(0);
    // soft vignette
    const vg = this.add.graphics();
    vg.fillGradientStyle(0x14121c, 0x14121c, 0x14121c, 0x14121c, 0.85, 0.85, 0, 0);
    vg.fillRect(0, H - 140, W, 140);
    vg.fillRect(0, 0, W, 70);

    audio.startMusic("title");

    // logo
    this.add.text(W / 2, 96, "OPERACIÓN", { fontFamily: FONT, fontSize: "18px", color: "#F8EDE4" }).setOrigin(0.5);
    const t1 = this.add.text(W / 2, 150, "RESCATE", { fontFamily: FONT, fontSize: "46px", color: "#FFF9F4" }).setOrigin(0.5);
    const t2 = this.add.text(W / 2, 208, "DE TITU", { fontFamily: FONT, fontSize: "46px", color: "#EFB2C3" }).setOrigin(0.5);
    [t1, t2].forEach((t, i) => {
      this.tweens.add({ targets: t, y: t.y - 6, duration: 1400 + i * 200, yoyo: true, repeat: -1, ease: "Sine.easeInOut" });
    });
    this.add.image(W / 2 + 250, 120, "heart").setScale(1.2);
    this.add.image(W / 2 - 250, 120, "heart").setScale(1.2).setFlipX(true);

    // cast
    this.add.image(200, 500, "lola").setScale(0.6);
    this.add.image(320, 500, "booster").setScale(0.66);
    this.add.image(640, 500, "agus-idle").setScale(0.42);
    this.add.image(770, 500, "titu-idle").setScale(0.42);

    // buttons
    const mkBtn = (y: number, label: string, cb: () => void, primary = false) => {
      const b = this.add.container(W / 2, y).setDepth(5);
      const r = this.add.rectangle(0, 0, 380, 52, primary ? 0xc96883 : 0x292832)
        .setStrokeStyle(3, primary ? 0xefb2c3 : 0x765444);
      const t = this.add.text(0, 0, label, { fontFamily: FONT, fontSize: "14px", color: "#FFF9F4" }).setOrigin(0.5);
      b.add([r, t]);
      b.setSize(380, 52);
      b.setInteractive({ useHandCursor: true })
        .on("pointerover", () => r.setFillStyle(primary ? 0xdf7d99 : 0x3a3347))
        .on("pointerout", () => r.setFillStyle(primary ? 0xc96883 : 0x292832))
        .on("pointerdown", () => { audio.play("pop"); cb(); });
      this.tweens.add({ targets: b, scale: { from: 1, to: 1.03 }, duration: 800, yoyo: true, repeat: -1, ease: "Sine.easeInOut" });
      return b;
    };

    let progress = 0;
    try { progress = parseInt(localStorage.getItem("rescate-titu.progress") ?? "0", 10); } catch { progress = 0; }

    mkBtn(300, "▶  COMENZAR AVENTURA", () => {
      try { localStorage.setItem("rescate-titu.progress", "0"); } catch { /* ignore */ }
      this.scene.start("cutscene", introChain());
    }, true);
    if (progress > 0) {
      mkBtn(366, `CONTINUAR · NIVEL ${Math.min(progress + 1, 3)}`, () => this.scene.start("level", { level: Math.min(progress, 2) }));
    }
    mkBtn(progress > 0 ? 432 : 366, audio.muted ? "SONIDO: OFF" : "SONIDO: ON", () => {
      audio.toggleMuted();
      this.scene.restart();
    });

    this.add.text(W / 2, H - 46, "← → moverse · ESPACIO saltar · cruzá la calle con las flechas", {
      fontFamily: FONT, fontSize: "9px", color: "#A8B69B", align: "center",
    }).setOrigin(0.5);
    this.add.text(W / 2, H - 22, "Hecho con mucho amor · 24 · 12 · 2026", {
      fontFamily: FONT, fontSize: "9px", color: "#765444",
    }).setOrigin(0.5);

    // floating hearts
    for (let i = 0; i < 7; i++) {
      const h = this.add.image(Phaser.Math.Between(40, W - 40), Phaser.Math.Between(260, H - 60), "heart")
        .setScale(Phaser.Math.FloatBetween(0.4, 0.9)).setAlpha(0.5);
      this.tweens.add({
        targets: h, y: h.y - Phaser.Math.Between(30, 80), x: h.x + Phaser.Math.Between(-20, 20),
        duration: Phaser.Math.Between(2200, 4200), yoyo: true, repeat: -1, ease: "Sine.easeInOut",
      });
    }

    const startKey = () => {
      this.input.keyboard?.off("keydown-SPACE", startKey);
      this.input.keyboard?.off("keydown-ENTER", startKey);
      audio.play("pop");
      this.scene.start("cutscene", introChain());
    };
    this.input.keyboard?.on("keydown-SPACE", startKey);
    this.input.keyboard?.on("keydown-ENTER", startKey);

    this.cameras.main.fadeIn(700, 41, 40, 50);
  }

  update(): void {
    (window as unknown as { __GAME_READY__?: boolean }).__GAME_READY__ = true;
  }
}

export class VictoryScene extends Phaser.Scene {
  constructor() { super("victory"); }

  create(): void {
    this.cameras.main.setBackgroundColor("#292832");
    const bg = this.add.image(0, 0, "bg-tower-room").setOrigin(0, 0);
    const s = Math.max(W / bg.width, H / bg.height);
    bg.setScale(s).setPosition((W - bg.width * s) / 2, (H - bg.height * s) / 2);
    this.add.rectangle(0, 0, W, H, 0x1a1630, 0.5).setOrigin(0);
    audio.startMusic("ending");

    try { localStorage.setItem("rescate-titu.progress", "2"); } catch { /* ignore */ }

    const panel = this.add.container(W / 2, H / 2).setAlpha(0);
    panel.add(this.add.rectangle(0, 0, W - 140, 440, 0x292832, 0.94).setStrokeStyle(4, 0xc96883));
    panel.add(this.add.text(0, -158, "★ MISIÓN CUMPLIDA ★", { fontFamily: FONT, fontSize: "22px", color: "#EFB2C3" }).setOrigin(0.5));
    panel.add(this.add.text(0, -112, "A veces el amor no se divide,\nse multiplica", {
      fontFamily: FONT, fontSize: "12px", color: "#A8B69B", align: "center", lineSpacing: 10,
    }).setOrigin(0.5));
    panel.add(this.add.text(0, -28, "NUESTRO PRIMER AÑO JUNTOS", { fontFamily: FONT, fontSize: "13px", color: "#EFB2C3" }).setOrigin(0.5));
    panel.add(this.add.text(0, 22, "Un año de aventuras, risas, amor y muchísimos\nmomentos compartidos. Y esto es solamente\nel comienzo de nuestra historia.", { fontFamily: FONT, fontSize: "9px", color: "#FFF9F4", align: "center", lineSpacing: 6 }).setOrigin(0.5));
    panel.add(this.add.text(0, 82, "Feliz primer aniversario, mi amor", { fontFamily: FONT, fontSize: "12px", color: "#FFF9F4" }).setOrigin(0.5));
    panel.add(this.add.image(225, 82, "heart").setScale(0.8));
    panel.add(this.add.text(0, 124, "24 · 12 · 2026", { fontFamily: FONT, fontSize: "13px", color: "#EFB2C3" }).setOrigin(0.5));
    panel.add(this.add.text(0, 154, "Agustín ♥ Titu · Lola · Booster", { fontFamily: FONT, fontSize: "10px", color: "#765444" }).setOrigin(0.5));

    const again = this.add.container(0, 190);
    const r = this.add.rectangle(0, 0, 340, 48, 0xc96883).setStrokeStyle(3, 0xefb2c3);
    const t = this.add.text(0, 0, "VOLVER A JUGAR", { fontFamily: FONT, fontSize: "13px", color: "#FFF9F4" }).setOrigin(0.5);
    again.add([r, t]);
    again.setSize(340, 48);
    again.setInteractive({ useHandCursor: true })
      .on("pointerover", () => r.setFillStyle(0xdf7d99))
      .on("pointerout", () => r.setFillStyle(0xc96883))
      .on("pointerdown", () => { audio.play("pop"); this.scene.start("title"); });
    panel.add(again);

    this.tweens.add({ targets: panel, alpha: 1, duration: 900, ease: "Sine.easeOut" });
    audio.play("fanfare");

    // heart rain
    for (let i = 0; i < 16; i++) {
      const h = this.add.image(Phaser.Math.Between(30, W - 30), -30, "heart").setScale(Phaser.Math.FloatBetween(0.5, 1.1));
      this.tweens.add({
        targets: h, y: H + 40, x: h.x + Phaser.Math.Between(-40, 40), angle: Phaser.Math.Between(-90, 90),
        duration: Phaser.Math.Between(2600, 5200), delay: i * 260, repeat: -1, ease: "Sine.easeIn",
      });
    }
    this.cameras.main.fadeIn(800, 41, 40, 50);
  }
}
