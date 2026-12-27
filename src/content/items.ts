import type { ItemDef, ItemId } from "../core/types";

/** Os 4 itens do GDD. */
export const ITEMS: readonly ItemDef[] = [
  {
    id: "dado_duplo",
    nameKey: "item.dado_duplo.name",
    effectKey: "item.dado_duplo.effect",
    price: 8,
    enabled: true,
  },
  {
    id: "troca_troca",
    nameKey: "item.troca_troca.name",
    effectKey: "item.troca_troca.effect",
    price: 6,
    enabled: true,
  },
  { id: "ima", nameKey: "item.ima.name", effectKey: "item.ima.effect", price: 6, enabled: true },
  { id: "escudo", nameKey: "item.escudo.name", effectKey: "item.escudo.effect", price: 5, enabled: true },
];

export const ENABLED_ITEMS: readonly ItemId[] = ITEMS.filter((i) => i.enabled).map((i) => i.id);

export function itemById(id: ItemId): ItemDef {
  const it = ITEMS.find((x) => x.id === id);
  if (!it) throw new Error(`Item desconhecido: ${id}`);
  return it;
}
