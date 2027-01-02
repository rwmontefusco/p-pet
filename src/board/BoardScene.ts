import {
  BoxGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DirectionalLight,
  DodecahedronGeometry,
  ExtrudeGeometry,
  Fog,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type Object3D,
  PCFSoftShadowMap,
  PerspectiveCamera,
  RingGeometry,
  Scene,
  Shape,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from "three";
import type { BoardData, BuildingState, CharacterId, PlayerIndex, SpaceType } from "../core/types";
import { loadCharacter } from "./assets";
import { type BuildingView, buildBuilding, buildingLabel, NEUTRAL_ROOF } from "./buildings";
import { buildIlhaScenery, buildVilaScenery, Terrain } from "./scenery";

export const PLAYER_COLORS = ["#2f7cf6", "#f04848"] as const;

const SPACE_COLORS: Record<SpaceType, string> = {
  start: "#ffffff",
  blue: "#3d8bff",
  red: "#ff5a5a",
  item: "#ffc928",
  luck: "#a46bff",
  shop: "#26c99a",
};
const SPACE_GLYPH: Partial<Record<SpaceType, string>> = { item: "?", luck: "!", shop: "$", start: "▶" };

const flat = (color: string): MeshStandardMaterial =>
  new MeshStandardMaterial({ color, roughness: 0.9, flatShading: true });

/**
 * Apresentação do tabuleiro em Three.js. Não conhece regras: o MatchFlow diz o que mostrar
 * (mover peça, mudar estrela, focar jogador) e espera as animações com await.
 */
export class BoardScene {
  readonly renderer: WebGLRenderer;
  private scene = new Scene();
  private camera = new PerspectiveCamera(38, 1, 0.1, 200);
  private pieces: (Object3D | null)[] = [null, null];
  private rings: Mesh[] = [];
  private star = new Group();
  private camTarget = new Vector3(0, 0, 0);
  private camLook = new Vector3(0, 0, 0);
  /** Partida em dois aparelhos: a câmera sempre do lado deste jogador. null = mesmo celular. */
  viewer: PlayerIndex | null = null;
  private camYaw = 0;
  private camYawTarget = 0;
  private camDist = 17;
  private camDistTarget = 17;
  private idleOrbit = true;
  private focused: PlayerIndex | null = null;
  private boardGroup = new Group();
  private sceneryGroup = new Group();
  private terrain = new Terrain(undefined);
  private buildingViews = new Map<string, BuildingView>();
  private labels: Sprite[] = [];
  private running = false;
  private last = 0;
  speed = 1;

  constructor(
    private canvas: HTMLCanvasElement,
    private board: BoardData,
  ) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFSoftShadowMap;
    this.scene.background = new Color("#7fd6e6");
    this.scene.fog = new Fog("#7fd6e6", 60, 170);
    this.buildWorld();
    this.resize();
    window.addEventListener("resize", () => this.resize());
  }

  private buildWorld(): void {
    const s = this.scene;
    s.add(new HemisphereLight("#fff6e0", "#3aa6b9", 1.6));
    const sun = new DirectionalLight("#fff2d6", 2.2);
    sun.position.set(8, 16, 10);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    const c = sun.shadow.camera;
    c.left = -14;
    c.right = 14;
    c.top = 14;
    c.bottom = -14;
    s.add(sun);

    this.scene.add(this.sceneryGroup);
    this.scene.add(this.boardGroup);
    this.rebuildBoard();

    const starShape = new Shape();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? 0.42 : 0.18;
      const a = Math.PI / 2 + (i * Math.PI) / 5;
      if (i === 0) starShape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else starShape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    const starMesh = new Mesh(
      new ExtrudeGeometry(starShape, {
        depth: 0.12,
        bevelEnabled: true,
        bevelSize: 0.03,
        bevelThickness: 0.03,
      }),
      new MeshStandardMaterial({
        color: "#ffd23f",
        emissive: "#a86a00",
        emissiveIntensity: 0.4,
        roughness: 0.4,
      }),
    );
    starMesh.castShadow = true;
    starMesh.position.y = 1.9;
    this.star.add(starMesh);
    const pole = new Mesh(new CylinderGeometry(0.04, 0.04, 1.4, 6), flat("#fff4c2"));
    pole.position.y = 0.9;
    this.star.add(pole);
    this.star.visible = false;
    this.scene.add(this.star);
  }

  /** Altura do chão de uma casa (platôs). */
  private spaceH(id: number): number {
    return this.board.spaces[id]?.h ?? 0;
  }

  private buildSpace(type: SpaceType, [x, z]: [number, number], h: number): Group {
    const g = new Group();
    g.position.set(x, 0.1 + h, z);
    const base = new Mesh(new CylinderGeometry(0.58, 0.62, 0.2, 16), flat("#fffaf0"));
    base.receiveShadow = true;
    base.castShadow = true;
    g.add(base);
    const top = new Mesh(new CylinderGeometry(0.5, 0.5, 0.05, 16), [
      flat(SPACE_COLORS[type]),
      new MeshBasicMaterial({ map: this.glyphTexture(type), transparent: false }),
      flat(SPACE_COLORS[type]),
    ]);
    top.position.y = 0.12;
    g.add(top);
    return g;
  }

  private glyphTexture(type: SpaceType): CanvasTexture {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const x = c.getContext("2d")!;
    x.fillStyle = SPACE_COLORS[type];
    x.fillRect(0, 0, 128, 128);
    const glyph = SPACE_GLYPH[type];
    if (type === "start") {
      x.fillStyle = "#ffd23f";
      x.beginPath();
      x.arc(64, 64, 40, 0, Math.PI * 2);
      x.fill();
    }
    if (glyph) {
      x.fillStyle = type === "start" ? "#1b3a4b" : "#ffffff";
      x.font = "bold 70px Fredoka, sans-serif";
      x.textAlign = "center";
      x.textBaseline = "middle";
      x.fillText(glyph, 64, 70);
    } else {
      x.fillStyle = "rgba(255,255,255,.45)";
      x.beginPath();
      x.arc(64, 64, 18, 0, Math.PI * 2);
      x.fill();
    }
    const tex = new CanvasTexture(c);
    tex.colorSpace = SRGBColorSpace;
    return tex;
  }

  /** Troca o mapa: casas, caminhos, construções e o cenário do tema (ilha ou vila). */
  setBoard(board: BoardData): void {
    this.board = board;
    this.clearLabels();
    this.star.visible = false;
    this.rebuildBoard();
  }

  private rebuildBoard(): void {
    for (const c of [...this.boardGroup.children]) this.boardGroup.remove(c);
    for (const c of [...this.sceneryGroup.children]) this.sceneryGroup.remove(c);
    this.buildingViews.clear();
    const sc = this.board.scenery;
    const built = sc?.theme === "vila" ? buildVilaScenery(sc) : buildIlhaScenery();
    this.sceneryGroup.add(built.group);
    this.scene.background = new Color(built.look.sky);
    this.scene.fog = new Fog(built.look.sky, built.look.fogNear, built.look.fogFar);
    this.terrain = new Terrain(sc);
    this.buildPaths();
    for (const sp of this.board.spaces) this.boardGroup.add(this.buildSpace(sp.type, sp.pos, sp.h ?? 0));
    const rock = flat("#9aa3ad");
    if (this.board.rules === "classic") {
      for (const [x, z, sz] of [
        [-2, 0.5, 0.5],
        [2.6, 3, 0.35],
        [1.5, -2, 0.45],
      ] as const) {
        const r = new Mesh(new DodecahedronGeometry(sz), rock);
        r.position.set(x, sz * 0.4, z);
        r.castShadow = true;
        this.boardGroup.add(r);
      }
    }
    for (const b of this.board.buildings) {
      const view = buildBuilding(b, this.spaceH(b.lotSpaceId));
      this.buildingViews.set(b.id, view);
      this.boardGroup.add(view.group);
    }
  }

  /** Mostra dono (cor do telhado e da placa), estrelas e depósito de cada construção. */
  setBuildings(state: Record<string, BuildingState>): void {
    for (const [id, view] of this.buildingViews) {
      const st = state[id];
      if (!st) continue;
      const color = st.owner === null ? NEUTRAL_ROOF : PLAYER_COLORS[st.owner];
      for (const m of view.ownerMats) m.color.set(color);
      const key = `${st.owner}:${st.value}:${st.stars}`;
      if (view.labelKey === key) continue;
      view.labelKey = key;
      if (view.label) {
        view.group.remove(view.label);
        view.label.material.map?.dispose();
        view.label.material.dispose();
      }
      const def = this.board.buildings.find((b) => b.id === id)!;
      view.label = buildingLabel(st.stars, st.owner === null ? def.minPrice : st.value, st.owner);
      view.label.position.y = view.top + 0.7;
      view.group.add(view.label);
    }
  }

  /** Pulinho e giro da construção que acabou de mudar de dono. */
  claim(id: string): Promise<void> {
    const view = this.buildingViews.get(id);
    if (!view) return Promise.resolve();
    const g = view.group;
    const y = g.position.y;
    return this.tween(900 / this.speed, (t) => {
      g.position.y = y + Math.sin(t * Math.PI) * 0.8;
      g.rotation.y = t * Math.PI * 2;
      const sq = 1 + Math.sin(t * Math.PI * 3) * 0.08 * (1 - t);
      g.scale.set(sq, 1 / sq, sq);
    }).then(() => {
      g.position.y = y;
      g.rotation.y = 0;
      g.scale.setScalar(1);
    });
  }

  private buildPaths(): void {
    const sand = flat("#fff1c9");
    const plank = flat("#b9824a");
    const rail = flat("#8a5a34");
    const stone = flat("#e3d3b0");
    const stoneEdge = flat("#c4ad84");
    const bridgeIds = new Set(this.board.spaces.filter((s) => s.path === "bridge").map((s) => s.id));
    for (const s of this.board.spaces) {
      for (const n of s.next) {
        const to = this.board.spaces[n]!;
        const [ax, az] = s.pos;
        const [bx, bz] = to.pos;
        const ha = s.h ?? 0;
        const hb = to.h ?? 0;
        const dist = Math.hypot(bx - ax, bz - az);
        const yaw = -Math.atan2(bz - az, bx - ax) + Math.PI / 2;
        const at = (t: number) => [ax + (bx - ax) * t, az + (bz - az) * t] as const;
        if (Math.abs(ha - hb) > 0.3) {
          this.buildStairs(s.id, n, dist, yaw, stone, stoneEdge, sand);
          continue;
        }
        const onBridge = bridgeIds.has(s.id) || bridgeIds.has(n);
        const steps = Math.max(1, Math.floor(dist / 0.45));
        for (let i = 1; i < steps; i++) {
          const t = i / steps;
          const [x, z] = at(t);
          const overWater = !onBridge && this.terrain.overWater(x, z);
          const plankStep = onBridge || overWater;
          const m = plankStep
            ? new Mesh(new BoxGeometry(0.85, 0.08, 0.2), plank)
            : new Mesh(new CylinderGeometry(0.11, 0.11, 0.05, 8), sand);
          m.position.set(x, (plankStep ? 0.22 : 0.08) + ha, z);
          m.rotation.y = yaw;
          m.receiveShadow = true;
          m.castShadow = plankStep;
          this.boardGroup.add(m);
          if (overWater) {
            // Ponte do riacho: corrimão dos dois lados.
            for (const side of [-1, 1]) {
              const post = new Mesh(new BoxGeometry(0.07, 0.42, 0.07), rail);
              const ox = Math.cos(yaw) * 0.45 * side;
              const oz = -Math.sin(yaw) * 0.45 * side;
              post.position.set(x + ox, 0.4 + ha, z + oz);
              post.castShadow = true;
              this.boardGroup.add(post);
            }
          }
        }
      }
    }
  }

  /**
   * Escada entre duas casas de alturas diferentes: anda plano em cima até a beira do platô,
   * desce em degraus e segue plano embaixo. Cada degrau vai até o chão, para não ficar flutuando.
   */
  private buildStairs(
    fromId: number,
    toId: number,
    dist: number,
    yaw: number,
    stone: MeshStandardMaterial,
    edge: MeshStandardMaterial,
    sand: MeshStandardMaterial,
  ): void {
    const a = this.board.spaces[fromId]!;
    const b = this.board.spaces[toId]!;
    const ha = a.h ?? 0;
    const hb = b.h ?? 0;
    const hi = Math.max(ha, hb);
    const lo = Math.min(ha, hb);
    // t medido a partir da casa de cima.
    const [ux, uz] = ha >= hb ? a.pos : b.pos;
    const [dx, dz] = ha >= hb ? b.pos : a.pos;
    const pt = (t: number) => [ux + (dx - ux) * t, uz + (dz - uz) * t] as const;
    let tEdge = 0.15;
    for (let i = 0; i <= 40; i++) {
      const t = i / 40;
      const [x, z] = pt(t);
      if (this.terrain.height(x, z) >= hi - 0.01) tEdge = t;
      else if (t > 0.1) break;
    }
    const run = Math.min(0.85 - tEdge, ((hi - lo) * 1.7) / dist);
    const tBottom = Math.min(0.9, tEdge + Math.max(run, 0.12));
    const yAt = (t: number) =>
      t <= tEdge ? hi : t >= tBottom ? lo : hi - ((t - tEdge) / (tBottom - tEdge)) * (hi - lo);
    const steps = Math.max(2, Math.ceil((hi - lo) / 0.15));
    for (let i = 0; i < steps; i++) {
      const t0 = tEdge + ((tBottom - tEdge) * i) / steps;
      const t1 = tEdge + ((tBottom - tEdge) * (i + 1)) / steps;
      const tm = (t0 + t1) / 2;
      const [x, z] = pt(tm);
      const top = yAt(t0) - (hi - lo) / steps / 2;
      const floor = Math.min(this.terrain.height(x, z), top - 0.1);
      const depth = Math.max(0.12, (t1 - t0) * dist + 0.04);
      const m = new Mesh(new BoxGeometry(0.95, top - floor + 0.06, depth), i % 2 ? stone : edge);
      m.position.set(x, (top + floor) / 2 + 0.03, z);
      m.rotation.y = yaw;
      m.castShadow = true;
      m.receiveShadow = true;
      this.boardGroup.add(m);
    }
    // Trechos planos antes e depois da escada.
    for (const [t0, t1, y] of [
      [0, tEdge, hi],
      [tBottom, 1, lo],
    ] as const) {
      const len = (t1 - t0) * dist;
      const n = Math.floor(len / 0.45);
      for (let i = 1; i < n; i++) {
        const [x, z] = pt(t0 + ((t1 - t0) * i) / n);
        const d = new Mesh(new CylinderGeometry(0.11, 0.11, 0.05, 8), sand);
        d.position.set(x, y + 0.08, z);
        d.receiveShadow = true;
        this.boardGroup.add(d);
      }
    }
  }

  /** Cria as duas peças. Chame uma vez por partida. */
  async setPlayers(chars: [CharacterId, CharacterId], spaces: [number, number]): Promise<void> {
    for (const p of this.pieces) if (p) this.scene.remove(p);
    for (const r of this.rings) this.scene.remove(r);
    this.rings = [];
    const models = await Promise.all(chars.map((c) => loadCharacter(c)));
    models.forEach((m, i) => {
      const holder = new Group();
      holder.add(m);
      const ring = new Mesh(
        new RingGeometry(0.34, 0.46, 24),
        new MeshBasicMaterial({ color: PLAYER_COLORS[i as PlayerIndex] }),
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.04;
      holder.add(ring);
      holder.scale.setScalar(0.75);
      this.scene.add(holder);
      this.pieces[i] = holder;
      this.place(i as PlayerIndex, spaces[i as PlayerIndex], spaces);
    });
  }

  private spot(p: PlayerIndex, spaceId: number, both: [number, number] | null): Vector3 {
    const [x, z] = this.board.spaces[spaceId]!.pos;
    const shared = both !== null && both[0] === both[1];
    const off = shared ? (p === 0 ? -0.28 : 0.28) : 0;
    return new Vector3(x + off, 0.27 + this.spaceH(spaceId), z + (shared ? off * 0.3 : 0));
  }

  place(p: PlayerIndex, spaceId: number, both: [number, number]): void {
    const piece = this.pieces[p];
    if (!piece) return;
    piece.position.copy(this.spot(p, spaceId, both));
    for (const q of [0, 1] as PlayerIndex[]) {
      const other = this.pieces[q];
      if (other && q !== p) other.position.copy(this.spot(q, both[q], both));
    }
  }

  /** Pulo de uma casa para outra. */
  hop(p: PlayerIndex, spaceId: number, both: [number, number]): Promise<void> {
    const piece = this.pieces[p];
    if (!piece) return Promise.resolve();
    const from = piece.position.clone();
    const to = this.spot(p, spaceId, both);
    piece.lookAt(to.x, piece.position.y, to.z);
    const dur = 260 / this.speed;
    return this.tween(dur, (t) => {
      piece.position.lerpVectors(from, to, t);
      piece.position.y = from.y + Math.sin(t * Math.PI) * 0.6;
      const squash = 1 + Math.sin(t * Math.PI) * 0.08;
      piece.scale.set(0.75 / squash, 0.75 * squash, 0.75 / squash);
    }).then(() => {
      piece.scale.setScalar(0.75);
      this.place(p, spaceId, both);
    });
  }

  celebrate(p: PlayerIndex): Promise<void> {
    const piece = this.pieces[p];
    if (!piece) return Promise.resolve();
    const y = piece.position.y;
    const r = piece.rotation.y;
    return this.tween(700 / this.speed, (t) => {
      piece.position.y = y + Math.abs(Math.sin(t * Math.PI * 2)) * 0.5;
      piece.rotation.y = r + t * Math.PI * 2;
    });
  }

  /** Lamentar: o bicho murcha e balança a cabeça. */
  lament(p: PlayerIndex): Promise<void> {
    const piece = this.pieces[p];
    if (!piece) return Promise.resolve();
    const r = piece.rotation.z;
    return this.tween(800 / this.speed, (t) => {
      const k = Math.sin(t * Math.PI);
      piece.scale.set(0.75 * (1 + k * 0.12), 0.75 * (1 - k * 0.25), 0.75 * (1 + k * 0.12));
      piece.rotation.z = r + Math.sin(t * Math.PI * 4) * 0.25 * k;
    }).then(() => {
      piece.scale.setScalar(0.75);
      piece.rotation.z = r;
    });
  }

  setStar(spaceId: number): void {
    if (spaceId < 0) {
      this.star.visible = false;
      return;
    }
    const [x, z] = this.board.spaces[spaceId]!.pos;
    this.star.position.set(x, this.spaceH(spaceId), z);
    this.star.visible = true;
  }

  /** Câmera segue o bicho da vez e gira 180° na vez do jogador 2 (que senta do outro lado). */
  focus(p: PlayerIndex): void {
    this.idleOrbit = false;
    this.focused = p;
    const piece = this.pieces[p];
    if (piece) this.camTarget.copy(piece.position);
    this.camYawTarget = (this.viewer ?? p) === 0 ? 0 : Math.PI;
    this.camDistTarget = 11;
  }

  /** Distância de câmera para o tabuleiro inteiro caber na tela, em retrato ou paisagem. */
  private fitDistance(rotating = false): number {
    const xs = this.board.spaces.map((sp) => Math.abs(sp.pos[0]));
    const zs = this.board.spaces.map((sp) => Math.abs(sp.pos[1]));
    let halfW = Math.max(...xs) + 2.2;
    let halfD = Math.max(...zs) + 2.2;
    if (rotating) halfW = halfD = Math.max(halfW, halfD);
    const vHalf = ((this.camera.fov / 2) * Math.PI) / 180;
    const hHalf = Math.atan(Math.tan(vHalf) * this.camera.aspect);
    // O tabuleiro é visto de cima em ângulo: a profundidade aparece achatada (~0,8).
    const needed = Math.max(halfW / Math.tan(hHalf), (halfD * 0.8) / Math.tan(vHalf));
    const portrait = this.camera.aspect < 1;
    return needed / 1.05 / (portrait ? 1 : 0.75);
  }

  /** Mapa inteiro parado, virado para quem joga, com etiquetas sobre os caminhos da escolha. */
  mapView(p: PlayerIndex, labels: { spaceId: number; text: string }[]): void {
    this.idleOrbit = false;
    this.focused = null;
    this.camTarget.set(0, 0, 0);
    this.camYawTarget = (this.viewer ?? p) === 0 ? 0 : Math.PI;
    this.camDistTarget = this.fitDistance();
    this.clearLabels();
    // Âncora de cada etiqueta: duas casas adiante no caminho, afastadas uma da outra para não se cobrirem.
    const anchors = labels.map((l) => {
      let id = l.spaceId;
      for (let i = 0; i < 2; i++) id = this.board.spaces[id]!.next[0]!;
      const [x, z] = this.board.spaces[id]!.pos;
      return new Vector3(x, this.spaceH(id), z);
    });
    const h = this.camDistTarget * 0.026;
    const sprites = labels.map((l) => this.labelSprite(l.text, p, h));
    if (anchors.length === 2) {
      const need = (sprites[0]!.scale.x + sprites[1]!.scale.x) / 2 + 0.6;
      const mid = anchors[0]!.clone().add(anchors[1]!).multiplyScalar(0.5);
      for (const a of anchors) {
        const dir = a.clone().sub(mid);
        const len = dir.length() || 1;
        a.add(dir.multiplyScalar(Math.max(0, need / 2 - len) / len));
      }
    }
    // Mantém a etiqueta inteira dentro da tela (a câmera olha de frente, então a largura é o eixo x).
    const halfView = Math.max(...this.board.spaces.map((sp) => Math.abs(sp.pos[0]))) + 1.6;
    sprites.forEach((sprite, i) => {
      const lim = Math.max(0, halfView - sprite.scale.x / 2);
      const x = Math.max(-lim, Math.min(lim, anchors[i]!.x));
      sprite.position.set(x, anchors[i]!.y + 1.2 + h / 2, anchors[i]!.z);
      this.labels.push(sprite);
      this.scene.add(sprite);
    });
  }

  clearLabels(): void {
    for (const s of this.labels) {
      this.scene.remove(s);
      s.material.map?.dispose();
      s.material.dispose();
    }
    this.labels = [];
  }

  private labelSprite(text: string, p: PlayerIndex, h: number): Sprite {
    const c = document.createElement("canvas");
    const x = c.getContext("2d")!;
    const font = "700 44px Fredoka, system-ui, sans-serif";
    x.font = font;
    const w = Math.ceil(x.measureText(text).width) + 48;
    c.width = w;
    c.height = 84;
    x.font = font;
    x.fillStyle = "#ffffff";
    x.strokeStyle = PLAYER_COLORS[p];
    x.lineWidth = 8;
    x.beginPath();
    x.roundRect(4, 4, w - 8, 76, 30);
    x.fill();
    x.stroke();
    x.fillStyle = "#0d3446";
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.fillText(text, w / 2, 45);
    const tex = new CanvasTexture(c);
    tex.colorSpace = SRGBColorSpace;
    const sprite = new Sprite(new SpriteMaterial({ map: tex, depthTest: false }));
    sprite.renderOrder = 10;
    sprite.scale.set((h * w) / 84, h, 1);
    return sprite;
  }

  overview(): void {
    this.idleOrbit = true;
    this.focused = null;
    this.camTarget.set(0, 0, 0);
    this.camDistTarget = this.fitDistance(true);
  }

  private tween(ms: number, fn: (t: number) => void): Promise<void> {
    return new Promise((resolve) => {
      const start = performance.now();
      const tick = (now: number) => {
        const t = Math.min(1, (now - start) / ms);
        fn(t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
        if (t < 1) requestAnimationFrame(tick);
        else resolve();
      };
      requestAnimationFrame(tick);
    });
  }

  resize(): void {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    const loop = (now: number) => {
      if (!this.running) return;
      const dt = Math.min(0.05, (now - this.last) / 1000);
      this.last = now;
      this.update(dt, now / 1000);
      this.renderer.render(this.scene, this.camera);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  stop(): void {
    this.running = false;
  }

  private update(dt: number, time: number): void {
    const k = 1 - Math.exp(-dt * 3.5);
    if (this.idleOrbit) this.camYawTarget += dt * 0.08;
    else if (this.focused !== null) {
      const piece = this.pieces[this.focused];
      if (piece) this.camTarget.copy(piece.position);
    }
    let dy = this.camYawTarget - this.camYaw;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    this.camYaw += dy * k;
    this.camDist += (this.camDistTarget - this.camDist) * k;
    this.camLook.lerp(this.camTarget, k);
    const portrait = this.camera.aspect < 1;
    const d = this.camDist * (portrait ? 1 : 0.75);
    this.camera.position.set(
      this.camLook.x + Math.sin(this.camYaw) * d * 0.62,
      this.camLook.y + d * 0.85,
      this.camLook.z + Math.cos(this.camYaw) * d * 0.62,
    );
    this.camera.lookAt(this.camLook);
    const starMesh = this.star.children[0];
    if (starMesh) {
      starMesh.rotation.y = time * 1.6;
      starMesh.position.y = 1.9 + Math.sin(time * 2) * 0.12;
    }
  }
}
