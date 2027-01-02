import {
  BoxGeometry,
  CatmullRomCurve3,
  CircleGeometry,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  Shape,
  SphereGeometry,
  TorusGeometry,
  Vector2,
  Vector3,
} from "three";
import type { BoardScenery, PropDef } from "../core/types";
import { buildBone } from "./buildings";

const flat = (color: string): MeshStandardMaterial =>
  new MeshStandardMaterial({ color, roughness: 0.9, flatShading: true });

function add(g: Group, mesh: Mesh, x: number, y: number, z: number, shadow = true): Mesh {
  mesh.position.set(x, y, z);
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  g.add(mesh);
  return mesh;
}

export interface SceneryLook {
  sky: string;
  fogNear: number;
  fogFar: number;
}

/** Ilha de sempre: mar, ilha de areia, grama, lagoa no meio, palmeiras e pedras. */
export function buildIlhaScenery(): { group: Group; look: SceneryLook } {
  const s = new Group();
  const sea = new Mesh(new CylinderGeometry(60, 60, 0.4, 48), flat("#1fb5c9"));
  sea.position.y = -0.45;
  sea.receiveShadow = true;
  s.add(sea);

  const island = new Mesh(new CylinderGeometry(1, 1.12, 0.6, 40), flat("#f6d58e"));
  island.scale.set(9, 1, 12);
  island.position.y = -0.3;
  island.receiveShadow = true;
  s.add(island);

  const grass = new Mesh(new CylinderGeometry(1, 1, 0.08, 40), flat("#8fd16a"));
  grass.scale.set(7.4, 1, 10.3);
  grass.position.y = 0.02;
  grass.receiveShadow = true;
  s.add(grass);

  const lagoon = new Mesh(new CylinderGeometry(1, 1, 0.1, 36), flat("#36c9d8"));
  lagoon.scale.set(4.6, 1, 7.2);
  lagoon.position.y = 0.04;
  lagoon.receiveShadow = true;
  s.add(lagoon);
  const lagoonSand = new Mesh(new CylinderGeometry(1, 1, 0.07, 36), flat("#f6d58e"));
  lagoonSand.scale.set(5.1, 1, 7.7);
  lagoonSand.position.y = 0.03;
  s.add(lagoonSand);

  const trunk = flat("#a8743f");
  const leaf = flat("#3fae5a");
  const coco = flat("#6b4a2b");
  const palms: [number, number, number][] = [
    [-8.1, 3, 0.2],
    [8.2, -2.5, 1.1],
    [7.4, 6.8, 2.3],
    [-7.2, -7.6, 0.7],
    [-3.4, 10.9, 1.8],
    [4.1, -10.6, 2.8],
    [8.1, 2.4, 0.4],
    [-8.3, -2.2, 2.1],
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
    s.add(p);
  }
  const rock = flat("#9aa3ad");
  for (const [x, z, sz] of [
    [9.5, 8, 0.8],
    [-9.6, -6, 0.7],
  ] as const) {
    const r = new Mesh(new DodecahedronGeometry(sz), rock);
    r.position.set(x, sz * 0.4, z);
    r.castShadow = true;
    s.add(r);
  }
  return { group: s, look: { sky: "#7fd6e6", fogNear: 60, fogFar: 170 } };
}

/** Contorno suave (x, z) de um platô, como Shape do Three (o y da Shape vira -z no mundo). */
function outlineShape(outline: [number, number][]): Shape {
  return new Shape(smoothOutline(outline).map(([x, z]) => new Vector2(x, -z)));
}

/**
 * Vila dos Pets: prado verde, platôs com paredão de terra em camadas, riacho que sai do bebedouro
 * gigante, morros ao fundo e os enfeites de bicho espalhados.
 */
