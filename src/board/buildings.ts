import {
  BoxGeometry,
  CanvasTexture,
  CapsuleGeometry,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  TorusGeometry,
} from "three";
import type { BuildingDef, CasinhaStyle, PlayerIndex } from "../core/types";

export const NEUTRAL_ROOF = "#c9b79c";
const OWNER = ["#2f7cf6", "#f04848"] as const;

export interface BuildingView {
  group: Group;
  /** Materiais que mudam para a cor do dono (telhado, faixas, bandeira). */
  ownerMats: MeshStandardMaterial[];
  /** Altura do topo, para a placa ficar em cima. */
  top: number;
  label: Sprite | null;
  labelKey: string;
}

const flat = (color: string): MeshStandardMaterial =>
  new MeshStandardMaterial({ color, roughness: 0.85, flatShading: true });

function add(g: Group, mesh: Mesh, x: number, y: number, z: number): Mesh {
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  g.add(mesh);
  return mesh;
}

/** Construções low-poly de primitivas. Trocar por .glb do Meshy depois não muda as regras. */
export function buildBuilding(def: BuildingDef, h = 0): BuildingView {
  const g = new Group();
  g.position.set(def.pos[0], h, def.pos[1]);
  g.rotation.y = def.rot ?? 0;
  const owner = flat(NEUTRAL_ROOF);
  const mats = [owner];
  let top = 1.2;
  switch (def.kind) {
    case "casinha":
      top = buildCasinha(g, def.style ?? "cao", owner);
      break;
    case "torre_arranhar": {
      // Torre de Arranhar: base de carpete, postes de sisal, três andares com almofadas na cor do dono,
      // toquinha no meio e um novelo pendurado no alto.
      const carpet = flat("#e8d3b0");
      const sisal = flat("#d9b77a");
      add(g, new Mesh(new BoxGeometry(1.6, 0.22, 1.4), carpet), 0, 0.11, 0);
      for (const [x, z, hh] of [
        [-0.5, -0.4, 2.1],
        [0.5, 0.35, 1.3],
        [0.45, -0.45, 2.7],
      ] as const)
        add(g, new Mesh(new CylinderGeometry(0.13, 0.13, hh, 8), sisal), x, 0.22 + hh / 2, z);
      const shelf = (x: number, y: number, z: number, w: number) => {
        add(g, new Mesh(new BoxGeometry(w, 0.14, w * 0.85), carpet), x, y, z);
        add(g, new Mesh(new CylinderGeometry(w * 0.36, w * 0.4, 0.12, 12), owner), x, y + 0.12, z);
      };
      shelf(0.45, 1.55, 0.3, 0.9);
      shelf(-0.45, 2.35, -0.35, 0.95);
      shelf(0.4, 2.95, -0.45, 0.85);
      // Toquinha: cubo com buraco redondo no meio da torre.
      add(g, new Mesh(new BoxGeometry(0.85, 0.7, 0.75), carpet), -0.35, 0.6, 0.35);
      const hole = add(
        g,
        new Mesh(new CylinderGeometry(0.22, 0.22, 0.05, 14), flat("#5b3a22")),
        -0.35,
        0.58,
        0.73,
      );
      hole.rotation.x = Math.PI / 2;
      // Novelo pendurado.
      add(g, new Mesh(new CylinderGeometry(0.015, 0.015, 0.6, 4), flat("#ffffff")), -0.85, 2.0, -0.35);
      add(g, new Mesh(new SphereGeometry(0.17, 10, 8), flat("#ff7eb6")), -0.85, 1.65, -0.35);
      top = 3.2;
      break;
    }
    case "tigela": {
      // Tigela Dourada: pedestal de pata, tigela gigante de ração com borda na cor do dono
      // e um osso dourado em cima.
      add(g, new Mesh(new CylinderGeometry(1.3, 1.45, 0.35, 16), flat("#f3dfae")), 0, 0.17, 0);
      for (let i = 0; i < 4; i++) {
        const a = Math.PI / 2 + (i - 1.5) * 0.6;
        add(
          g,
          new Mesh(new CylinderGeometry(0.2, 0.22, 0.05, 12), flat("#c9a266")),
          Math.cos(a) * 1.15,
          0.37,
          Math.sin(a) * 1.15,
        );
      }
      const gold = new MeshStandardMaterial({
        color: "#ffcc33",
        metalness: 0.55,
        roughness: 0.35,
        emissive: "#6a4300",
        emissiveIntensity: 0.25,
        flatShading: true,
      });
      add(g, new Mesh(new CylinderGeometry(1.15, 0.8, 0.9, 18, 1, true), gold), 0, 0.8, 0);
      add(g, new Mesh(new CylinderGeometry(0.8, 0.8, 0.08, 18), gold), 0, 0.37, 0);
      add(g, new Mesh(new TorusGeometry(1.15, 0.1, 6, 24), owner), 0, 1.25, 0).rotation.x = Math.PI / 2;
      // Ração: montinho de bolinhas marrons.
      const kib = flat("#a4662f");
      for (let i = 0; i < 26; i++) {
        const a = i * 2.4;
        const r = 0.15 + ((i * 37) % 9) / 11;
        add(
          g,
          new Mesh(new DodecahedronGeometry(0.14), kib),
          Math.cos(a) * r,
          1.15 + (1 - r) * 0.35,
          Math.sin(a) * r,
        );
      }
      const bone = buildBone(gold, 1.1);
      bone.position.set(0, 1.85, 0);
      bone.rotation.set(0.2, 0.4, 0.15);
      g.add(bone);
      top = 2.4;
      break;
    }
  }
  return { group: g, ownerMats: mats, top, label: null, labelKey: "" };
}

