import {
  CapsuleGeometry,
  ConeGeometry,
  CylinderGeometry,
  Group,
  type Material,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  TorusGeometry,
} from "three";
import type { CharacterId } from "../core/types";

/**
 * Bichos placeholder feitos de primitivas, no tamanho e no pivô que o .glb do Meshy deve ter:
 * pé em y=0, olhando para +z, altura ~1,1. Trocar pelo modelo real não muda mais nada no código.
 */
const mat = (color: string, rough = 0.85): MeshStandardMaterial =>
  new MeshStandardMaterial({ color, roughness: rough, flatShading: true });

function part(geo: ConstructorParameters<typeof Mesh>[0], m: Material, x = 0, y = 0, z = 0): Mesh {
  const mesh = new Mesh(geo, m);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  return mesh;
}

function face(g: Group, headY: number, headZ: number, r: number): void {
  const eye = mat("#1d1d24", 0.4);
  const blush = mat("#ff9aa8");
  g.add(part(new SphereGeometry(r * 0.13, 8, 6), eye, -r * 0.38, headY + r * 0.12, headZ + r * 0.86));
  g.add(part(new SphereGeometry(r * 0.13, 8, 6), eye, r * 0.38, headY + r * 0.12, headZ + r * 0.86));
  g.add(part(new SphereGeometry(r * 0.12, 6, 4), blush, -r * 0.6, headY - r * 0.18, headZ + r * 0.72));
  g.add(part(new SphereGeometry(r * 0.12, 6, 4), blush, r * 0.6, headY - r * 0.18, headZ + r * 0.72));
}

export function buildPlaceholder(id: CharacterId, color: string): Group {
  const g = new Group();
  const body = mat(color);
  switch (id) {
    case "coelho": {
      const inner = mat("#ffb7c5");
      g.add(part(new SphereGeometry(0.36, 10, 8), body, 0, 0.36, 0));
      g.add(part(new SphereGeometry(0.3, 10, 8), body, 0, 0.82, 0.05));
      for (const s of [-1, 1]) {
        const ear = part(new CapsuleGeometry(0.07, 0.36, 4, 8), body, s * 0.12, 1.25, 0);
        ear.rotation.z = -s * 0.15;
        g.add(ear);
        const e2 = part(new CapsuleGeometry(0.035, 0.28, 4, 6), inner, s * 0.12, 1.25, 0.05);
        e2.rotation.z = -s * 0.15;
        g.add(e2);
      }
      g.add(part(new SphereGeometry(0.1, 6, 4), body, 0, 0.3, -0.36));
      face(g, 0.82, 0.05, 0.3);
      break;
    }
    case "tartaruga": {
      const shell = mat("#3e7d46");
      const rim = mat("#c8a15a");
      g.add(part(new SphereGeometry(0.42, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), shell, 0, 0.18, -0.05));
      g.add(part(new CylinderGeometry(0.44, 0.44, 0.1, 14), rim, 0, 0.18, -0.05));
      g.add(part(new SphereGeometry(0.26, 10, 8), body, 0, 0.55, 0.38));
      for (const [x, z] of [
        [-0.3, 0.2],
        [0.3, 0.2],
        [-0.3, -0.3],
        [0.3, -0.3],
      ] as const) {
        g.add(part(new CylinderGeometry(0.09, 0.1, 0.18, 8), body, x, 0.09, z));
      }
      face(g, 0.55, 0.38, 0.26);
      break;
    }
    case "gato": {
      const pink = mat("#ff9aa8");
      g.add(part(new SphereGeometry(0.34, 10, 8), body, 0, 0.34, 0));
      g.add(part(new SphereGeometry(0.31, 10, 8), body, 0, 0.8, 0.04));
      for (const s of [-1, 1]) {
        const ear = part(new ConeGeometry(0.12, 0.24, 4), body, s * 0.18, 1.12, 0.02);
        ear.rotation.z = -s * 0.25;
        g.add(ear);
        const inner = part(new ConeGeometry(0.06, 0.14, 4), pink, s * 0.18, 1.1, 0.07);
        inner.rotation.z = -s * 0.25;
        g.add(inner);
      }
      const tail = part(new TorusGeometry(0.22, 0.05, 6, 12, Math.PI), body, 0.12, 0.45, -0.32);
      tail.rotation.y = Math.PI / 2;
      g.add(tail);
      face(g, 0.8, 0.04, 0.31);
      break;
    }
    case "cachorro": {
      const dark = mat("#6b4529");
      const snout = mat("#f1dcc2");
      g.add(part(new SphereGeometry(0.36, 10, 8), body, 0, 0.36, 0));
      g.add(part(new SphereGeometry(0.31, 10, 8), body, 0, 0.82, 0.05));
      g.add(part(new SphereGeometry(0.14, 8, 6), snout, 0, 0.72, 0.33));
      g.add(part(new SphereGeometry(0.06, 6, 4), mat("#1d1d24"), 0, 0.78, 0.45));
      for (const s of [-1, 1]) {
        const ear = part(new SphereGeometry(0.13, 8, 6), dark, s * 0.3, 0.8, 0);
        ear.scale.set(0.55, 1.3, 0.8);
        g.add(ear);
      }
      g.add(part(new CapsuleGeometry(0.05, 0.18, 4, 6), body, 0, 0.5, -0.36));
      face(g, 0.86, 0.05, 0.28);
      break;
    }
  }
  return g;
}