export function buildVilaScenery(sc: BoardScenery): { group: Group; look: SceneryLook } {
  const s = new Group();
  const grass = flat("#86cc63");
  const ground = new Mesh(new CircleGeometry(70, 48), grass);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.01;
  ground.receiveShadow = true;
  s.add(ground);
  // Gramado da vila, um tom mais claro, para o tabuleiro se destacar do campo.
  const lawn = new Mesh(new CircleGeometry(1, 40), flat("#97d86f"));
  lawn.rotation.x = -Math.PI / 2;
  lawn.scale.set(10.5, 12.8, 1);
  lawn.position.y = 0;
  lawn.receiveShadow = true;
  s.add(lawn);

  const top = flat("#a6dd79");
  const cliff = flat("#d3a566");
  const stripe = flat("#b9854b");
  for (const pl of sc.plateaus) {
    const shape = outlineShape(pl.outline);
    const geo = new ExtrudeGeometry(shape, {
      depth: pl.h,
      bevelEnabled: true,
      bevelThickness: 0.06,
      bevelSize: 0.08,
      bevelSegments: 1,
      curveSegments: 4,
    });
    const mesh = new Mesh(geo, [top, cliff]);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = -0.06;
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    s.add(mesh);
    // Faixa de terra mais escura no meio do paredão, como camadas de barranco.
    const band = new Mesh(
      new ExtrudeGeometry(shape, {
        depth: pl.h * 0.18,
        bevelEnabled: true,
        bevelSize: 0.09,
        bevelThickness: 0.01,
        bevelSegments: 1,
      }),
      stripe,
    );
    band.rotation.x = -Math.PI / 2;
    band.position.y = pl.h * 0.35;
    s.add(band);
  }

  if (sc.river) buildRiver(s, sc.river);

  // Morros redondos ao fundo e dos lados (sem rosto: só o campo da vila).
  const hill = flat("#5fb85a");
  const hill2 = flat("#6fc463");
  for (const [x, z, r, sy] of [
    [-14, -20, 6, 0.9],
    [-4, -23, 7, 0.8],
    [7, -22, 6.5, 0.95],
    [17, -17, 6, 0.8],
    [-19, -8, 5, 0.7],
    [20, -5, 5, 0.7],
  ] as const) {
    const m = new Mesh(new SphereGeometry(r, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), x > 0 ? hill : hill2);
    m.scale.set(1, sy, 0.8);
    m.position.set(x, -0.2, z);
    s.add(m);
  }
  // Cerquinha branca em volta da vila, com um vão na frente.
  const fence = flat("#ffffff");
  for (let i = 0; i < 56; i++) {
    const a = (i / 56) * Math.PI * 2;
    if (Math.abs(Math.sin(a)) > 0.97 && Math.sin(a) > 0) continue;
    const x = Math.cos(a) * 10.2;
    const z = Math.sin(a) * 12.4;
    add(s, new Mesh(new BoxGeometry(0.12, 0.5, 0.12), fence), x, 0.25, z, false);
  }

  for (const p of sc.props) {
    const obj = buildProp(p);
    obj.position.set(p.pos[0], p.h ?? 0, p.pos[1]);
    obj.rotation.y = p.rot ?? 0;
    obj.scale.multiplyScalar(p.scale ?? 1);
    s.add(obj);
  }
  return { group: s, look: { sky: "#9edff2", fogNear: 45, fogFar: 140 } };
}

function buildRiver(s: Group, river: NonNullable<BoardScenery["river"]>): void {
  const water = new MeshStandardMaterial({ color: "#44b8e8", roughness: 0.3, flatShading: true });
  const bank = flat("#e9d29a");
  const curve = new CatmullRomCurve3(river.points.map(([x, z]) => new Vector3(x, 0, z)));
  const pts = curve.getPoints(river.points.length * 8);
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]!;
    const b = pts[i + 1]!;
    const len = a.distanceTo(b);
    const mid = a.clone().add(b).multiplyScalar(0.5);
    const yaw = -Math.atan2(b.z - a.z, b.x - a.x);
    const w = add(
      s,
      new Mesh(new BoxGeometry(len + 0.05, 0.06, river.width), water),
      mid.x,
      0.03,
      mid.z,
      false,
    );
    w.rotation.y = yaw;
    const e = add(
      s,
      new Mesh(new BoxGeometry(len + 0.05, 0.04, river.width + 0.45), bank),
      mid.x,
      0.015,
      mid.z,
      false,
    );
    e.rotation.y = yaw;
  }
  // Pedrinhas nas margens.
  const rock = flat("#a9b2ba");
  pts.forEach((p, i) => {
    if (i % 5 !== 2) return;
    const side = i % 10 === 2 ? 1 : -1;
    const next = pts[Math.min(i + 1, pts.length - 1)]!;
    const dir = new Vector3(next.z - p.z, 0, p.x - next.x).normalize();
    const r = add(
      s,
      new Mesh(new DodecahedronGeometry(0.14 + (i % 3) * 0.04), rock),
      p.x + dir.x * side * (river.width / 2 + 0.2),
      0.08,
      p.z + dir.z * side * (river.width / 2 + 0.2),
    );
    r.scale.y = 0.6;
  });
}