/** Osso de desenho animado: cilindro com duas bolinhas em cada ponta. */
export function buildBone(m: MeshStandardMaterial, len = 1): Group {
  const g = new Group();
  const shaft = add(g, new Mesh(new CylinderGeometry(0.09 * len, 0.09 * len, len * 0.8, 8), m), 0, 0, 0);
  shaft.rotation.z = Math.PI / 2;
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      add(g, new Mesh(new SphereGeometry(0.15 * len, 10, 8), m), sx * len * 0.42, 0, sz * 0.11 * len);
  return g;
}

/** Casinha de cada bicho. Devolve a altura do topo. */
function buildCasinha(g: Group, style: CasinhaStyle, owner: MeshStandardMaterial): number {
  const wood = flat("#5b3a22");
  switch (style) {
    case "cao": {
      // Casinha de cachorro: paredes creme, telhado de duas águas, porta em arco e placa de osso.
      add(g, new Mesh(new BoxGeometry(1.1, 0.8, 1), flat("#fff4dc")), 0, 0.4, 0);
      // Empena triangular (prisma de 3 lados com a ponta para cima) e as duas águas do telhado.
      const gable = add(g, new Mesh(new CylinderGeometry(0.64, 0.64, 1.0, 3), flat("#fff4dc")), 0, 1.12, 0);
      gable.rotation.x = -Math.PI / 2;
      for (const side of [-1, 1]) {
        const roof = add(g, new Mesh(new BoxGeometry(1.25, 0.1, 1.25), owner), side * 0.3, 1.33, 0);
        roof.rotation.z = -side * 1.05;
      }
      const door = add(
        g,
        new Mesh(new CylinderGeometry(0.24, 0.24, 0.06, 14, 1, false, 0, Math.PI), wood),
        0,
        0.34,
        0.51,
      );
      door.rotation.x = Math.PI / 2;
      door.rotation.z = Math.PI;
      add(g, new Mesh(new BoxGeometry(0.48, 0.34, 0.06), wood), 0, 0.17, 0.51);
      const sign = buildBone(flat("#ffffff"), 0.5);
      sign.position.set(0, 0.7, 0.55);
      g.add(sign);
      // Tigelinha na porta.
      add(g, new Mesh(new CylinderGeometry(0.16, 0.12, 0.1, 12), flat("#f04848")), 0.42, 0.05, 0.72);
      return 1.5;
    }
    case "gato": {
      // Toca do gato: cúpula de feltro com orelhinhas na cor do dono e entrada redonda.
      const felt = flat("#f7e6f0");
      const dome = add(
        g,
        new Mesh(new SphereGeometry(0.72, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), felt),
        0,
        0,
        0,
      );
      dome.scale.set(1, 1.15, 1);
      for (const sx of [-1, 1]) {
        const ear = add(g, new Mesh(new ConeGeometry(0.2, 0.38, 4), owner), sx * 0.34, 0.86, 0);
        ear.rotation.z = -sx * 0.35;
      }
      const hole = add(g, new Mesh(new CylinderGeometry(0.28, 0.28, 0.06, 16), wood), 0, 0.32, 0.66);
      hole.rotation.x = Math.PI / 2 - 0.3;
      add(g, new Mesh(new CylinderGeometry(0.85, 0.9, 0.1, 16), owner), 0, 0.05, 0);
      // Peixinho na frente.
      add(g, new Mesh(new SphereGeometry(0.12, 8, 6), flat("#8fd3ff")), 0.55, 0.12, 0.72).scale.set(
        1.6,
        0.8,
        0.6,
      );
      return 1.3;
    }
    case "coelho": {
      // Coelheira: casinha em palafitas com rampa, telhado na cor do dono e orelhas de coelho na placa.
      for (const [x, z] of [
        [-0.45, -0.35],
        [0.45, -0.35],
        [-0.45, 0.35],
        [0.45, 0.35],
      ] as const)
        add(g, new Mesh(new BoxGeometry(0.1, 0.5, 0.1), wood), x, 0.25, z);
      add(g, new Mesh(new BoxGeometry(1.1, 0.6, 0.9), flat("#fdf1d8")), 0, 0.8, 0);
      const roof = add(g, new Mesh(new ConeGeometry(0.88, 0.5, 4), owner), 0, 1.35, 0);
      roof.rotation.y = Math.PI / 4;
      add(g, new Mesh(new BoxGeometry(0.5, 0.4, 0.05), flat("#b9e3a0")), 0, 0.8, 0.46);
      const ramp = add(g, new Mesh(new BoxGeometry(0.34, 0.05, 0.8), flat("#b9824a")), 0.25, 0.28, 0.75);
      ramp.rotation.x = 0.6;
      for (const sx of [-1, 1]) {
        const ear = add(
          g,
          new Mesh(new CapsuleGeometry(0.06, 0.28, 3, 6), flat("#ffffff")),
          sx * 0.1,
          1.8,
          0,
        );
        ear.rotation.z = -sx * 0.2;
      }
      const carrot = add(g, new Mesh(new ConeGeometry(0.07, 0.35, 6), flat("#ff8a2a")), -0.55, 0.1, 0.6);
      carrot.rotation.z = Math.PI / 2;
      return 2.0;
    }
    case "tartaruga": {
      // Casa da tartaruga: casco em gomos (o telhado na cor do dono), pezinhos e um laguinho do lado.
      const shell = add(
        g,
        new Mesh(new SphereGeometry(0.75, 6, 4, 0, Math.PI * 2, 0, Math.PI / 2), owner),
        0,
        0.2,
        0,
      );
      shell.scale.set(1, 0.9, 1.1);
      add(g, new Mesh(new CylinderGeometry(0.8, 0.82, 0.22, 6), flat("#7cc46b")), 0, 0.1, 0);
      const door = add(g, new Mesh(new BoxGeometry(0.34, 0.36, 0.06), wood), 0, 0.32, 0.78);
      door.rotation.x = -0.15;
      for (const a of [0.6, 2.5, 3.8, 5.6])
        add(
          g,
          new Mesh(new SphereGeometry(0.15, 8, 6), flat("#7cc46b")),
          Math.cos(a) * 0.78,
          0.08,
          Math.sin(a) * 0.78,
        );
      const pond = add(
        g,
        new Mesh(new CylinderGeometry(0.45, 0.45, 0.04, 14), flat("#36c9d8")),
        1.0,
        0.03,
        0.3,
      );
      pond.scale.set(1, 1, 0.7);
      return 1.3;
    }
  }
}

