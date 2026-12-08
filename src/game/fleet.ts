export type FleetKey = "agv";

export const AGV_PRICES = [0, 150, 220, 320] as const;

export const AGV_SPEEDS = [0, 4.0, 5.0, 6.0] as const;
export const AGV_CAPACITIES = [0, 1, 2, 2] as const;
export const AGV_COUNT = [0, 1, 1, 2] as const;

export const AGV_LEVELS = [
  "Não adquirido",
  "Nível 1 · 1 AGV · 1 palete (4,0 m/s)",
  "Nível 2 · 1 AGV · 2 paletes (5,0 m/s)",
  "Nível 3 · 2 AGVs · 2 paletes (6,0 m/s)",
] as const;

export const AGV_DETAILS = [
  "AGV 1 transporta paletes do Recebimento à pré-armazenagem do setor (1 palete, 4,0 m/s); o jogador armazena",
  "Acelera para 5,0 m/s e transporta até 2 paletes por viagem até a pré-armazenagem",
  "Adiciona o AGV 2 (6,0 m/s), que leva paletes já armazenados ao Embarque do Terminal",
  "Frota completa: AGV 1 abastece pré-armazenagem (2 paletes) e AGV 2 abastece Embarque · rota no painel C",
] as const;
