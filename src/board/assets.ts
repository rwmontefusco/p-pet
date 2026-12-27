import type { Object3D } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { characterById } from "../content/characters";
import type { CharacterId } from "../core/types";
import { buildPlaceholder } from "./pieces";

const loader = new GLTFLoader();
const cache = new Map<string, Promise<Object3D>>();

/**
 * Carrega o bicho: o .glb do Meshy se `model` estiver preenchido, senão o placeholder.
 * Se o arquivo falhar, cai no placeholder e avisa no console, para o jogo nunca travar por asset.
 */
export function loadCharacter(id: CharacterId): Promise<Object3D> {
  const def = characterById(id);
  if (!def.model) return Promise.resolve(buildPlaceholder(id, def.color));
  const url = `${import.meta.env.BASE_URL}${def.model}`;
  let p = cache.get(url);
  if (!p) {
    p = loader
      .loadAsync(url)
      .then((gltf) => {
        gltf.scene.traverse((o) => {
          o.castShadow = true;
        });
        return gltf.scene;
      })
      .catch((err: unknown) => {
        console.warn(`Modelo ${url} falhou, usando placeholder`, err);
        return buildPlaceholder(id, def.color);
      });
    cache.set(url, p);
  }
  return p.then((o) => o.clone(true));
}
