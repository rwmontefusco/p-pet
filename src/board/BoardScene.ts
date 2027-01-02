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
  type Material,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type Object3D,
  PCFSoftShadowMap,
  PerspectiveCamera,
  RingGeometry,
  Scene,
  Shape,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  TorusGeometry,
  Vector3,
  WebGLRenderer,
} from "three";
import type { BoardData, BuildingState, CharacterId, ItemId, PlayerIndex, SpaceType } from "../core/types";
import { itemSvg } from "../ui/icons";
import { loadCharacter } from "./assets";
import { type BuildingView, buildBuilding, buildingLabel, NEUTRAL_ROOF } from "./buildings";

export const PLAYER_COLORS = ["#2f7cf6", "#f04848"] as const;

/** Distância da câmera que segue o bicho da vez. Era 11; o Rafael pediu um pouco mais longe. */
const FOCUS_DIST = 12.6;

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
  /** Bolha do Escudo em volta de cada bicho (visível enquanto ele estiver protegido). */
  private shields: (Mesh | null)[] = [null, null];
  private itemTextures = new Map<ItemId, CanvasTexture>();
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
    this.shields = [null, null];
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
    this.camDistTarget = FOCUS_DIST;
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

  // ---------------------------------------------------------------------------------------------
  // Animações dos itens: o item aparece sobre o bicho e depois o efeito acontece no tabuleiro.

  /**
   * Mostra o item `item` funcionando para o jogador `p`. `both` são as casas dos dois depois do
   * efeito (muda no Troca-Troca) e `amount` são as moedas puxadas pelo Ímã.
   */
  async itemFx(p: PlayerIndex, item: ItemId, both: [number, number], amount: number): Promise<void> {
    const piece = this.pieces[p];
    if (!piece) return;
    if (item === "troca_troca" || item === "ima") this.frameBoth();
    await this.itemToken(p, item);
    switch (item) {
      case "dado_duplo":
        await this.fxDoubleDice(p);
        break;
      case "troca_troca":
        await this.fxSwap(both);
        break;
      case "ima":
        await this.fxMagnet(p, amount);
        break;
      case "escudo":
        await this.fxShield(p);
        break;
    }
    this.focus(p);
  }

  /** Bolha do Escudo ligada ou desligada para cada jogador, sem animação. */
  setShields(on: [boolean, boolean]): void {
    for (const q of [0, 1] as PlayerIndex[]) {
      const b = this.shieldBubble(q);
      if (b) b.visible = on[q];
    }
  }

  /** O Escudo salvou o jogador: a bolha incha, brilha e estoura em pedacinhos. */
  async shieldPop(p: PlayerIndex): Promise<void> {
    const piece = this.pieces[p];
    const bubble = this.shieldBubble(p);
    if (!piece || !bubble) return;
    bubble.visible = true;
    const mat = bubble.material as MeshStandardMaterial;
    await this.tween(360 / this.speed, (t) => {
      bubble.scale.setScalar(1 + t * 0.35);
      mat.emissiveIntensity = 0.5 + t * 1.2;
    });
    bubble.visible = false;
    bubble.scale.setScalar(1);
    mat.emissiveIntensity = 0.5;
    mat.opacity = 0.32;
    await this.burst(piece.position.clone().setY(piece.position.y + 0.6), "#7ff0d6", 14, 1.6);
  }

  /** Câmera alta no meio dos dois bichos, para ver o efeito que vai de um ao outro. */
  private frameBoth(): void {
    const [a, b] = this.pieces;
    if (!a || !b) return;
    this.idleOrbit = false;
    this.focused = null;
    this.camTarget.copy(a.position).add(b.position).multiplyScalar(0.5);
    const dist = a.position.distanceTo(b.position);
    this.camDistTarget = Math.min(this.fitDistance(), Math.max(FOCUS_DIST, dist * 1.25 + 7));
  }

  /** Ficha do item que sobe do bicho girando e some num brilho. */
  private async itemToken(p: PlayerIndex, item: ItemId): Promise<void> {
    const piece = this.pieces[p]!;
    const tex = this.itemTexture(item);
    const sprite = new Sprite(new SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
    sprite.renderOrder = 10;
    const base = piece.position.clone();
    this.scene.add(sprite);
    const glow = new Mesh(
      new RingGeometry(0.2, 0.34, 32),
      new MeshBasicMaterial({ color: PLAYER_COLORS[p], transparent: true, depthWrite: false }),
    );
    glow.rotation.x = -Math.PI / 2;
    glow.position.set(base.x, 0.08, base.z);
    this.scene.add(glow);
    await this.tween(650 / this.speed, (t) => {
      sprite.position.set(base.x, base.y + 0.9 + t * 1.3, base.z);
      const sc = 0.2 + Math.sin(Math.min(1, t * 1.4) * Math.PI * 0.5) * 1.1;
      sprite.scale.set(sc, sc, 1);
      sprite.material.rotation = Math.sin(t * Math.PI * 2) * 0.25;
      glow.scale.setScalar(1 + t * 4);
      (glow.material as MeshBasicMaterial).opacity = 1 - t;
    });
    this.scene.remove(glow);
    this.dispose(glow);
    await this.tween(260 / this.speed, (t) => {
      const sc = 1.3 * (1 - t);
      sprite.scale.set(sc, sc, 1);
      sprite.material.opacity = 1 - t;
    });
    this.scene.remove(sprite);
    sprite.material.dispose();
  }

  /** Dado Duplo: dois dados saltam sobre o bicho, giram e caem nele. */
  private async fxDoubleDice(p: PlayerIndex): Promise<void> {
    const piece = this.pieces[p]!;
    const base = piece.position.clone();
    const dice = [PLAYER_COLORS[p], "#ffd23f"].map((c) => {
      const d = new Mesh(new BoxGeometry(0.5, 0.5, 0.5), flat(c));
      d.castShadow = true;
      this.scene.add(d);
      return d;
    });
    await this.tween(900 / this.speed, (t) => {
      dice.forEach((d, i) => {
        const side = i === 0 ? -1 : 1;
        const k = Math.sin(t * Math.PI);
        d.position.set(base.x + side * 0.7 * k, base.y + 0.8 + k * 1.8, base.z);
        d.rotation.set(t * 9 + i, t * 7, t * 5 + i);
        d.scale.setScalar(0.3 + k * 0.9);
      });
    });
    for (const d of dice) {
      this.scene.remove(d);
      this.dispose(d);
    }
    await Promise.all([this.celebrate(p), this.burst(base.clone().setY(base.y + 0.9), "#ffd23f", 10, 1.2)]);
  }

  /** Troca-Troca: os dois bichos sobem, cruzam no ar girando e caem na casa um do outro. */
  private async fxSwap(both: [number, number]): Promise<void> {
    const [a, b] = this.pieces;
    if (!a || !b) return;
    const from = [a.position.clone(), b.position.clone()];
    const to = [this.spot(0, both[0], both), this.spot(1, both[1], both)];
    const spin = [a.rotation.y, b.rotation.y];
    const trail: Mesh[] = [];
    const trailMat = new MeshBasicMaterial({ color: "#c9a8ff", transparent: true, opacity: 0.8 });
    const trailGeo = new SphereGeometry(0.09, 8, 6);
    let lastDrop = 0;
    await this.tween(1300 / this.speed, (t) => {
      [a, b].forEach((piece, i) => {
        const h = Math.sin(t * Math.PI) * 2.6;
        piece.position.lerpVectors(from[i]!, to[i]!, t);
        piece.position.y = from[i]!.y + h;
        piece.rotation.y = spin[i]! + t * Math.PI * 4;
      });
      if (t - lastDrop > 0.05) {
        lastDrop = t;
        for (const piece of [a, b]) {
          const dot = new Mesh(trailGeo, trailMat.clone());
          dot.position.copy(piece.position).setY(piece.position.y + 0.4);
          this.scene.add(dot);
          trail.push(dot);
        }
      }
      for (const dot of trail) {
        const m = dot.material as MeshBasicMaterial;
        m.opacity = Math.max(0, m.opacity - 0.03);
      }
    });
    for (const dot of trail) {
      this.scene.remove(dot);
      (dot.material as Material).dispose();
    }
    trailGeo.dispose();
    trailMat.dispose();
    a.rotation.y = spin[0]!;
    b.rotation.y = spin[1]!;
    this.place(0, both[0], both);
    await Promise.all([
      this.burst(to[0]!.clone().setY(0.5), "#a46bff", 8, 1),
      this.burst(to[1]!.clone().setY(0.5), "#a46bff", 8, 1),
    ]);
  }

  /** Ímã: um ímã aparece sobre quem usou e puxa moedas, uma a uma, do bicho do rival. */
  private async fxMagnet(p: PlayerIndex, amount: number): Promise<void> {
    const me = this.pieces[p]!;
    const rival = this.pieces[p === 0 ? 1 : 0]!;
    const magnet = new Group();
    const arc = new Mesh(new TorusGeometry(0.42, 0.14, 10, 20, Math.PI), flat("#ff5a5a"));
    magnet.add(arc);
    for (const side of [-1, 1]) {
      const tip = new Mesh(new BoxGeometry(0.28, 0.28, 0.28), flat("#e4ecf0"));
      tip.position.set(side * 0.42, -0.1, 0);
      magnet.add(tip);
    }
    magnet.position.copy(me.position).setY(me.position.y + 2);
    magnet.lookAt(rival.position.x, magnet.position.y, rival.position.z);
    // O arco é desenhado com as pontas para baixo; deitado, as pontas apontam para o rival.
    magnet.rotateX(-Math.PI / 2);
    magnet.scale.setScalar(0.01);
    this.scene.add(magnet);
    await this.tween(300 / this.speed, (t) => magnet.scale.setScalar(0.01 + t * 1.2));
    const n = Math.min(8, Math.max(0, amount));
    const coinGeo = new CylinderGeometry(0.18, 0.18, 0.06, 18);
    const coinMat = new MeshStandardMaterial({
      color: "#ffd23f",
      emissive: "#a86a00",
      emissiveIntensity: 0.35,
      metalness: 0.3,
      roughness: 0.4,
    });
    const coins = Array.from({ length: n }, () => {
      const c = new Mesh(coinGeo, coinMat);
      c.castShadow = true;
      c.visible = false;
      this.scene.add(c);
      return c;
    });
    const start = rival.position.clone().setY(rival.position.y + 0.8);
    const end = magnet.position.clone();
    const shake = rival.rotation.z;
    await this.tween(Math.max(700, 280 + n * 150) / this.speed, (t) => {
      magnet.position.y = me.position.y + 2 + Math.sin(t * Math.PI * 6) * 0.06;
      rival.rotation.z = shake + Math.sin(t * Math.PI * 10) * 0.12 * Math.sin(t * Math.PI);
      coins.forEach((c, i) => {
        const delay = n > 1 ? (i / (n - 1)) * 0.45 : 0;
        const u = Math.min(1, Math.max(0, (t - delay) / 0.55));
        c.visible = u > 0 && u < 1;
        c.position.lerpVectors(start, end, u);
        c.position.y += Math.sin(u * Math.PI) * 1.2;
        c.rotation.set(Math.PI / 2, u * 12, 0);
      });
    });
    rival.rotation.z = shake;
    for (const c of coins) this.scene.remove(c);
    coinGeo.dispose();
    coinMat.dispose();
    await Promise.all([
      this.tween(260 / this.speed, (t) => magnet.scale.setScalar(1.21 * (1 - t))),
      n > 0 ? this.burst(end.clone(), "#ffd23f", 10, 1.1) : Promise.resolve(),
      this.lament(p === 0 ? 1 : 0),
    ]);
    this.scene.remove(magnet);
    this.dispose(magnet);
  }

  /** Escudo: uma onda sai do chão e a bolha se forma em volta do bicho, e fica lá. */
  private async fxShield(p: PlayerIndex): Promise<void> {
    const piece = this.pieces[p]!;
    const bubble = this.shieldBubble(p)!;
    const wave = new Mesh(
      new RingGeometry(0.4, 0.55, 40),
      new MeshBasicMaterial({ color: "#26c99a", transparent: true, depthWrite: false }),
    );
    wave.rotation.x = -Math.PI / 2;
    wave.position.set(piece.position.x, 0.1, piece.position.z);
    this.scene.add(wave);
    bubble.visible = true;
    await this.tween(800 / this.speed, (t) => {
      wave.scale.setScalar(1 + t * 3);
      (wave.material as MeshBasicMaterial).opacity = 1 - t;
      const k = t < 0.7 ? t / 0.7 : 1 + Math.sin(((t - 0.7) / 0.3) * Math.PI) * 0.12;
      bubble.scale.setScalar(Math.max(0.01, k));
    });
    bubble.scale.setScalar(1);
    this.scene.remove(wave);
    this.dispose(wave);
  }

  /** Bolha presa ao bicho (dentro do grupo dele, então anda junto). Criada na primeira vez. */
  private shieldBubble(p: PlayerIndex): Mesh | null {
    const piece = this.pieces[p];
    if (!piece) return null;
    let b = this.shields[p];
    if (!b || b.parent !== piece) {
      b = new Mesh(
        new SphereGeometry(1, 28, 18),
        new MeshStandardMaterial({
          color: "#7ff0d6",
          emissive: "#26c99a",
          emissiveIntensity: 0.5,
          transparent: true,
          opacity: 0.32,
          roughness: 0.2,
          depthWrite: false,
        }),
      );
      // O bicho está em escala 0,75: raio 1 aqui fica uns 0,75 no tabuleiro.
      b.position.y = 0.75;
      b.visible = false;
      piece.add(b);
      this.shields[p] = b;
    }
    return b;
  }

  /** Estrelinhas que espirram de um ponto e somem. */
  private burst(at: Vector3, color: string, count: number, spread: number): Promise<void> {
    const geo = new SphereGeometry(0.07, 6, 4);
    const mat = new MeshBasicMaterial({ color, transparent: true });
    const parts = Array.from({ length: count }, (_, i) => {
      const m = new Mesh(geo, mat);
      const a = (i / count) * Math.PI * 2;
      const up = 0.6 + ((i * 37) % 10) / 10;
      m.userData.dir = new Vector3(Math.cos(a), up, Math.sin(a)).multiplyScalar(spread);
      this.scene.add(m);
      return m;
    });
    return this.tween(520 / this.speed, (t) => {
      for (const m of parts) {
        const d = m.userData.dir as Vector3;
        m.position.set(at.x + d.x * t, at.y + d.y * t - t * t * 0.8, at.z + d.z * t);
      }
      mat.opacity = 1 - t;
    }).then(() => {
      for (const m of parts) this.scene.remove(m);
      geo.dispose();
      mat.dispose();
    });
  }

  private itemTexture(item: ItemId): CanvasTexture {
    const cached = this.itemTextures.get(item);
    if (cached) return cached;
    const c = document.createElement("canvas");
    c.width = c.height = 256;
    const tex = new CanvasTexture(c);
    tex.colorSpace = SRGBColorSpace;
    const g = c.getContext("2d");
    if (g) {
      // Disco branco com borda; o desenho do item entra quando a imagem carrega.
      g.fillStyle = "#ffffff";
      g.beginPath();
      g.arc(128, 128, 120, 0, Math.PI * 2);
      g.fill();
      g.lineWidth = 10;
      g.strokeStyle = "#0d3446";
      g.stroke();
      const img = new Image();
      img.onload = () => {
        g.drawImage(img, 40, 40, 176, 176);
        tex.needsUpdate = true;
      };
      const svg = itemSvg(item).replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" ');
      img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    }
    this.itemTextures.set(item, tex);
    return tex;
  }

  private dispose(o: Object3D): void {
    o.traverse((x) => {
      const m = x as Mesh;
      if (m.geometry) m.geometry.dispose();
      const mat = m.material as Material | Material[] | undefined;
      if (Array.isArray(mat)) for (const mm of mat) mm.dispose();
      else mat?.dispose();
    });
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
