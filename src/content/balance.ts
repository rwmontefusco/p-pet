/** Valores de balanceamento do GDD. Nunca escreva estes números direto nas regras ou cenas. */
export const BALANCE = {
  maxRounds: 5,
  startCoins: 10,
  starPrice: 20,
  inventorySize: 2,
  space: { blue: 3, red: -3 },
  luck: { coinsMin: -3, coinsMax: 6 },
  minigame: {
    winnerCoins: 10,
    winnerCoinsWhenFull: 5,
    loserCoins: -3,
    tieCoins: 3,
    capSeconds: 90,
  },
  /** d10 (1 a 10), pedido do Rafael em 27/12. O GDD original dizia d6. */
  dice: { faces: 10 },
  items: { imaSteal: 5 },
  /** Regra casinhas: o jogador escolhe o valor do depósito, do mínimo até todas as moedas. Reforço vale a partir de 1. */
  buildings: { reinforceMin: 1 },
} as const;