/** Placa sobre a construção: "★2" e o depósito (ou o preço, sem dono), na cor do dono. */
export function buildingLabel(stars: number, coins: number, owner: PlayerIndex | null): Sprite {
  const c = document.createElement("canvas");
  c.width = 220;
  c.height = 84;
  const x = c.getContext("2d")!;
  x.fillStyle = owner === null ? "#ffffff" : OWNER[owner];
  x.strokeStyle = "#0d3446";
  x.lineWidth = 6;
  x.beginPath();
  x.roundRect(4, 4, 212, 76, 30);
  x.fill();
  x.stroke();
  const ink = owner === null ? "#0d3446" : "#ffffff";
  x.font = "700 40px Fredoka, system-ui, sans-serif";
  x.textBaseline = "middle";
  x.fillStyle = "#ffd23f";
  x.strokeStyle = "#b37d00";
  x.lineWidth = 2;
  x.fillText("★", 18, 44);
  x.strokeText("★", 18, 44);
  x.fillStyle = ink;
  x.fillText(String(stars), 58, 45);
  x.beginPath();
  x.arc(118, 42, 16, 0, Math.PI * 2);
  x.fillStyle = "#ffd23f";
  x.fill();
  x.strokeStyle = "#b37d00";
  x.lineWidth = 4;
  x.stroke();
  x.fillStyle = ink;
  x.fillText(String(coins), 142, 45);
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  const sprite = new Sprite(new SpriteMaterial({ map: tex, depthTest: false }));
  sprite.renderOrder = 9;
  sprite.scale.set(1.6, (1.6 * 84) / 220, 1);
  return sprite;
}
