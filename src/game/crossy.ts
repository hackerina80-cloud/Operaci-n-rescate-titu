/** Crossy Road-inspired street crossing between the poop trail and the tower approach. */
import Phaser from "phaser";
import { audio } from "./audio";

const W = 960, H = 540, TILE = 64;
type Lane = { y: number; speed: number; cars: Phaser.GameObjects.Rectangle[] };

export class CrossyRoadScene extends Phaser.Scene {
  private player!: Phaser.GameObjects.Image;
  private lanes: Lane[] = [];
  private gridX = 7;
  private gridRow = 0;
  private moving = false;
  private hit = false;
  private hint!: Phaser.GameObjects.Text;
  private lastStep = 0;
  constructor() { super("crossy"); }

  create(): void {
    this.lanes = [];
this.gridX = 7;
this.gridRow = 0;
this.moving = false;
this.hit = false;
this.lastStep = 0;
    this.cameras.main.setBackgroundColor("#a8b69b");
    // City blocks and safe sidewalks
    this.add.rectangle(W/2, H/2, W, H, 0x91a77d);
    this.add.rectangle(W/2, 270, W, 360, 0x55515b);
    for (let y of [90, 450]) {
      this.add.rectangle(W/2, y, W, 84, 0xc8b9a8);
      for (let x=18; x<W; x+=72) this.add.rectangle(x, y, 28, 5, 0xf8ede4, 0.8);
    }
    // Lane separators and dashed markings
    for (let y of [150, 222, 294, 366]) {
      this.add.rectangle(W/2, y, W, 3, 0xf8ede4, 0.65);
      for (let x=20; x<W; x+=90) this.add.rectangle(x, y, 42, 4, 0xfff9f4, 0.7);
    }
    // Little city scenery
    this.add.rectangle(92, 42, 150, 52, 0x765c68).setStrokeStyle(3, 0x514454);
    this.add.rectangle(858, 42, 150, 52, 0x8d7668).setStrokeStyle(3, 0x514454);
    this.add.text(92, 42, "PANADERÍA", { fontFamily: "monospace", fontSize: "13px", color: "#fff9f4" }).setOrigin(.5);
    this.add.text(858, 42, "PLAZA", { fontFamily: "monospace", fontSize: "13px", color: "#fff9f4" }).setOrigin(.5);
    this.add.text(480, 34, "¡CRUZÁ CON CUIDADO!", { fontFamily: "monospace", fontSize: "18px", color: "#292832", fontStyle: "bold" }).setOrigin(.5);

    const laneDefs = [
      { y: 150, speed: 125, color: 0xd17b64, count: 4 },
      { y: 222, speed: -185, color: 0x6686a7, count: 3 },
      { y: 294, speed: 235, color: 0xd5b45e, count: 4 },
      { y: 366, speed: -145, color: 0x8e729a, count: 3 },
    ];
    for (const def of laneDefs) {
      const cars: Phaser.GameObjects.Rectangle[] = [];
      for (let i=0; i<def.count; i++) {
        const x = 70 + i * (W / def.count);
        const car = this.add.rectangle(x, def.y, 72, 34, def.color).setStrokeStyle(3, 0x292832).setDepth(4);
        this.add.rectangle(x + (def.speed > 0 ? -17 : 17), def.y, 13, 22, 0xf8ede4).setDepth(5);
        cars.push(car);
      }
      this.lanes.push({ y: def.y, speed: def.speed, cars });
    }
    this.player = this.add.image(W/2, 488, "agus-idle").setScale(0.38).setDepth(10);
    this.add.text(18, H-26, "Flechas / WASD: moverte · Celular: usá los botones", { fontFamily: "monospace", fontSize: "12px", color: "#292832", backgroundColor: "#fff9f4cc", padding: {x:8,y:5} }).setDepth(20);
    this.hint = this.add.text(W/2, 504, "", { fontFamily: "monospace", fontSize: "15px", color: "#fff9f4", backgroundColor: "#292832dd", padding: {x:10,y:7} }).setOrigin(.5).setDepth(30);

    const keys = this.input.keyboard!;
    keys.on("keydown-UP", () => this.step(0, 1)); keys.on("keydown-W", () => this.step(0, 1));
    keys.on("keydown-DOWN", () => this.step(0, -1)); keys.on("keydown-S", () => this.step(0, -1));
    keys.on("keydown-LEFT", () => this.step(-1, 0)); keys.on("keydown-A", () => this.step(-1, 0));
    keys.on("keydown-RIGHT", () => this.step(1, 0)); keys.on("keydown-D", () => this.step(1, 0));
    this.makeTouchControls();
    const mute = this.add.text(916, 24, "♪", { fontFamily: "monospace", fontSize: "24px", color: "#fff9f4", backgroundColor: "#292832cc", padding: {x:8,y:4} }).setOrigin(.5).setDepth(40).setInteractive();
    mute.on("pointerdown", () => audio.toggleMuted());
    this.input.keyboard?.on("keydown-M", () => audio.toggleMuted());
    this.add.image(760, 450, "lola").setScale(.19).setDepth(2).setAlpha(.95);
    this.add.image(850, 450, "booster").setScale(.2).setDepth(2).setAlpha(.95);
    this.add.text(806, 408, "¡JAJA, CRUZÁ!", { fontFamily: "monospace", fontSize: "10px", color: "#292832" }).setOrigin(.5).setDepth(8);
    audio.startMusic("mountain");
    this.cameras.main.fadeIn(450);
  }

