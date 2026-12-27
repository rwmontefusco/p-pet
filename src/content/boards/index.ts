import type { BoardData } from "../../core/types";
import { ILHA } from "./ilha";
import { VILA } from "./vila";

/** Mapas disponíveis, na ordem da tela de escolha. */
export const BOARDS: readonly BoardData[] = [VILA, ILHA];

export function boardById(id: string): BoardData {
  const b = BOARDS.find((x) => x.id === id);
  if (!b) throw new Error(`Mapa desconhecido: ${id}`);
  return b;
}
