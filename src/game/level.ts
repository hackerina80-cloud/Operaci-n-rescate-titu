/**
 * level.ts — the platformer scene: Agustín's mission through Lola's forest,
 * Booster's garden, the mountain road and the final tower rescue.
 * Physics: Phaser Arcade. Hazards, moving/unstable platforms, pickups, keys,
 * the riddle, checkpoints, HUD, pause, touch controls and dialogue overlays.
 *
 * VERSIÓN CORREGIDA:
 *  - Gravedad explícita y cuerpos coherentes (el personaje ya no flota).
 *  - El borde inferior del mundo ya no es un suelo invisible: se cae y se muere.
 *  - Hitbox estable del jugador (sin updateFromGameObject que la pisaba).
 *  - Máquina de estados de animación con histéresis (sin parpadeo/temblor).
 *  - Nivel 1: teclado + táctil + clic-para-caminar coexisten sin conflictos.
 *  - Multitouch real con liberación segura de botones (blur/pointerupoutside).
 *  - Doble salto con buffer + coyote, reseteado en init().
 *  - Álbum con siluetas, estado reseteado, disponible siempre.
 *  - Plataformas inestables con timers de escena (respetan pausa/reinicio).
 *  - Pelotas con patrol x0/x1 (ya no se escapan).
 *  - gameOver/reinicio limpio: física, controles y animaciones se restablecen.
 */
import Phaser from "phaser";
import { audio, type MusicTheme } from "./audio";
import { LEVELS, FINAL_RESCATE } from "./data";

const W = 960, H = 540;
const GRAVITY_Y = 1000;
const SPEED = 235;
const JUMP_V = -460;

export interface PlatformDef {
  x: number; y: number; w: number; h: number;
  kind?: "static" | "move" | "unstable";
  move?: { dx: number; dy: number; dur: number };
}
export type HazardDef =
  | { type: "bramble"; x: number; y: number; w?: number; hidden?: boolean }
  | { type: "poop"; x: number; y: number; w?: number }
  | { type: "log"; x: number; topY: number; trigger: number }
  | { type: "bone"; x: number; topY: number; trigger: number }
  | { type: "ball"; x0: number; x1: number; y: number };
export interface PickupDef {
  type: "bone" | "heart" | "key";
  x: number; y: number;
  lockedByRiddle?: boolean;
  isFinal?: boolean;
}
export interface LevelDef {
  name: string;
  objective: string;
  gotMessage: string;
  bg: string;
  music: MusicTheme;
  width: number;
  interior?: boolean;
  start: [number, number];
  grounds: [number, number, number][];
  platforms: PlatformDef[];
  hazards: HazardDef[];
  fakes: { x: number; y: number }[];
  pickups: PickupDef[];
  checkpoints: { x: number; y: number }[];
  keysNeeded?: number;
  riddle?: {
    x: number;
    question: string;
    answers: { label: string; x: number; y: number; correct: boolean }[];
  };
  goal: { kind: "ribbon" | "key" | "gate" | "finaldoor"; x: number; y: number };
  introDialogue?: { who: string; color: string; text: string }[];
}

const FONT = "'Press Start 2P', monospace";

export class LevelScene extends Phaser.Scene {
  private def!: LevelDef;
  private levelIndex = 0;
  private player!: Phaser.Physics.Arcade.Sprite;
  private platforms!: Phaser.Physics.Arcade.StaticGroup;
  private movers: Phaser.Physics.Arcade.Image[] = [];
  private unsta: { img: Phaser.Physics.Arcade.Image; timerEvent?: Phaser.Time.TimerEvent; falling: boolean; homeX: number; homeY: number }[] = [];
  private balls: Phaser.Physics.Arcade.Image[] = [];
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private keys!: Record<string, Phaser.Input.Keyboard.Key>;
  private respawn: [number, number] = [0, 0];
  private lives = 3;
  private maxLives = 4;
  private huesitos = 0;
  private keysCount = 0;
  private hasFinalKey = false;
  private invulnUntil = 0;
  private coyoteUntil = 0;
  private jumpsUsed = 0;
  private jumpBufferUntil = 0;
  private facing = 1;
  private hud!: Phaser.GameObjects.Container;
  private heartsImgs: Phaser.GameObjects.Image[] = [];
  private bonesText!: Phaser.GameObjects.Text;
  private keysIcons: Phaser.GameObjects.Image[] = [];
  private paused = false;
  private dead = false;
  private finished = false;
  private touch = { left: false, right: false, jump: false, jumpPressed: false };
  private albumOpen = false;
  private albumOverlay?: Phaser.GameObjects.Container;
  private walkTargetX: number | null = null;
  private cluesFound = 0;
  private playerPose = "agus-idle";
  private poseSince = 0;
  private hurtPoseUntil = 0;
  private riddleSolved = false;
  private dialogueActive = false;
  private goalZone!: Phaser.GameObjects.Zone;
  private gateOpen = false;
  private gateHintAt = 0;
  private walkHandler?: (pointer: Phaser.Input.Pointer) => void;
  private blurHandler?: () => void;

  constructor() { super("level"); }

  private worldH(): number { return this.levelIndex === 2 ? 1200 : 620; }
  private fallY(): number { return this.levelIndex === 2 ? 1250 : 600; }

  init(data: { level?: number }): void {
    this.levelIndex = data.level ?? 0;
    this.def = LEVELS[this.levelIndex];
    // FULL RESET: nada de estado trabado entre reinicios.
    this.lives = 3;
    this.huesitos = 0;
    this.keysCount = 0;
    this.hasFinalKey = false;
    this.riddleSolved = false;
    this.dead = false;
    this.finished = false;
    this.paused = false;
    this.dialogueActive = false;
    this.gateOpen = false;
    this.gateHintAt = 0;
    this.movers = [];
    this.unsta = [];
    this.balls = [];
    this.touch = { left: false, right: false, jump: false, jumpPressed: false };
    this.playerPose = "";
    this.poseSince = 0;
    this.hurtPoseUntil = 0;
    this.invulnUntil = 0;
    this.coyoteUntil = 0;
    this.jumpsUsed = 0;
    this.jumpBufferUntil = 0;
    this.facing = 1;
    this.albumOpen = false;
    this.albumOverlay = undefined;
    this.walkTargetX = null;
    this.cluesFound = 0;
    this.walkHandler = undefined;
    this.blurHandler = undefined;
  }

