import {
  BoxGeometry,
  CanvasTexture,
  Color,
  ConeGeometry,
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

    const sea = new Mesh(new CylinderGeometry(60, 60, 0.4, 48), flat("#1fb5c9"));
    sea.position.y = -0.45;
    sea.receiveShadow = true;
    s.add(sea);

    this.scene.add(this.boardGroup);
    this.rebuildBoard();
    this.decorate();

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

  private buildSpace(type: SpaceType, [x, z]: [number, number]): Group {
    const g = new Group();
    g.position.set(x, 0.1, z);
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

  /** Troca o mapa: casas, caminhos e construções. O cenário (mar, ilha, palmeiras) fica. */
  setBoard(board: BoardData): void {
    this.board = board;
    this.clearLabels();
    this.star.visible = false;
    this.rebuildBoard();
  }

  private rebuildBoard(): void {
    for (const c of [...this.boardGroup.children]) this.boardGroup.remove(c);
    this.buildingViews.clear();
    if (this.board.rules === "casinhas") this.buildVillageGround();
    else this.buildIslandGround();
    this.buildPaths();
    for (const sp of this.board.spaces) this.boardGroup.add(this.buildSpace(sp.type, sp.pos));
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
      const view = buildBuilding(b);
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

  /** Chão da ilha clássica: areia, grama em elipse e a lagoa do meio. */
  private buildIslandGround(): void {
    const island = new Mesh(new CylinderGeometry(1, 1.12, 0.6, 40), flat("#f6d58e"));
    island.scale.set(9, 1, 12);
    island.position.y = -0.3;
    island.receiveShadow = true;
    this.boardGroup.add(island);

    const grass = new Mesh(new CylinderGeometry(1, 1, 0.08, 40), flat("#8fd16a"));
    grass.scale.set(7.4, 1, 10.3);
    grass.position.y = 0.02;
    grass.receiveShadow = true;
    this.boardGroup.add(grass);

    const lagoon = new Mesh(new CylinderGeometry(1, 1, 0.1, 36), flat("#36c9d8"));
    lagoon.scale.set(4.6, 1, 7.2);
    lagoon.position.y = 0.04;
    lagoon.receiveShadow = true;
    this.boardGroup.add(lagoon);
    const lagoonSand = new Mesh(new CylinderGeometry(1, 1, 0.07, 36), flat("#f6d58e"));
    lagoonSand.scale.set(5.1, 1, 7.7);
    lagoonSand.position.y = 0.03;
    this.boardGroup.add(lagoonSand);
  }

  /**
   * Chão da Vila: um quarteirão de grama de cantos arredondados sobre a areia, uma pracinha de pedra
   * em cada canto de cima (onde ficam as Casas na Árvore) e o laguinho do Farol no meio, por baixo
   * da passarela.
   */
  private buildVillageGround(): void {
    const slab = (w: number, d: number, r: number, h: number, color: string, y: number) => {
      const sh = new Shape();
      const x0 = -w / 2;
      const z0 = -d / 2;
      sh.moveTo(x0 + r, z0);
      sh.lineTo(x0 + w - r, z0);
      sh.quadraticCurveTo(x0 + w, z0, x0 + w, z0 + r);
      sh.lineTo(x0 + w, z0 + d - r);
      sh.quadraticCurveTo(x0 + w, z0 + d, x0 + w - r, z0 + d);
      sh.lineTo(x0 + r, z0 + d);
      sh.quadraticCurveTo(x0, z0 + d, x0, z0 + d - r);
      sh.lineTo(x0, z0 + r);
      sh.quadraticCurveTo(x0, z0, x0 + r, z0);
      const m = new Mesh(new ExtrudeGeometry(sh, { depth: h, bevelEnabled: false }), flat(color));
      // A forma é desenhada em x/y; deitada no chão, y vira z.
      m.rotation.x = Math.PI / 2;
      m.position.y = y;
      m.receiveShadow = true;
      this.boardGroup.add(m);
      return m;
    };
    slab(18.4, 24, 3.2, 0.6, "#f6d58e", 0);
    slab(15.6, 21, 2.6, 0.08, "#8fd16a", 0.06);
    // Calçada do quarteirão de dentro, que a rua contorna.
    slab(9.2, 14.4, 1.4, 0.05, "#a6dc82", 0.09);
    const stone = flat("#e9dcc2");
    for (const b of this.board.buildings.filter((x) => x.kind === "casa_arvore")) {
      const plaza = new Mesh(new CylinderGeometry(1.35, 1.35, 0.06, 28), stone);
      plaza.position.set(b.pos[0], 0.1, b.pos[1]);
      plaza.receiveShadow = true;
      this.boardGroup.add(plaza);
    }
    const farol = this.board.buildings.find((x) => x.kind === "farol");
    if (farol) {
      const [fx, fz] = farol.pos;
      const pondSand = new Mesh(new CylinderGeometry(1, 1, 0.07, 36), flat("#f6d58e"));
      pondSand.scale.set(4.7, 1, 2.9);
      pondSand.position.set(fx, 0.1, fz + 1);
      this.boardGroup.add(pondSand);
      const pond = new Mesh(new CylinderGeometry(1, 1, 0.1, 36), flat("#36c9d8"));
      pond.scale.set(4.2, 1, 2.45);
      pond.position.set(fx, 0.12, fz + 1);
      pond.receiveShadow = true;
      this.boardGroup.add(pond);
      const islet = new Mesh(new CylinderGeometry(0.95, 1.05, 0.2, 24), flat("#f6d58e"));
      islet.position.set(fx, 0.14, fz);
      islet.receiveShadow = true;
      this.boardGroup.add(islet);
    }
  }

  private buildPaths(): void {
    const sand = flat("#fff1c9");
    const plank = flat("#b9824a");
    const bridgeIds = new Set(this.board.spaces.filter((s) => s.path === "bridge").map((s) => s.id));
    for (const s of this.board.spaces) {
      for (const n of s.next) {
        const to = this.board.spaces[n]!;
        const onBridge = bridgeIds.has(s.id) || bridgeIds.has(n);
        const [ax, az] = s.pos;
        const [bx, bz] = to.pos;
        const dist = Math.hypot(bx - ax, bz - az);
        const steps = Math.max(1, Math.floor(dist / 0.45));
        for (let i = 1; i < steps; i++) {
          const t = i / steps;
          const m = onBridge
            ? new Mesh(new BoxGeometry(0.75, 0.08, 0.18), plank)
            : new Mesh(new CylinderGeometry(0.11, 0.11, 0.05, 8), sand);
          m.position.set(ax + (bx - ax) * t, onBridge ? 0.22 : 0.08, az + (bz - az) * t);
          m.rotation.y = -Math.atan2(bz - az, bx - ax) + Math.PI / 2;
          m.receiveShadow = true;
          m.castShadow = onBridge;
          this.boardGroup.add(m);
        }
      }
    }
  }

  private decorate(): void {
    const trunk = flat("#a8743f");
    const leaf = flat("#3fae5a");
    const coco = flat("#6b4a2b");
    const palms: [number, number, number][] = [
      // Longe das ruas e das construções dos dois mapas.
      [-8.3, 0.9, 0.2],
      [8.3, -1.1, 1.1],
      [7.4, 6.8, 2.3],
      [-8.4, -6.6, 0.7],
      [-3.4, 10.9, 1.8],
      [4.1, -10.6, 2.8],
      [8.4, 1.4, 0.4],
      [-8.4, -1.5, 2.1],
    ];
    for (const [x, z, r] of palms) {
      const p = new Group();
      p.position.set(x, 0, z);
      p.rotation.y = r;
      const t = new Mesh(new CylinderGeometry(0.1, 0.16, 2.2, 6), trunk);
      t.position.y = 1.1;
      t.rotation.z = 0.18;
      t.castShadow = true;
      p.add(t);
      for (let i = 0; i < 5; i++) {
        const l = new Mesh(new ConeGeometry(0.28, 1.5, 4), leaf);
        l.position.set(0.2, 2.2, 0);
        l.rotation.set(0, (i / 5) * Math.PI * 2, 1.25);
        l.castShadow = true;
        p.add(l);
      }
      for (let i = 0; i < 3; i++) {
        const c2 = new Mesh(new DodecahedronGeometry(0.12), coco);
        c2.position.set(0.2 + Math.cos(i * 2) * 0.15, 2.05, Math.sin(i * 2) * 0.15);
        p.add(c2);
      }
      this.scene.add(p);
    }
    const rock = flat("#9aa3ad");
    for (const [x, z, s] of [
      [9.5, 8, 0.8],
      [-9.6, -6, 0.7],
    ] as const) {
      const r = new Mesh(new DodecahedronGeometry(s), rock);
      r.position.set(x, s * 0.4, z);
      r.castShadow = true;
      this.scene.add(r);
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
    return new Vector3(x + off, 0.27, z + (shared ? off * 0.3 : 0));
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
    this.star.position.set(x, 0, z);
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
      return new Vector3(x, 0, z);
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
      sprite.position.set(x, 1.2 + h / 2, anchors[i]!.z);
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
