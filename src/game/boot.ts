/**
 * boot.ts — Phaser bootstrap: asset loading, procedural pixel-art textures,
 * game configuration, the startGame/stopGame contract with the React shell,
 * and the verification probes (__gameProbe / __GAME_READY__).
 */
import Phaser from "phaser";
import { audio } from "./audio";
import { CutsceneScene } from "./cutscene";
import { LevelScene } from "./level";
import { CrossyRoadScene } from "./crossy";
import { TitleScene, VictoryScene } from "./title";

declare global {
  interface Window {
    __gameProbe?: () => { x: number; y: number; z: number } | null;
    __GAME_READY__?: boolean;
    __game?: Phaser.Game;
  }
}

const W = 960, H = 540;

/* Shared probe state, updated by LevelScene every frame. */
const shared = { px: 0, py: 0, inLevel: false };
(window as unknown as { __shared: typeof shared }).__shared = shared;
window.__gameProbe = () => (shared.inLevel ? { x: shared.px, y: shared.py, z: shared.py } : null);

const CHARS = [
  "agus-idle", "agus-blush", "agus-wave", "agus-cheer", "agus-angry", "agus-rage", "agus-sad",
  "agus-cry", "agus-inlove", "agus-hearthands", "couple-hug", "titu-idle", "titu-shy", "titu-wave",
  "titu-cheer", "titu-angry", "titu-rage", "titu-sad", "titu-cry", "titu-inlove", "titu-hearthands",
];
const BGS = ["bg-room", "bg-tower-room", "bg-forest", "bg-garden", "bg-mountain", "bg-tower"];

class PreloadScene extends Phaser.Scene {
  constructor() { super("preload"); }

  preload(): void {
    for (const c of CHARS) this.load.image(c, `assets/chars/${c}.png`);
    this.load.image("lola", "assets/dogs/lola.png");
    this.load.image("booster", "assets/dogs/booster.png");
    this.load.image("bg-room", "assets/bg/room.png");
    this.load.image("bg-tower-room", "assets/bg/tower-room.png");
    this.load.image("bg-forest", "assets/bg/forest.png");
    this.load.image("bg-garden", "assets/bg/garden.png");
    this.load.image("bg-mountain", "assets/bg/mountain.png");
    this.load.image("bg-tower", "assets/bg/tower.png");
    this.load.on("loaderror", (f: Phaser.Loader.File) => {
      console.warn("asset failed:", f.key);
    });
  }

  create(): void {
    this.makeTextures();
    this.scene.start("title");
  }