/** Cada enfeite, centrado em (0, 0, 0) e com o pé em y = 0. */
export function buildProp(p: PropDef): Object3D {
  const g = new Group();
  const color = p.color ?? "#ff6b6b";
  switch (p.kind) {
    case "arvore": {
      add(g, new Mesh(new CylinderGeometry(0.14, 0.2, 1.1, 6), flat("#9b6a3c")), 0, 0.55, 0);
      add(g, new Mesh(new DodecahedronGeometry(0.75), flat("#4fb862")), 0, 1.5, 0).scale.set(1, 0.95, 1);
      add(g, new Mesh(new DodecahedronGeometry(0.5), flat("#5cc56c")), 0.35, 1.95, 0.1);
      break;
    }
    case "arbusto":
      add(g, new Mesh(new DodecahedronGeometry(0.42), flat("#4fb862")), 0, 0.3, 0).scale.set(1.2, 0.8, 1);
      add(g, new Mesh(new DodecahedronGeometry(0.3), flat("#5cc56c")), 0.35, 0.25, 0.1);
      break;
    case "osso": {
      const b = buildBone(flat("#fff8e8"), 0.7);
      b.position.y = 0.11;
      g.add(b);
      break;
    }
    case "osso_gigante": {
      // Escultura de osso gigante em pé, no platô da Tigela.
      const b = buildBone(flat("#fff8e8"), 1.6);
      b.rotation.z = Math.PI / 2 - 0.2;
      b.position.y = 0.95;
      g.add(b);
      add(g, new Mesh(new CylinderGeometry(0.45, 0.55, 0.2, 10), flat("#c9a266")), 0, 0.1, 0);
      break;
    }
    case "racao":
    case "agua": {
      const bowl = flat(p.kind === "racao" ? "#f04848" : "#2f7cf6");
      add(g, new Mesh(new CylinderGeometry(0.36, 0.26, 0.2, 14), bowl), 0, 0.1, 0);
      const fill =
        p.kind === "racao"
          ? new Mesh(new CylinderGeometry(0.3, 0.3, 0.05, 12), flat("#a4662f"))
          : new Mesh(
              new CylinderGeometry(0.3, 0.3, 0.05, 12),
              new MeshStandardMaterial({ color: "#8fe3ff", roughness: 0.2 }),
            );
      add(g, fill, 0, 0.19, 0, false);
      break;
    }
    case "bebedouro": {
      // Bebedouro gigante tombado: a água que escorre dele vira o riacho.
      const bowl = add(
        g,
        new Mesh(new CylinderGeometry(1.0, 0.75, 0.6, 16, 1, true), flat("#2f7cf6")),
        0,
        0.55,
        -0.1,
      );
      bowl.rotation.x = 0.9;
      // Fundo do bebedouro, para ler como tigela tombada e não como um aro.
      const bottom = add(
        g,
        new Mesh(new CylinderGeometry(0.75, 0.75, 0.06, 16), flat("#2466d8")),
        0,
        0.33,
        -0.36,
      );
      bottom.rotation.x = 0.9;
      add(g, new Mesh(new TorusGeometry(1.0, 0.09, 6, 20), flat("#5aa2ff")), 0, 0.8, 0.15).rotation.x =
        0.9 - Math.PI / 2;
      const splash = new MeshStandardMaterial({ color: "#8fe3ff", roughness: 0.2 });
      for (let i = 0; i < 5; i++)
        add(
          g,
          new Mesh(new SphereGeometry(0.16 + (i % 2) * 0.08, 8, 6), splash),
          -0.5 + i * 0.25,
          0.12,
          0.55 + (i % 3) * 0.1,
        );
      break;
    }
    case "novelo": {
      add(g, new Mesh(new SphereGeometry(0.28, 12, 8), flat(color)), 0, 0.28, 0);
      const wrap = add(g, new Mesh(new TorusGeometry(0.28, 0.025, 4, 16), flat("#ffffff")), 0, 0.28, 0);
      wrap.rotation.set(0.7, 0.3, 0);
      const thread = add(g, new Mesh(new CylinderGeometry(0.02, 0.02, 0.8, 4), flat(color)), 0.55, 0.03, 0.1);
      thread.rotation.z = Math.PI / 2;
      break;
    }
    case "bolinha":
      add(g, new Mesh(new SphereGeometry(0.22, 12, 8), flat(color)), 0, 0.22, 0);
      add(g, new Mesh(new TorusGeometry(0.22, 0.02, 4, 16), flat("#ffffff")), 0, 0.22, 0).rotation.x = 1.2;
      break;
    case "arranhador": {
      add(g, new Mesh(new BoxGeometry(0.7, 0.12, 0.7), flat("#e8d3b0")), 0, 0.06, 0);
      add(g, new Mesh(new CylinderGeometry(0.12, 0.12, 1.2, 8), flat("#d9b77a")), 0, 0.7, 0);
      add(g, new Mesh(new BoxGeometry(0.55, 0.1, 0.55), flat("#e8d3b0")), 0, 1.33, 0);
      add(g, new Mesh(new SphereGeometry(0.12, 8, 6), flat("#ff7eb6")), 0.32, 0.9, 0);
      break;
    }
    case "hidrante": {
      const red = flat("#f04848");
      add(g, new Mesh(new CylinderGeometry(0.18, 0.2, 0.55, 10), red), 0, 0.28, 0);
      add(g, new Mesh(new SphereGeometry(0.18, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), red), 0, 0.55, 0);
      const arm = add(g, new Mesh(new CylinderGeometry(0.07, 0.07, 0.55, 6), red), 0, 0.35, 0);
      arm.rotation.z = Math.PI / 2;
      break;
    }
    case "caminha": {
      add(g, new Mesh(new TorusGeometry(0.42, 0.16, 6, 16), flat(color)), 0, 0.15, 0).rotation.x =
        Math.PI / 2;
      add(g, new Mesh(new CylinderGeometry(0.42, 0.42, 0.1, 14), flat("#fff4dc")), 0, 0.07, 0);
      break;
    }
    case "peixe": {
      const fish = flat("#8fd3ff");
      add(g, new Mesh(new SphereGeometry(0.2, 10, 6), fish), 0, 0.14, 0).scale.set(1.6, 0.8, 0.6);
      const tail = add(g, new Mesh(new ConeGeometry(0.15, 0.22, 4), fish), -0.38, 0.14, 0);
      tail.rotation.z = Math.PI / 2;
      break;
    }
    case "cenoura":
    case "alface": {
      // Fileira de horta para o coelho e a tartaruga: terra e plantinhas.
      const len = p.len ?? 2;
      add(g, new Mesh(new BoxGeometry(len, 0.08, 0.55), flat("#8a5a34")), 0, 0.04, 0, false);
      const n = Math.max(2, Math.round(len / 0.38));
      for (let i = 0; i < n; i++) {
        const x = -len / 2 + (i + 0.5) * (len / n);
        if (p.kind === "cenoura") {
          add(g, new Mesh(new ConeGeometry(0.08, 0.18, 6), flat("#ff8a2a")), x, 0.12, 0);
          add(g, new Mesh(new ConeGeometry(0.07, 0.22, 4), flat("#3fae5a")), x, 0.3, 0);
        } else add(g, new Mesh(new DodecahedronGeometry(0.15), flat("#8fdc5a")), x, 0.15, 0);
      }
      break;
    }
    case "pegadas": {
      // Rastro de patinhas no chão.
      const ink = flat("#6a8f3d");
      for (let i = 0; i < 4; i++) {
        const x = i * 0.45;
        const z = i % 2 ? 0.16 : -0.16;
        add(g, new Mesh(new CylinderGeometry(0.09, 0.09, 0.02, 10), ink), x, 0.02, z, false);
        for (let k = 0; k < 3; k++)
          add(
            g,
            new Mesh(new CylinderGeometry(0.035, 0.035, 0.02, 6), ink),
            x + 0.12,
            0.02,
            z + (k - 1) * 0.07,
            false,
          );
      }
      break;
    }
    case "cerca": {
      // Cerquinha de ossos.
      const len = p.len ?? 2;
      const white = flat("#fff8e8");
      const n = Math.max(2, Math.round(len / 0.45));
      for (let i = 0; i <= n; i++) {
        const x = -len / 2 + (i * len) / n;
        const post = buildBone(white, 0.35);
        post.rotation.z = Math.PI / 2;
        post.position.set(x, 0.2, 0);
        g.add(post);
      }
      add(g, new Mesh(new BoxGeometry(len, 0.06, 0.05), white), 0, 0.28, 0);
      break;
    }
    case "parquinho": {
      // Parquinho dos pets: cerquinha redonda, obstáculos de agilidade, túnel e bolinhas.
      const white = flat("#ffffff");
      for (let i = 0; i < 20; i++) {
        const a = (i / 20) * Math.PI * 2;
        add(
          g,
          new Mesh(new BoxGeometry(0.08, 0.36, 0.08), white),
          Math.cos(a) * 1.25,
          0.18,
          Math.sin(a) * 1.25,
          false,
        );
      }
      const ring = add(g, new Mesh(new TorusGeometry(1.25, 0.03, 4, 32), white), 0, 0.32, 0, false);
      ring.rotation.x = Math.PI / 2;
      add(g, new Mesh(new CircleGeometry(1.2, 24), flat("#e9d29a")), 0, 0.02, 0, false).rotation.x =
        -Math.PI / 2;
      for (const x of [-0.5, 0.2]) {
        add(g, new Mesh(new BoxGeometry(0.05, 0.4, 0.05), flat("#f04848")), x, 0.2, -0.35);
        add(g, new Mesh(new BoxGeometry(0.05, 0.4, 0.05), flat("#f04848")), x, 0.2, 0.05);
        add(g, new Mesh(new BoxGeometry(0.05, 0.05, 0.45), flat("#ffd23f")), x, 0.32, -0.15);
      }
      const tunnel = add(
        g,
        new Mesh(new CylinderGeometry(0.22, 0.22, 0.9, 12, 1, true), flat("#2f7cf6")),
        0.35,
        0.22,
        0.6,
      );
      tunnel.rotation.z = Math.PI / 2;
      add(g, new Mesh(new SphereGeometry(0.1, 8, 6), flat("#ffd23f")), -0.6, 0.1, 0.55);
      add(g, new Mesh(new SphereGeometry(0.1, 8, 6), flat("#ff6b6b")), 0.75, 0.1, -0.5);
      break;
    }
    case "placa": {
      // Placa de madeira em forma de osso na entrada da praça.
      add(g, new Mesh(new BoxGeometry(0.08, 0.8, 0.08), flat("#9b6a3c")), 0, 0.4, 0);
      const sign = buildBone(flat("#c9a266"), 0.8);
      sign.position.y = 0.85;
      g.add(sign);
      break;
    }
  }
  return g;
}

