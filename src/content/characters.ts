import type { CharacterDef, CharacterId } from "../core/types";

/**
 * Os 4 bichos do MVP. Quando o Meshy gerar um modelo, salve em public/models/<id>.glb
 * e preencha `model: "models/<id>.glb"`. Sem `model`, o tabuleiro usa o placeholder de primitivas.
 */
export const CHARACTERS: readonly CharacterDef[] = [
  { id: "coelho", nameKey: "character.coelho.name", color: "#f4f1ec" },
  { id: "tartaruga", nameKey: "character.tartaruga.name", color: "#5fb36b" },
  { id: "gato", nameKey: "character.gato.name", color: "#f29a4a" },
  { id: "cachorro", nameKey: "character.cachorro.name", color: "#a8754f" },
];

export function characterById(id: CharacterId): CharacterDef {
  const c = CHARACTERS.find((x) => x.id === id);
  if (!c) throw new Error(`Bicho desconhecido: ${id}`);
  return c;
}