  /* ------------- procedural pixel-art textures ------------- */
  private makeTextures(): void {
    const g = this.add.graphics();

    const platWood = () => {
      g.fillStyle(0x8a5a3b, 1).fillRect(0, 0, 96, 16);
      g.fillStyle(0xc98d5f, 1).fillRect(0, 0, 96, 3);
      g.fillStyle(0x5b3a26, 1).fillRect(0, 13, 96, 3);
      g.lineStyle(1, 0x6b4632, 0.9);
      for (let x = 16; x < 96; x += 16) g.lineBetween(x, 2, x, 14);
      g.generateTexture("plat-wood", 96, 16);
    };
    const platStone = () => {
      g.fillStyle(0x9b8f8a, 1).fillRect(0, 0, 96, 16);
      g.fillStyle(0xb8aca6, 1).fillRect(0, 0, 96, 3);
      g.fillStyle(0x6e625d, 1).fillRect(0, 13, 96, 3);
      g.fillStyle(0x8a7e79, 1);
      g.fillRect(12, 6, 8, 3); g.fillRect(40, 8, 10, 3); g.fillRect(70, 5, 8, 3);
      g.generateTexture("plat-stone", 96, 16);
    };
    const ground = (key: string, top: number, body: number, speck: number) => {
      g.fillStyle(body, 1).fillRect(0, 0, 96, 96);
      g.fillStyle(top, 1).fillRect(0, 0, 96, 14);
      g.fillStyle(0x000000, 0.12).fillRect(0, 14, 96, 4);
      g.fillStyle(speck, 0.8);
      for (let i = 0; i < 10; i++) g.fillRect(Phaser.Math.Between(2, 90), Phaser.Math.Between(22, 90), 4, 3);
      g.lineStyle(1, 0x000000, 0.15);
      g.lineBetween(0, 14, 96, 14);
      g.generateTexture(key, 96, 96);
    };
    platWood(); platStone();
    ground("ground-grass", 0x87a06b, 0x765444, 0x5b3a26);
    ground("ground-stone", 0xa89e97, 0x8d857f, 0x6e625d);
    ground("ground-wood", 0xc98d5f, 0x8a5a3b, 0x5b3a26);

    // bramble: dark thorny bush
    g.clear();
    g.fillStyle(0x3f3542, 1);
    g.fillTriangle(0, 26, 12, 0, 22, 26);
    g.fillTriangle(18, 26, 32, 2, 44, 26);
    g.fillTriangle(40, 26, 54, 0, 66, 26);
    g.fillTriangle(58, 26, 70, 4, 70, 26);
    g.fillStyle(0x6d5570, 1);
    g.fillTriangle(8, 26, 13, 10, 18, 26);
    g.fillTriangle(46, 26, 54, 8, 62, 26);
    g.generateTexture("bramble", 70, 26);

    // bush (camouflage for hidden traps)
    g.clear();
    g.fillStyle(0xa8b69b, 1).fillCircle(18, 18, 14).fillCircle(38, 14, 16).fillCircle(54, 20, 12);
    g.fillStyle(0x87a06b, 1).fillCircle(24, 14, 6).fillCircle(46, 18, 5);
    g.generateTexture("bush", 70, 30);

    // falling log
    g.clear();
    g.fillStyle(0x6b4632, 1).fillEllipse(30, 11, 60, 22);
    g.fillStyle(0x8a5a3b, 1).fillEllipse(30, 11, 52, 16);
    g.fillStyle(0xc98d5f, 1).fillEllipse(12, 11, 10, 14);
    g.fillStyle(0x5b3a26, 1).fillEllipse(12, 11, 5, 8);
    g.generateTexture("log", 60, 22);

    // bones
    const bone = (key: string, s: number) => {
      g.clear();
      g.fillStyle(0xfff9f4, 1);
      const w = 4 * s, l = 14 * s;
      g.fillRect(-l / 2, -w / 2, l, w);
      for (const [sx, sy] of [[-1, -1], [-1, 1], [1, -1], [1, 1]] as const) {
        g.fillCircle((sx * (l / 2)) , sy * (w / 2 + s), 3.4 * s);
      }
      g.lineStyle(1, 0xd8c8bd, 1).strokeRect(-l / 2, -w / 2, l, w);
      g.generateTexture(key, 26 * s, 14 * s);
    };
    bone("bone", 1); bone("bone-big", 1.7);

    // heart (pixel style)
    g.clear();
    g.fillStyle(0xc96883, 1);
    const px = 4;
    const rows = [".XX.XX.", "XXXXXXX", "XXXXXXX", ".XXXXX.", "..XXX..", "...X..."];
    rows.forEach((r, y) => {
      for (let x = 0; x < r.length; x++) if (r[x] === "X") g.fillRect(x * px, y * px, px, px);
    });
    g.fillStyle(0xefb2c3, 1).fillRect(px, px, px, px);
    g.generateTexture("heart", 28, 24);

    // key
    g.clear();
    g.fillStyle(0xd9b24a, 1).fillCircle(9, 9, 7);
    g.fillStyle(0x292832, 1).fillCircle(9, 9, 3);
    g.fillStyle(0xd9b24a, 1).fillRect(14, 7, 14, 4);
    g.fillRect(24, 11, 3, 5).fillRect(19, 11, 3, 4);
    g.generateTexture("key", 30, 20);

    // ribbon (Titu's hair ribbon)
    g.clear();
    g.fillStyle(0xefb2c3, 1);
    g.fillTriangle(24, 20, 2, 8, 2, 32);
    g.fillTriangle(24, 20, 46, 8, 46, 32);
    g.fillStyle(0xc96883, 1).fillCircle(24, 20, 7);
    g.fillStyle(0xfff9f4, 1).fillCircle(24, 20, 3);
    g.generateTexture("ribbon", 48, 40);

    // paw print
    g.clear();
    g.fillStyle(0x765444, 1);
    g.fillEllipse(15, 19, 14, 12);
    g.fillEllipse(7, 9, 7, 9); g.fillEllipse(15, 6, 7, 9); g.fillEllipse(23, 9, 7, 9);
    g.generateTexture("paw", 30, 28);
// PISTAS PIXEL ART DEL NIVEL 1

// Ratoncito de Lola
g.clear();
g.fillStyle(0x55515b, 1);
g.fillRect(8, 5, 7, 7);
g.fillRect(20, 5, 7, 7);
g.fillRect(7, 11, 20, 13);
g.fillRect(11, 22, 12, 4);
g.fillStyle(0xf2a6b5, 1);
g.fillRect(10, 7, 4, 4);
g.fillRect(21, 7, 4, 4);
g.fillRect(13, 15, 3, 3);
g.fillStyle(0xfff9f4, 1);
g.fillRect(13, 12, 3, 3);
g.fillRect(20, 12, 3, 3);
g.generateTexture("clue-mouse", 34, 30);

// Pelota de tenis de Booster
g.clear();
g.fillStyle(0xb8e642, 1);
g.fillRect(5, 3, 18, 18);
g.fillRect(2, 7, 24, 10);
g.fillStyle(0xf4ffd1, 1);
g.fillRect(8, 3, 3, 7);
g.fillRect(5, 10, 3, 7);
g.fillRect(18, 14, 3, 7);
g.generateTexture("clue-tennis", 28, 24);

// Collar con corazón plateado
g.clear();
g.fillStyle(0xc8d3e0, 1);
g.fillRect(5, 2, 3, 3);
g.fillRect(8, 5, 3, 3);
g.fillRect(11, 8, 3, 3);
g.fillRect(14, 11, 3, 3);
g.fillRect(17, 8, 3, 3);
g.fillRect(20, 5, 3, 3);
g.fillRect(23, 2, 3, 3);
g.fillStyle(0xe5e9ef, 1);
g.fillRect(11, 14, 12, 3);
g.fillRect(14, 17, 9, 3);
g.fillRect(17, 20, 3, 3);
g.generateTexture("clue-necklace", 32, 27);

// Hielitos de Booster
g.clear();
g.fillStyle(0x65bce9, 1);
g.fillRect(2, 12, 12, 12);
g.fillRect(15, 3, 12, 12);
g.fillRect(17, 15, 12, 10);
g.fillStyle(0xdaf6ff, 1);
g.fillRect(5, 14, 5, 3);
g.fillRect(18, 5, 5, 3);
g.fillRect(20, 17, 5, 3);
g.generateTexture("clue-ice", 32, 28);

// Rulitos negros de Lola
g.clear();
g.fillStyle(0x25232b, 1);
g.fillRect(6, 8, 7, 7);
g.fillRect(12, 3, 8, 8);
g.fillRect(19, 8, 8, 7);
g.fillRect(4, 15, 9, 7);
g.fillRect(13, 14, 8, 8);
g.fillRect(21, 15, 7, 7);
g.fillStyle(0x625765, 1);
g.fillRect(14, 5, 3, 3);
g.fillRect(21, 10, 3, 3);
g.generateTexture("clue-curls", 32, 26);
    // ZZZ
    g.clear();
    g.lineStyle(4, 0xb9c7e8, 1);
    g.beginPath(); g.moveTo(2, 3); g.lineTo(16, 3); g.lineTo(2, 15); g.lineTo(16, 15); g.closePath(); g.strokePath();
    g.generateTexture("zzz", 18, 18);

    // sparkle / dust
    g.clear();
    g.fillStyle(0xfff3c9, 1);
    g.fillTriangle(6, 0, 8, 6, 4, 6); g.fillTriangle(6, 12, 8, 6, 4, 6);
    g.fillTriangle(0, 6, 6, 4, 6, 8); g.fillTriangle(12, 6, 6, 4, 6, 8);
    g.generateTexture("sparkle", 12, 12);
    g.clear();
    g.fillStyle(0xd8c8bd, 0.7).fillCircle(5, 5, 5);
    g.generateTexture("dust", 10, 10);

    // poop obstacles for the first level
    g.clear();
    g.fillStyle(0x76513b, 1).fillEllipse(26, 20, 42, 25);
    g.fillStyle(0x8f6548, 1).fillEllipse(16, 17, 16, 15).fillEllipse(29, 10, 14, 14).fillEllipse(39, 18, 15, 15);
    g.fillStyle(0xfff9f4, 1).fillCircle(37, 17, 2);
    g.generateTexture("poop", 54, 34);

    // ball
    g.clear();
    g.fillStyle(0xc96883, 1).fillCircle(20, 20, 18);
    g.fillStyle(0xefb2c3, 1).fillCircle(14, 13, 6);
    g.lineStyle(3, 0xfff9f4, 1);
    g.beginPath(); g.arc(20, 20, 14, -0.6, 1.4); g.strokePath();
    g.lineStyle(2, 0xa04a63, 1).strokeCircle(20, 20, 18);
    g.generateTexture("ball", 40, 40);

    // flags
    g.clear();
    g.fillStyle(0x765444, 1).fillRect(2, 2, 4, 52);
    g.fillStyle(0xa8b69b, 1).fillTriangle(6, 4, 36, 12, 6, 24);
    g.generateTexture("flag", 38, 56);
    g.clear();
    g.fillStyle(0x765444, 1).fillRect(2, 2, 4, 52);
    g.fillStyle(0xefb2c3, 1).fillTriangle(6, 4, 36, 12, 6, 24);
    g.fillStyle(0xc96883, 1).fillCircle(20, 14, 4);
    g.generateTexture("flag-on", 38, 56);

    // sign
    g.clear();
    g.fillStyle(0x8a5a3b, 1).fillRect(20, 18, 6, 24);
    g.fillStyle(0xc98d5f, 1).fillRect(2, 2, 42, 22);
    g.lineStyle(2, 0x5b3a26, 1).strokeRect(2, 2, 42, 22);
    g.generateTexture("sign", 46, 42);

    // big door
    g.clear();
    g.fillStyle(0x5b3a26, 1);
    g.fillRect(4, 8, 82, 112);
    g.fillStyle(0x6b4632, 1).fillRect(8, 12, 74, 104);
    g.lineStyle(2, 0x4a2f22, 1);
    for (let x = 22; x < 82; x += 15) g.lineBetween(x, 14, x, 114);
    g.fillStyle(0xd9b24a, 1).fillCircle(70, 66, 5);
    g.fillStyle(0x4a2f22, 1).fillRect(8, 100, 74, 6);
    g.generateTexture("door-big", 90, 122);

    g.destroy();
  }
}

let game: Phaser.Game | null = null;

export function startGame(canvas: HTMLCanvasElement): void {
  stopGame();
  window.__GAME_READY__ = false;
  game = new Phaser.Game({
    type: Phaser.CANVAS,
    canvas,
    width: W,
    height: H,
    pixelArt: true,
    roundPixels: true,
    backgroundColor: "#292832",
    scale: {
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
      width: W,
      height: H,
    },
    physics: {
      default: "arcade",
      arcade: { gravity: { y: 1000, x: 0 }, debug: false },
    },
    scene: [PreloadScene, TitleScene, CutsceneScene, LevelScene, CrossyRoadScene, VictoryScene],
  });
  window.__game = game;
}

export function stopGame(): void {
  shared.inLevel = false;
  audio.stopMusic();
  if (game) {
    game.destroy(true);
    game = null;
  }
}