  create(): void {
    const def = this.def;
    this.respawn = [def.start[0], def.start[1]];
    this.cameras.main.setBackgroundColor("#292832");
    this.cameras.main.fadeIn(500, 41, 40, 50);

    // background (fixed to camera)
    const bg = this.add.image(0, 0, def.bg).setOrigin(0, 0).setScrollFactor(0);
    const s = Math.max(W / bg.width, H / bg.height);
    bg.setScale(s).setPosition((W - bg.width * s) / 2, (H - bg.height * s) / 2);

    audio.startMusic(def.music);

    // Gravedad explícita: el mundo ya no depende de la config de boot.
    this.physics.world.gravity.y = GRAVITY_Y;

    /* ---------------- platforms ---------------- */
    this.platforms = this.physics.add.staticGroup();
    const worldH = this.worldH();
    const groundTex = def.interior ? "ground-wood" : this.levelIndex === 2 ? "ground-stone" : "ground-grass";
    for (const [x, y, w] of def.grounds) {
      // El suelo llega siempre al borde inferior del mundo (sin bordes flotantes).
      const h = worldH - y;
      const img = this.platforms.create(x + w / 2, y + h / 2, groundTex) as Phaser.Physics.Arcade.Image;
      img.setDisplaySize(w, h).setOrigin(0.5).refreshBody();
    }
    const platTex = def.interior ? "plat-wood" : this.levelIndex === 2 ? "plat-stone" : "plat-wood";
    for (const p of def.platforms) this.addPlatform(p, platTex);

    /* ---------------- player ---------------- */
    this.physics.world.setBounds(0, 0, def.width, worldH);
    this.player = this.physics.add.sprite(def.start[0], def.start[1], "agus-idle");
    this.setPlayerPose("agus-idle");
    // Colisión SOLO laterales/superior: abajo se cae y se pierde la vida
    // (antes el borde inferior del mundo era un suelo invisible).
    this.physics.world.setBoundsCollision(true, true, true, false);
this.player.setCollideWorldBounds(true);
    this.player.setMaxVelocity(320, 900);
    this.player.setDragX(1800);
    this.player.setDepth(10);
    this.physics.add.collider(this.player, this.platforms);
    for (const m of this.movers) this.physics.add.collider(this.player, m);
    for (const u of this.unsta) {
      this.physics.add.collider(this.player, u.img, () => this.onUnstableStand(u));
    }

    if (this.levelIndex === 0) {
      this.add.image(1035, 432, "lola").setScale(0.34).setDepth(6);
      this.add.image(1110, 434, "booster").setScale(0.36).setDepth(6);
    }

    /* ---------------- hazards / pickups / clues ---------------- */
    for (const hz of def.hazards) this.addHazard(hz);
    for (const p of def.pickups) this.addPickup(p);
    if (this.levelIndex === 0) this.buildClues();

    /* ---------------- fake footprints ---------------- */
    for (const f of def.fakes) {
      const paw = this.add.image(f.x, f.y, "paw").setScale(0.9).setAlpha(0.75);
      const zone = this.add.zone(f.x, f.y, 60, 40);
      this.physics.add.existing(zone, true);
      this.physics.add.overlap(this.player, zone, () => {
        if (this.dead || this.finished) return;
        zone.destroy(); paw.destroy();
        audio.play("bark");
        this.popup("¡Huella falsa!\nLola quiere confundirte...", "#EFB2C3");
      });
    }

    /* ---------------- checkpoints ---------------- */
    for (const c of def.checkpoints) {
      const flag = this.add.image(c.x, c.y - 30, "flag").setScale(0.9);
      const zone = this.add.zone(c.x, c.y - 20, 50, 80);
      this.physics.add.existing(zone, true);
      this.physics.add.overlap(this.player, zone, () => {
        if (this.dead || this.finished) return;
        if (this.respawn[0] !== c.x) {
          this.respawn = [c.x, c.y - 40];
          audio.play("checkpoint");
          this.popup("¡Punto de control!", "#A8B69B");
          flag.setTexture("flag-on");
        }
        zone.destroy();
      });
    }

    /* ---------------- riddle / goal ---------------- */
    if (def.riddle) this.buildRiddle(def.riddle);
    this.buildGoal();

    /* ---------------- camera + input ---------------- */
    this.cameras.main.setBounds(0, 0, def.width, worldH);
    if (this.levelIndex === 2) {
      this.add.image(480, 82, "titu-idle").setScale(0.42).setDepth(8);
      this.add.image(350, 115, "lola").setScale(0.27).setDepth(8);
      this.add.image(610, 115, "booster").setScale(0.29).setDepth(8);
    }
    this.cameras.main.startFollow(this.player, true, 0.12, 0.12);
    this.cameras.main.setDeadzone(120, 80);

    this.cursors = this.input.keyboard!.createCursorKeys();
    this.keys = this.input.keyboard!.addKeys("A,D,W,SPACE,ESC,M,P") as Record<string, Phaser.Input.Keyboard.Key>;
    this.input.keyboard!.addCapture(["SPACE", "UP", "DOWN", "LEFT", "RIGHT", "W", "A", "S", "D"]);

    this.input.keyboard!.on("keydown-ESC", () => this.togglePause());
    this.input.keyboard!.on("keydown-P", () => this.togglePause());
    this.input.keyboard!.on("keydown-M", () => { audio.toggleMuted(); this.refreshMuteIcon(); });

    // Clic para caminar (solo nivel 1, solo mouse, nunca sobre UI interactiva).
    if (this.levelIndex === 0) {
      this.walkHandler = (pointer: Phaser.Input.Pointer) => {
        if (this.dialogueActive || this.paused || this.dead || this.finished) return;
        if (pointer.wasTouch) return; // el táctil usa los botones
        if (this.input.hitTestPointer(pointer).length > 0) return; // botón/álbum/etc.
        const point = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
        this.walkTargetX = Phaser.Math.Clamp(point.x, 30, this.def.width - 30);
      };
      this.input.on("pointerdown", this.walkHandler);
    }

    this.buildHUD();
    this.buildTouchControls();
    this.levelBanner();

    if (def.introDialogue && !this.registry.get("introDone" + this.levelIndex)) {
      this.registry.set("introDone" + this.levelIndex, true);
      this.playDialogue(def.introDialogue, () => undefined);
    }

    // progress persistence
    try {
      const prev = parseInt(localStorage.getItem("rescate-titu.progress") ?? "0", 10);
      if (this.levelIndex > prev) localStorage.setItem("rescate-titu.progress", String(this.levelIndex));
    } catch { /* storage blocked */ }

    // Limpieza real al apagar la escena (antes se REGISTRABA de nuevo el
    // pointerdown en vez de quitarlo: listeners duplicados en cada reinicio).
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      if (this.walkHandler) this.input.off("pointerdown", this.walkHandler);
      if (this.blurHandler) window.removeEventListener("blur", this.blurHandler);
      this.touch.left = this.touch.right = this.touch.jump = this.touch.jumpPressed = false;
      this.albumOpen = false;
      this.albumOverlay = undefined;
      LevelCleanup.leave();
    });
  }

  /* ================================================================== */
  private addPlatform(p: PlatformDef, tex: string): void {
    if (p.kind === "move" && p.move) {
      const img = this.physics.add.image(p.x + p.w / 2, p.y + p.h / 2, tex)
        .setDisplaySize(p.w, p.h);
      img.setImmovable(true);
      img.body!.setAllowGravity(false);
      this.movers.push(img);
      this.tweens.add({
        targets: img, x: img.x + p.move.dx, y: img.y + p.move.dy,
        duration: p.move.dur, yoyo: true, repeat: -1, ease: "Sine.easeInOut",
      });
    } else if (p.kind === "unstable") {
      const img = this.physics.add.image(p.x + p.w / 2, p.y + p.h / 2, tex)
        .setDisplaySize(p.w, p.h);
      img.setImmovable(true);
      img.body!.setAllowGravity(false);
      this.unsta.push({ img, falling: false, homeX: img.x, homeY: img.y });
    } else {
      const img = this.platforms.create(p.x + p.w / 2, p.y + p.h / 2, tex) as Phaser.Physics.Arcade.Image;
      img.setDisplaySize(p.w, p.h).refreshBody();
    }
  }

  private onUnstableStand(u: { img: Phaser.Physics.Arcade.Image; timerEvent?: Phaser.Time.TimerEvent; falling: boolean; homeX: number; homeY: number }): void {
    if (u.falling || u.timerEvent !== undefined) return;
    if (!this.player.body!.touching.down) return;
    // Timer de ESCENA (no window.setTimeout): respeta pausa y muere con la escena.
    u.timerEvent = this.time.delayedCall(550, () => {
      u.falling = true;
      audio.play("thud");
      this.tweens.add({
        targets: u.img, y: u.img.y + 420, duration: 900, ease: "Quad.easeIn",
        onComplete: () => {
          u.img.disableBody(true, true);
          this.time.delayedCall(2400, () => {
            u.img.enableBody(false, u.homeX, u.homeY, true, true);
            u.img.setImmovable(true);
            (u.img.body as Phaser.Physics.Arcade.Body).setAllowGravity(false);
            u.falling = false; u.timerEvent = undefined;
          });
        },
      });
    });
  }

  /* ================================================================== */
  private buildClues(): void {
    const clues = [
      { x: 420, key: "clue-mouse" },
      { x: 780, key: "clue-tennis" },
      { x: 1120, key: "clue-necklace" },
      { x: 1500, key: "clue-ice" },
      { x: 1850, key: "clue-curls" },
    ];
    for (const clue of clues) {
      const item = this.add.image(clue.x, 430, clue.key).setScale(1).setDepth(7);
      this.physics.add.existing(item, true);
      this.physics.add.overlap(this.player, item, () => {
        if (!item.active || this.dead || this.finished) return;
        item.destroy();
        this.cluesFound++;
        audio.play("pickup");
        this.popup(`¡Encontraste una pista! (${this.cluesFound}/5)`, "#F5D66B");
      });
    }
  }

  /* ================================================================== */
  private addHazard(hz: HazardDef): void {
    if (hz.type === "poop") {
      const w = hz.w ?? 58;
      const poop = this.physics.add.image(hz.x, hz.y - 15, "poop").setDepth(7).setScale(1.05);
      poop.body!.setAllowGravity(false);
      const zone = this.add.zone(hz.x, hz.y - 15, w, 34);
      this.physics.add.existing(zone, true);
      this.physics.add.overlap(this.player, zone, () => {
        if (this.dead || this.finished) return;
        this.dead = true;
        this.player.setVelocity(0, 0).setTint(0x8f6548).setTexture("agus-cry");
        audio.play("hurt");
        this.popup("¡NOOOOO! ¡QUÉ ASCO!", "#EFB2C3", false, 1100);
        this.cameras.main.shake(220, 0.01);
        this.time.delayedCall(1350, () => this.scene.restart({ level: this.levelIndex }));
      });
      return;
    }
    if (hz.type === "bramble") {
      const w = hz.w ?? 70;
      const dmgZone = () => {
        const z = this.add.zone(hz.x, hz.y - 16, w, 42);
        this.physics.add.existing(z, true);
        this.physics.add.overlap(this.player, z, () => this.hurt(1));
      };
      if (hz.hidden) {
        const bush = this.add.image(hz.x, hz.y - 14, "bush").setScale(1.1);
        const zone = this.add.zone(hz.x, hz.y - 20, w + 60, 60);
        this.physics.add.existing(zone, true);
        this.physics.add.overlap(this.player, zone, () => {
          if (this.dead || this.finished) return;
          zone.destroy();
          audio.play("pop");
          bush.setTexture("bramble");
          this.cameras.main.shake(150, 0.004);
          dmgZone();
        });
      } else {
        this.add.image(hz.x, hz.y - 12, "bramble");
        dmgZone();
      }
      return;
    }
    if (hz.type === "log" || hz.type === "bone") {
      const tex = hz.type === "log" ? "log" : "bone-big";
      const sp = this.physics.add.image(hz.x, hz.topY, tex);
      sp.setVisible(false);
      sp.body!.setAllowGravity(false);
      sp.setActive(false);
      const activate = () => {
        if (sp.active || this.dead || this.finished) return;
        sp.setActive(true).setVisible(true);
        sp.body!.setAllowGravity(true);
        sp.setVelocityY(30);
        audio.play("thud");
      };
      const triggerZone = this.add.zone(hz.x, hz.topY + 300, hz.trigger * 2, 900);
      this.physics.add.existing(triggerZone, true);
      this.physics.add.overlap(this.player, triggerZone, activate);
      this.physics.add.overlap(this.player, sp, () => this.hurt(1));
      this.physics.add.collider(sp, this.platforms, () => {
        audio.play("thud");
        this.burst(sp.x, sp.y, "sparkle", 6);
        sp.disableBody(true, true);
        this.time.delayedCall(2200, () => {
          sp.enableBody(true, hz.x, hz.topY, false, true);
          sp.body!.setAllowGravity(false);
          sp.setVelocity(0, 0);
          sp.setActive(false);
        });
      });
      return;
    }
    if (hz.type === "ball") {
      const sp = this.physics.add.image((hz.x0 + hz.x1) / 2, hz.y - 20, "ball");
      sp.setCollideWorldBounds(false);
      sp.setVelocityX(130);
      sp.setBounce(0);
      sp.body!.setAllowGravity(false);
      this.physics.add.collider(sp, this.platforms);
      sp.setData("x0", hz.x0); sp.setData("x1", hz.x1);
      this.balls.push(sp); // patrol corregido en update()
      this.physics.add.overlap(this.player, sp, () => this.hurt(1));
    }
  }

  /* ================================================================== */
  private addPickup(p: PickupDef): void {
    const tex = p.type === "bone" ? "bone" : p.type === "heart" ? "heart" : "key";
    const sp = this.physics.add.image(p.x, p.y, tex);
    sp.body!.setAllowGravity(false);
    this.tweens.add({ targets: sp, y: p.y - 8, duration: 900, yoyo: true, repeat: -1, ease: "Sine.easeInOut" });
    const zone = this.add.zone(p.x, p.y, 44, 44);
    this.physics.add.existing(zone, true);
    this.physics.add.overlap(this.player, zone, () => {
      if (this.dead || this.finished) return;
      if (p.lockedByRiddle && !this.riddleSolved) return;
      zone.destroy(); sp.destroy();
      if (p.type === "bone") { this.huesitos++; audio.play("pickup"); this.popup("+1 huesito", "#F8EDE4", true); }
      if (p.type === "heart") {
        if (this.lives < this.maxLives) { this.lives++; this.refreshHearts(); }
        audio.play("heart"); this.popup("¡+1 corazón!", "#EFB2C3");
      }
      if (p.type === "key") {
        this.keysCount++;
        audio.play("key");
        this.refreshKeys();
        this.popup(p.isFinal ? "¡Llave final conseguida!" : `¡Llave ${this.keysCount}/${this.def.keysNeeded ?? 1}!`, "#EFB2C3");
        if (p.isFinal) this.hasFinalKey = true;
        if (this.def.goal.kind === "gate") this.checkGate();
      }
      this.refreshHUD();
    });
  }

  /* ================================================================== */
  private buildRiddle(r: NonNullable<LevelDef["riddle"]>): void {
    this.add.image(r.x, 400, "sign").setScale(1.1);
    this.add.text(r.x, 392, "?", { fontFamily: FONT, fontSize: "20px", color: "#292832" }).setOrigin(0.5);
    this.add.text(r.x, 330, r.question, {
      fontFamily: FONT, fontSize: "11px", color: "#FFF9F4", backgroundColor: "#292832cc",
      padding: { x: 10, y: 8 }, align: "center",
    }).setOrigin(0.5, 1);
    for (const a of r.answers) {
      const plat = this.physics.add.image(a.x, a.y, "plat-stone").setDisplaySize(90, 14);
      plat.setImmovable(true);
      plat.body!.setAllowGravity(false);
      this.physics.add.collider(this.player, plat);
      const label = this.add.text(a.x, a.y - 34, a.label, {
        fontFamily: FONT, fontSize: "13px", color: a.correct ? "#FFF9F4" : "#EFB2C3",
        backgroundColor: "#292832", padding: { x: 8, y: 5 },
      }).setOrigin(0.5);
      const zone = this.add.zone(a.x, a.y - 8, 90, 40);
      this.physics.add.existing(zone, true);
      this.physics.add.overlap(this.player, zone, () => {
        if (this.riddleSolved || this.dead || this.finished) return;
        if (a.correct) {
          this.riddleSolved = true;
          audio.play("win");
          this.popup("¡Obvio! Es Titu ❤\nEl camino se abre...", "#EFB2C3");
          label.setColor("#A8B69B");
        } else {
          audio.play("wrong");
          this.popup(`¿${a.label}?...\n¡La respuesta es otra!`, "#EFB2C3");
          this.player.setVelocity(-160, -260);
          this.hurt(0);
        }
      });
    }
  }

  /* ================================================================== */
  private buildGoal(): void {
    const g = this.def.goal;
    if (g.kind === "ribbon") {
      const sp = this.add.image(g.x, g.y, "ribbon").setDepth(5);
      this.tweens.add({ targets: sp, angle: 6, duration: 1200, yoyo: true, repeat: -1 });
      this.goalZone = this.add.zone(g.x, g.y, 70, 90);
      this.physics.add.existing(this.goalZone, true);
      this.physics.add.overlap(this.player, this.goalZone, () => this.completeLevel());
    } else if (g.kind === "key") {
      this.add.image(g.x, g.y, "key").setScale(1.6).setDepth(5)
        .setData("goalkey", true);
      this.goalZone = this.add.zone(g.x, g.y, 70, 90);
      this.physics.add.existing(this.goalZone, true);
      this.physics.add.overlap(this.player, this.goalZone, () => this.completeLevel());
    } else if (g.kind === "gate" || g.kind === "finaldoor") {
      const door = this.add.image(g.x, g.y - 60, "door-big").setOrigin(0.5, 1).setDepth(4);
      if (g.kind === "finaldoor") {
        this.add.image(g.x - 90, g.y, "lola").setScale(0.55).setFlipX(true);
        this.add.image(g.x + 90, g.y, "booster").setScale(0.6);
      }
      this.goalZone = this.add.zone(g.x, g.y - 40, 80, 120);
      this.physics.add.existing(this.goalZone, true);
      this.physics.add.overlap(this.player, this.goalZone, () => {
        if (this.gateOpen || this.dead) return;
        if (g.kind === "gate") {
          if (this.keysCount >= (this.def.keysNeeded ?? 3)) this.openDoor(door);
          else if (this.time.now > this.gateHintAt) {
            this.gateHintAt = this.time.now + 2200;
            this.popup(`La puerta está cerrada.\nNecesitás ${this.def.keysNeeded} llaves (tenés ${this.keysCount})`, "#EFB2C3");
          }
        } else {
          if (this.hasFinalKey) this.openDoor(door);
          else if (this.time.now > this.gateHintAt) {
            this.gateHintAt = this.time.now + 2200;
            this.popup("Necesitás la llave final", "#EFB2C3");
          }
        }
      });
    }
  }

  private checkGate(): void {
    if (this.def.goal.kind === "gate" && this.keysCount >= (this.def.keysNeeded ?? 3)) {
      this.popup("¡Tenés todas las llaves!\nAndá a la puerta de la torre", "#A8B69B");
    }
  }

  private openDoor(door: Phaser.GameObjects.Image): void {
    if (this.gateOpen || this.finished) return;
    this.gateOpen = true;
    this.finished = true;
    audio.play("door");
    this.player.setVelocity(0, 0);
    this.player.setTint(0xffffff);
    this.tweens.add({
      targets: door, scaleY: 0.05, duration: 900, ease: "Sine.easeIn",
      onComplete: () => {
        this.cameras.main.fadeOut(700, 41, 40, 50);
        this.time.delayedCall(750, () => {
          if (this.def.goal.kind === "gate") this.scene.start("level", { level: this.levelIndex + 1 });
          else this.scene.start("cutscene", { script: FINAL_RESCATE, next: "victory" });
        });
      },
    });
  }

  private completeLevel(): void {
    if (this.finished || this.dead) return;
    this.finished = true;
    this.player.setVelocity(0, 0);
    audio.play("fanfare");
    if (this.def.gotMessage) this.popup(this.def.gotMessage, "#EFB2C3", false, 2600);
    this.time.delayedCall(600, () => this.cameras.main.fadeOut(700, 41, 40, 50));
    this.time.delayedCall(1400, () => {
      const next = this.levelIndex + 1;
      if (next < LEVELS.length) this.scene.start("level", { level: next });
      else this.scene.start("cutscene", { script: FINAL_RESCATE, next: "victory" });
    });
  }

  // RECONSTRUIDO (no alcanzó a leerse del original; conserva la firma hurt(dmg)
  // usada por el resto del archivo y el contrato invulnUntil/knockback).
  private hurt(dmg: number): void {
    if (this.dead || this.finished) return;
    if (this.time.now < this.invulnUntil) return;
    this.invulnUntil = this.time.now + 1200;
    this.hurtPoseUntil = this.time.now + 450;
    if (dmg > 0) {
      this.lives -= dmg;
      this.refreshHearts();
      audio.play("hurt");
      this.cameras.main.shake(150, 0.008);
    }
    this.player.setVelocity(-this.facing * 160, -260);
    this.player.setTint(0xef6a7a);
    this.time.delayedCall(120, () => { if (!this.dead) this.player.clearTint(); });
    if (this.lives <= 0) this.gameOver();
  }

  // RECONSTRUIDO: gameOver limpio — sin controles ni físicas trabadas.
  private gameOver(): void {
    if (this.dead) return;
    this.dead = true;
    this.touch.left = this.touch.right = this.touch.jump = this.touch.jumpPressed = false;
    this.walkTargetX = null;
    this.player.setVelocity(0, 0);
    this.physics.world.pause();
    this.setPlayerPose("agus-cry");
    this.player.setAlpha(0.75);

    const ov = this.add.container(W / 2, H / 2).setScrollFactor(0).setDepth(300);
    ov.add(this.add.rectangle(0, 0, W, H, 0x14121c, 0.78));
    ov.add(this.add.text(0, -110, "¡SIN VIDAS!", { fontFamily: FONT, fontSize: "24px", color: "#EFB2C3" }).setOrigin(0.5));
    ov.add(this.add.text(0, -66, "Agustín no puede rendirse...\nTitu lo está esperando.", { fontFamily: FONT, fontSize: "10px", color: "#A8B69B", align: "center", lineSpacing: 8 }).setOrigin(0.5));
    this.menuButton(ov, 0, 10, "Reintentar nivel", () => {
      this.physics.world.resume();
      this.scene.restart({ level: this.levelIndex });
    });
    this.menuButton(ov, 0, 66, "Volver al título", () => {
      this.physics.world.resume();
      this.scene.start("title");
    });
  }

  /* ================================================================== */
  private popup(text: string, color: string, small = false, ms = 1600): void {
    const t = this.add.text(this.player.x, this.player.y - 120, text, {
      fontFamily: FONT, fontSize: small ? "10px" : "13px", color, align: "center", lineSpacing: 8,
      backgroundColor: "#292832dd", padding: { x: 12, y: 8 },
    }).setOrigin(0.5).setDepth(200).setScrollFactor(1);
    this.tweens.add({ targets: t, y: t.y - 24, duration: ms, ease: "Sine.easeOut" });
    this.tweens.add({ targets: t, alpha: 0, duration: 300, delay: ms - 300, onComplete: () => t.destroy() });
  }

  private burst(x: number, y: number, tex: string, n: number): void {
    for (let i = 0; i < n; i++) {
      const p = this.add.image(x, y, tex).setScale(0.6);
      this.tweens.add({
        targets: p, x: x + Phaser.Math.Between(-40, 40), y: y + Phaser.Math.Between(-40, 10),
        alpha: 0, duration: Phaser.Math.Between(400, 700), onComplete: () => p.destroy(),
      });
    }
  }

  /* ================================================================== */
  private buildHUD(): void {
    this.hud = this.add.container(0, 0).setScrollFactor(0).setDepth(250);
    this.refreshHearts();
    const boneIcon = this.add.image(30, 52, "bone").setScale(0.8);
    this.hud.add(boneIcon);
    this.bonesText = this.add.text(50, 44, "x0", { fontFamily: FONT, fontSize: "12px", color: "#FFF9F4" });
    this.hud.add(this.bonesText);
    if (this.def.keysNeeded) this.refreshKeys();
    if (this.levelIndex === 0) {
      const albumButton = this.add.text(18, 90, "📖 ÁLBUM", {
        fontFamily: FONT, fontSize: "10px", color: "#ffffff",
        backgroundColor: "#593b8c", padding: { x: 12, y: 8 },
      }).setScrollFactor(0).setDepth(1000).setInteractive({ useHandCursor: true });
      albumButton.on("pointerdown", () => this.toggleAlbum());
    }
    const muteBtn = this.add.text(W - 130, 12, audio.muted ? "✕" : "♪", { fontFamily: FONT, fontSize: "16px", color: "#FFF9F4", backgroundColor: "#292832aa", padding: { x: 8, y: 6 } })
      .setInteractive({ useHandCursor: true });
    muteBtn.on("pointerdown", () => { audio.toggleMuted(); this.refreshMuteIcon(); });
    muteBtn.setData("muteBtn", true);
    this.hud.add(muteBtn);
    const pauseBtn = this.add.text(W - 62, 12, "❚❚", { fontFamily: FONT, fontSize: "14px", color: "#FFF9F4", backgroundColor: "#292832aa", padding: { x: 8, y: 6 } })
      .setInteractive({ useHandCursor: true });
    pauseBtn.on("pointerdown", () => this.togglePause());
    this.hud.add(pauseBtn);
  }

  /* Álbum con imágenes reales y siluetas para lo no encontrado.
     El papel misterioso (índice 5) siempre está disponible. Los huesitos
     NO entran: son puntos, no pistas. */
  private toggleAlbum(): void {
    if (this.albumOpen) {
      this.albumOverlay?.destroy();
      this.albumOverlay = undefined;
      this.albumOpen = false;
      return;
    }
    this.albumOpen = true;
    const overlay = this.add.container(0, 0).setDepth(2000).setScrollFactor(0);
    this.albumOverlay = overlay;
    overlay.add(this.add.rectangle(W / 2, H / 2, 760, 460, 0x21182f, 0.96));
    overlay.add(this.add.text(W / 2, 55, "ÁLBUM DE PISTAS", { fontFamily: FONT, fontSize: "18px", color: "#ffffff" }).setOrigin(0.5));

    const entries: { key: string; name: string; always?: boolean }[] = [
      { key: "clue-mouse", name: "Ratoncito de Lola" },
      { key: "clue-tennis", name: "Pelota de Booster" },
      { key: "clue-necklace", name: "Collar con corazón" },
      { key: "clue-ice", name: "Hielos de Booster" },
      { key: "clue-curls", name: "Rulitos de Lola" },
      { key: "sign", name: "Papel misterioso", always: true },
    ];
    entries.forEach((e, i) => {
      const cx = W / 2 - 190 + (i % 2) * 380;
      const cy = 130 + Math.floor(i / 2) * 100;
      const found = e.always || i < this.cluesFound;
      const icon = this.add.image(cx - 60, cy, e.key).setScale(1.4);
      if (!found) { icon.setAlpha(0.28).setTint(0x2a2438); } // silueta
      overlay.add(icon);
      overlay.add(this.add.text(cx - 28, cy, found ? e.name : "???", {
        fontFamily: FONT, fontSize: "9px", color: found ? "#ffffff" : "#8d857f",
      }).setOrigin(0, 0.5));
    });

    const close = this.add.text(W / 2, H - 60, "CERRAR", {
      fontFamily: FONT, fontSize: "12px", color: "#ffffff", backgroundColor: "#8b3d65", padding: { x: 15, y: 8 },
    }).setOrigin(0.5).setInteractive({ useHandCursor: true });
    close.on("pointerdown", () => this.toggleAlbum());
    overlay.add(close);
  }

  private refreshMuteIcon(): void {
    this.hud.getAll().forEach((o) => {
      if (o instanceof Phaser.GameObjects.Text && o.getData("muteBtn")) o.setText(audio.muted ? "✕" : "♪");
    });
  }

  private refreshHUD(): void { this.bonesText.setText(`x${this.huesitos}`); }

  private refreshHearts(): void {
    this.heartsImgs.forEach((h) => h.destroy());
    this.heartsImgs = [];
    for (let i = 0; i < this.maxLives; i++) {
      const h = this.add.image(26 + i * 28, 24, "heart").setScale(0.85);
      if (i >= this.lives) h.setAlpha(0.22);
      this.heartsImgs.push(h);
      this.hud?.add(h);
    }
  }

  private refreshKeys(): void {
    this.keysIcons.forEach((k) => k.destroy());
    this.keysIcons = [];
    const need = this.def.keysNeeded ?? 0;
    if (!need) return;
    for (let i = 0; i < need; i++) {
      const k = this.add.image(34 + i * 30, 80, "key").setScale(0.7);
      if (i >= this.keysCount) k.setAlpha(0.22);
      this.keysIcons.push(k);
      this.hud?.add(k);
    }
  }

  private levelBanner(): void {
    const c = this.add.container(W / 2, 120).setScrollFactor(0).setDepth(240);
    c.add(this.add.rectangle(0, 0, W - 160, 76, 0x292832, 0.9).setStrokeStyle(3, 0xc96883));
    c.add(this.add.text(0, -14, `NIVEL ${this.levelIndex + 1} · ${this.def.name}`, { fontFamily: FONT, fontSize: "14px", color: "#EFB2C3" }).setOrigin(0.5));
    c.add(this.add.text(0, 16, this.def.objective, { fontFamily: FONT, fontSize: "9px", color: "#A8B69B" }).setOrigin(0.5));
    c.setAlpha(0);
    this.tweens.add({ targets: c, alpha: 1, duration: 400 });
    this.tweens.add({ targets: c, alpha: 0, duration: 500, delay: 3000, onComplete: () => c.destroy() });
  }

  /* ================================================================== */
  private menuButton(parent: Phaser.GameObjects.Container, x: number, y: number, label: string, cb: () => void): Phaser.GameObjects.Container {
    const b = this.add.container(x, y);
    const r = this.add.rectangle(0, 0, 320, 44, 0x292832).setStrokeStyle(3, 0xefb2c3);
    const t = this.add.text(0, 0, label, { fontFamily: FONT, fontSize: "12px", color: "#FFF9F4" }).setOrigin(0.5);
    b.add([r, t]);
    b.setInteractive(new Phaser.Geom.Rectangle(-160, -22, 320, 44), Phaser.Geom.Rectangle.Contains)
      .on("pointerover", () => r.setFillStyle(0x3a3347))
      .on("pointerout", () => r.setFillStyle(0x292832))
      .on("pointerdown", cb);
    parent.add(b);
    return b;
  }

  private togglePause(): void {
    if (this.dead || this.finished) return;
    this.paused = !this.paused;
    if (this.paused) {
      this.physics.world.pause();
      this.tweens.pauseAll();
      const ov = this.add.container(W / 2, H / 2).setScrollFactor(0).setDepth(290).setName("pauseOv");
      ov.add(this.add.rectangle(0, 0, W, H, 0x14121c, 0.7));
      ov.add(this.add.text(0, -120, "PAUSA", { fontFamily: FONT, fontSize: "22px", color: "#EFB2C3" }).setOrigin(0.5));
      this.menuButton(ov, 0, -40, "Seguir jugando", () => this.togglePause());
      this.menuButton(ov, 0, 16, "Reiniciar nivel", () => {
        this.paused = false;
        this.physics.world.resume(); // clave: reiniciar con el mundo pausado dejaba todo trabado
        this.tweens.resumeAll();
        this.scene.restart({ level: this.levelIndex });
      });
      this.menuButton(ov, 0, 72, audio.muted ? "Sonido: OFF" : "Sonido: ON", () => {
        audio.toggleMuted(); this.refreshMuteIcon();
        const b = ov.getAt(ov.length - 1);
        if (b instanceof Phaser.GameObjects.Container) {
          const txt = b.getAt(1);
          if (txt instanceof Phaser.GameObjects.Text) txt.setText(audio.muted ? "Sonido: OFF" : "Sonido: ON");
        }
      });
      this.menuButton(ov, 0, 128, "Volver al título", () => {
        this.physics.world.resume();
        this.tweens.resumeAll();
        this.scene.start("title");
      });
    } else {
      this.physics.world.resume();
      this.tweens.resumeAll();
      const ov = this.children.getByName("pauseOv");
      if (ov) ov.destroy(true);
    }
  }

  /* ================================================================== */
  private buildTouchControls(): void {
    const isTouch = this.sys.game.device.input.touch || window.innerWidth < 900;
    if (!isTouch) return;

    // Multitouch real: mantener ◀ con un dedo y ▲ con otro.
    this.input.addPointer(3);
    const buttons: Array<{ x: number; dir: "left" | "right" | "jump"; label: string }> = [
      { x: 76, dir: "left", label: "◀" },
      { x: 166, dir: "right", label: "▶" },
      { x: W - 88, dir: "jump", label: "▲" },
    ];

  const release = (pointer: Phaser.Input.Pointer) => {
  if (activePointerId !== pointer.id) return;
  activePointerId = null;

  if (b.dir === "jump") this.touch.jump = false;
  else this.touch[b.dir] = false;

  c.setAlpha(0.88);
};
  this.touch.left = this.touch.right = this.touch.jump = this.touch.jumpPressed = false;
  buttons.forEach((_, i) => this.hud?.getAll().forEach(() => undefined));
};
    this.blurHandler = () => releaseAll();
    window.addEventListener("blur", this.blurHandler);

    for (const b of buttons) {
      const c = this.add.container(b.x, H - 78).setScrollFactor(0).setDepth(260).setAlpha(0.88);
      const radius = b.dir === "jump" ? 43 : 39;
      const r = this.add.circle(0, 0, radius, 0x292832, 0.82).setStrokeStyle(4, 0xefb2c3);
      const label = this.add.text(0, -2, b.label, {
        fontFamily: "Arial, sans-serif", fontSize: b.dir === "jump" ? "34px" : "32px",
        color: "#FFF9F4", fontStyle: "bold",
      }).setOrigin(0.5);
      c.add([r, label]);
      c.setSize(radius * 2, radius * 2);
      c.setInteractive(new Phaser.Geom.Circle(0, 0, radius + 8), Phaser.Geom.Circle.Contains);
      let activePointerId: number | null = null;
     c.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
  activePointerId = pointer.id;
        if (b.dir === "jump") {
          // Solo el flanco: mantener el botón NO re-salta al aterrizar.
          this.touch.jump = true;
          this.touch.jumpPressed = true;
        } else {
          this.touch[b.dir] = true;
        }
        c.setAlpha(1);
      });
      const release = () => {
        if (b.dir === "jump") this.touch.jump = false;
        else this.touch[b.dir] = false;
        c.setAlpha(0.88);
      };
      c.on("pointerup", release);
      c.on("pointerupoutside", release);
      c.on("pointerout", (pointer: Phaser.Input.Pointer) => {
  if (!pointer.wasTouch) release(pointer);
});
      this.hud?.add(c);
    }
  }

  /** Hitbox estable: fija tamaño/offset SIN updateFromGameObject (que recalculaba
      el cuerpo desde el sprite y rompía la hitbox en cada cambio de pose). */
  private setPlayerPose(texture: string): void {
    if (this.playerPose === texture && this.player?.texture?.key === texture) return;
    this.playerPose = texture;
    this.player.setTexture(texture);
    const frame = this.textures.get(texture).getSourceImage() as HTMLImageElement;
    const displayW = 58, displayH = 88;
    this.player.setDisplaySize(displayW, displayH);
    const sx = displayW / frame.width;
    const sy = displayH / frame.height;
    const body = this.player.body as Phaser.Physics.Arcade.Body;
    const bw = 42 / sx, bh = 80 / sy;
    body.setSize(bw, bh);
    body.setOffset((frame.width - bw) / 2, frame.height - bh); // pies anclados abajo
  }

  /* ================================================================== */
  private playDialogue(lines: { who: string; color: string; text: string }[], done: () => void): void {
    this.dialogueActive = true;
    let i = 0;
    const boxH = 108;
    const dlg = this.add.container(0, 0).setScrollFactor(0).setDepth(280);
    const show = () => {
      if (i >= lines.length) { dlg.destroy(); this.dialogueActive = false; done(); return; }
      dlg.removeAll(true);
      const line = lines[i];
      dlg.add(this.add.rectangle(W / 2, H - boxH / 2 - 14, W - 48, boxH, 0x292832, 0.96).setStrokeStyle(3, 0xc96883));
      dlg.add(this.add.text(52, H - boxH - 8, line.who, { fontFamily: FONT, fontSize: "12px", color: "#FFF9F4", backgroundColor: line.color, padding: { x: 10, y: 6 } }).setOrigin(0, 1));
      dlg.add(this.add.text(64, H - boxH + 16, line.text, { fontFamily: FONT, fontSize: "13px", color: "#FFF9F4", lineSpacing: 8, wordWrap: { width: W - 128 } }));
      dlg.add(this.add.text(W - 60, H - 40, "▼", { fontFamily: FONT, fontSize: "13px", color: "#EFB2C3" }));
      i++;
    };
    const advance = () => show();
    this.input.on("pointerdown", advance);
    this.input.keyboard?.on("keydown-SPACE", advance);
    this.input.keyboard?.on("keydown-ENTER", advance);
    const check = () => {
      if (!this.dialogueActive) {
        this.input.off("pointerdown", advance);
        this.input.keyboard?.off("keydown-SPACE", advance);
        this.input.keyboard?.off("keydown-ENTER", advance);
      } else this.time.delayedCall(200, check);
    };
    show();
    check();
  }

  /* ================================================================== */
  update(time: number): void {
    if (this.dead || this.finished) return;
    const body = this.player.body as Phaser.Physics.Arcade.Body;

    const shared = (window as unknown as { __shared?: { px: number; py: number; inLevel: boolean } }).__shared;
    if (shared) { shared.px = this.player.x; shared.py = this.player.y; shared.inLevel = true; }

    if (this.dialogueActive) { this.player.setVelocityX(0); return; }
    if (this.paused) return;

    // input: teclado Y táctil Y clic-para-caminar coexisten.
    // Prioridad: flechas/A/D y botones táctiles > objetivo de caminata por clic.
    const left = this.cursors.left?.isDown || this.keys.A.isDown || this.touch.left;
    const right = this.cursors.right?.isDown || this.keys.D.isDown || this.touch.right;
    const jumpHeld = this.cursors.up?.isDown || this.keys.W.isDown || this.keys.SPACE.isDown || this.touch.jump;

    const dir = (right ? 1 : 0) - (left ? 1 : 0);
    if (dir !== 0) {
      this.walkTargetX = null; // el input directo manda sobre el clic
      this.player.setVelocityX(dir * SPEED);
      this.facing = dir;
    } else if (this.levelIndex === 0 && this.walkTargetX !== null) {
      const distance = this.walkTargetX - this.player.x;
      if (Math.abs(distance) < 8) {
        this.player.setVelocityX(0);
        this.walkTargetX = null;
      } else {
        this.facing = distance > 0 ? 1 : -1;
        this.player.setVelocityX(this.facing * SPEED);
      }
    } else {
      this.player.setVelocityX(0);
    }
    this.player.setFlipX(this.facing < 0);

    // Ground check + coyote. El salto táctil es por flanco: mantener el botón
    // NO re-salta automáticamente al aterrizar.
    const onFloor = body.blocked.down || body.touching.down;
    if (onFloor) {
      this.coyoteUntil = time + 110;
      this.jumpsUsed = 0;
    }
    const keyboardJump = Phaser.Input.Keyboard.JustDown(this.cursors.up!) ||
      Phaser.Input.Keyboard.JustDown(this.keys.W) || Phaser.Input.Keyboard.JustDown(this.keys.SPACE);
    if (keyboardJump || this.touch.jumpPressed) this.jumpBufferUntil = time + 140;
    this.touch.jumpPressed = false;

    if (time < this.jumpBufferUntil && (time < this.coyoteUntil || this.jumpsUsed < 2)) {
      body.setVelocityY(JUMP_V);
      this.jumpsUsed++;
      this.jumpBufferUntil = 0;
      this.coyoteUntil = 0;
      audio.play("jump");
      this.burst(this.player.x, this.player.y + 40, "dust", 4);
    }
    // Salto variable: soltar el botón corta el impulso (salto corto/largo).
    if (!jumpHeld && body.velocity.y < -160) body.setVelocityY(-160);

    // Pelotas: patrol entre x0 y x1 (antes se escapaban del nivel).
    for (const b of this.balls) {
      if (!b.active) continue;
      const x0 = b.getData("x0") as number, x1 = b.getData("x1") as number;
     const ballBody = b.body;
if (!ballBody) continue;
if (b.x <= x0 && ballBody.velocity.x < 0) b.setVelocityX(130);
else if (b.x >= x1 && ballBody.velocity.x > 0) b.setVelocityX(-130);
    }

    /* Máquina de estados de animación con histéresis de 90 ms:
       nada de parpadeo ni animaciones superpuestas. */
    let want: string;
    if (time < this.hurtPoseUntil) want = "agus-cry";
    else if (!onFloor) want = body.velocity.y < 0 ? "agus-cheer" : "agus-angry"; // saltar / caer
    else if (Math.abs(body.velocity.x) > 20) want = "agus-wave"; // caminar/correr
    else want = "agus-idle";
    if (want !== this.playerPose && time - this.poseSince > 90) {
      this.poseSince = time;
      this.setPlayerPose(want);
    }
    this.player.setAngle(0);

    // cayó del escenario
    if (this.player.y > this.fallY()) {
      this.lives--;
      this.refreshHearts();
      audio.play("hurt");
      if (this.lives <= 0) { this.gameOver(); return; }
      this.player.setPosition(this.respawn[0], this.respawn[1]);
      this.player.setVelocity(0, 0);
      this.jumpsUsed = 0;
      this.jumpBufferUntil = 0;
      this.walkTargetX = null;
      this.invulnUntil = time + 1500;
      this.hurtPoseUntil = time + 450;
      this.cameras.main.flash(200, 200, 120, 140);
    }
  }
}

export class LevelCleanup {
  static leave(): void {
    const shared = (window as unknown as { __shared?: { inLevel: boolean } }).__shared;
    if (shared) shared.inLevel = false;
  }
}
