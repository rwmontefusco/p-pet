import {
  BoxGeometry,
  CanvasTexture,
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
} from "three";
import type { BuildingDef, PlayerIndex } from "../core/types";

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
export function buildBuilding(def: BuildingDef): BuildingView {
  const g = new Group();
  g.position.set(def.pos[0], 0, def.pos[1]);
  const owner = flat(NEUTRAL_ROOF);
  const mats = [owner];
  let top = 1.2;
  switch (def.kind) {
    case "casinha": {
      // Casinha de bicho: paredes creme, telhado de duas águas, portinha arredondada e plaquinha de osso.
      add(g, new Mesh(new BoxGeometry(1, 0.75, 0.9), flat("#fff4dc")), 0, 0.38, 0);
      const roof = add(g, new Mesh(new ConeGeometry(0.85, 0.6, 4), owner), 0, 1.05, 0);
      roof.rotation.y = Math.PI / 4;
      const door = add(
        g,
        new Mesh(new CylinderGeometry(0.2, 0.2, 0.06, 12, 1, false, 0, Math.PI), flat("#5b3a22")),
        0,
        0.3,
        0.46,
      );
      door.rotation.x = Math.PI / 2;
      door.rotation.z = Math.PI;
      add(g, new Mesh(new BoxGeometry(0.24, 0.24, 0.04), flat("#5b3a22")), 0, 0.2, 0.46);
      top = 1.35;
      break;
    }
    case "casa_arvore": {
      // Casa na árvore: tronco grosso, copa e casinha no alto com telhado na cor do dono.
      add(g, new Mesh(new CylinderGeometry(0.22, 0.34, 2.1, 7), flat("#9b6a3c")), 0, 1.05, 0);
      const crown = add(g, new Mesh(new DodecahedronGeometry(1.05), flat("#4fb862")), 0, 2.7, -0.15);
      crown.scale.set(1.2, 0.85, 1.1);
      add(g, new Mesh(new BoxGeometry(1.2, 0.12, 1.1), flat("#b9824a")), 0, 1.9, 0.2);
      add(g, new Mesh(new BoxGeometry(0.9, 0.6, 0.75), flat("#fff4dc")), 0, 2.25, 0.25);
      const roof = add(g, new Mesh(new ConeGeometry(0.75, 0.5, 4), owner), 0, 2.8, 0.25);
      roof.rotation.y = Math.PI / 4;
      for (let i = 0; i < 4; i++)
        add(g, new Mesh(new BoxGeometry(0.4, 0.05, 0.08), flat("#b9824a")), 0.38, 0.4 + i * 0.4, 0.3);
      top = 3.3;
      break;
    }
    case "farol": {
      // Farol na ilhota da lagoa: torre listrada (faixas na cor do dono), luz amarela e telhadinho.
      add(g, new Mesh(new CylinderGeometry(1.25, 1.45, 0.3, 14), flat("#f6d58e")), 0, 0.12, 0);
      const stripe = flat(NEUTRAL_ROOF);
      mats.push(stripe);
      for (let i = 0; i < 4; i++) {
        const r0 = 0.5 - i * 0.04;
        add(
          g,
          new Mesh(new CylinderGeometry(r0 - 0.04, r0, 0.6, 12), i % 2 ? stripe : flat("#ffffff")),
          0,
          0.55 + i * 0.6,
          0,
        );
      }
      add(g, new Mesh(new CylinderGeometry(0.42, 0.42, 0.1, 12), flat("#3b4a55")), 0, 2.95, 0);
      const lamp = new Mesh(
        new SphereGeometry(0.28, 12, 8),
        new MeshStandardMaterial({ color: "#ffe680", emissive: "#ffd23f", emissiveIntensity: 1.2 }),
      );
      add(g, lamp, 0, 3.22, 0);
      add(g, new Mesh(new ConeGeometry(0.42, 0.45, 12), owner), 0, 3.65, 0);
      top = 3.9;
      break;
    }
  }
  return { group: g, ownerMats: mats, top, label: null, labelKey: "" };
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