  private makeTouchControls(): void {
    const specs: [number,number,string,number,number][] = [[810,454,"▲",0,1],[810,514,"▼",0,-1],[750,484,"◀",-1,0],[870,484,"▶",1,0]];
    for (const [x,y,label,dx,dy] of specs) {
      const b=this.add.container(x,y).setDepth(40);
      b.add(this.add.rectangle(0,0,58,50,0x292832,.88).setStrokeStyle(2,0xefb2c3));
      b.add(this.add.text(0,0,label,{fontFamily:"monospace",fontSize:"18px",color:"#fff9f4"}).setOrigin(.5));
      b.setSize(58,50).setInteractive();
      b.on("pointerdown",()=>this.step(dx,dy));
    }
  }

  private step(dx:number,dy:number): void {
    if (this.hit || this.moving || this.time.now-this.lastStep<90) return;
    this.lastStep=this.time.now;
    const nx=Phaser.Math.Clamp(this.gridX+dx,0,14), nr=Phaser.Math.Clamp(this.gridRow+dy,0,6);
    if (nx===this.gridX && nr===this.gridRow) return;
    this.gridX=nx; this.gridRow=nr; this.moving=true; audio.play("jump");
    const targetX=480+(this.gridX-7)*TILE, targetY=488-this.gridRow*64;
    this.tweens.add({targets:this.player,x:targetX,y:targetY,duration:105,ease:"Quad.easeOut",onComplete:()=>{this.moving=false;}});
    if (this.gridRow>=6) {
      this.hint.setText("¡UFFF! ¡ESO ESTUVO CERCA!");
      this.time.delayedCall(900,()=>this.scene.start("level",{level:1}));
    }
  }

  update(_t:number,delta:number):void {
    if (this.hit || this.gridRow===6) return;
    for (const lane of this.lanes) {
      for (const car of lane.cars) {
        car.x += lane.speed*delta/1000;
        if (car.x>W+55) car.x=-55;
        if (car.x<-55) car.x=W+55;
        const py=this.player.y;
        if (Math.abs(py-lane.y)<23 && Math.abs(this.player.x-car.x)<47) this.crash();
      }
    }
  }

  private crash():void {
    if(this.hit)return; this.hit=true; audio.play("hurt"); this.cameras.main.shake(250,.012);
    this.hint.setText("¡AY! ¡CASI ME PISA! · REINTENTAR");
    const retry=this.add.text(W/2,270,"TOCÁ PARA VOLVER A INTENTAR",{fontFamily:"monospace",fontSize:"18px",color:"#fff9f4",backgroundColor:"#292832",padding:{x:16,y:12}}).setOrigin(.5).setDepth(50).setInteractive();
    retry.on("pointerdown",()=>this.scene.restart());
    this.input.keyboard?.once("keydown-SPACE",()=>this.scene.restart());
  }
}