/** Contorno suavizado (x, z) de um platô: o mesmo que a cena desenha. */
export function smoothOutline(outline: [number, number][]): [number, number][] {
  const curve = new CatmullRomCurve3(
    outline.map(([x, z]) => new Vector3(x, 0, z)),
    true,
    "catmullrom",
    0.5,
  );
  return curve.getPoints(outline.length * 6).map((p) => [p.x, p.z] as [number, number]);
}

function inside(poly: [number, number][], x: number, z: number): boolean {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i]!;
    const [xj, zj] = poly[j]!;
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) hit = !hit;
  }
  return hit;
}

/** Consulta de altura do terreno e de riacho, para a cena pôr escadas e pontes. */
export class Terrain {
  private polys: { poly: [number, number][]; h: number }[];
  private river: Vector3[];
  private riverHalf: number;

  constructor(sc: BoardScenery | undefined) {
    this.polys = (sc?.plateaus ?? []).map((pl) => ({ poly: smoothOutline(pl.outline), h: pl.h }));
    const r = sc?.river;
    this.river = r
      ? new CatmullRomCurve3(r.points.map(([x, z]) => new Vector3(x, 0, z))).getPoints(r.points.length * 8)
      : [];
    this.riverHalf = r ? r.width / 2 : 0;
  }

  height(x: number, z: number): number {
    let h = 0;
    for (const p of this.polys) if (p.h > h && inside(p.poly, x, z)) h = p.h;
    return h;
  }

  /** Perto do riacho (com uma folga para a ponte começar na margem). */
  overWater(x: number, z: number, margin = 0.35): boolean {
    const lim = this.riverHalf + margin;
    for (let i = 0; i < this.river.length - 1; i++) {
      const a = this.river[i]!;
      const b = this.river[i + 1]!;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)));
      if (Math.hypot(a.x + dx * t - x, a.z + dz * t - z) < lim) return true;
    }
    return false;
  }
}
