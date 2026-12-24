import { INCIDENTS } from "../../src/data/incidents";
export const incidentsById = (id: string) => {
  const x = INCIDENTS.find((i) => i.id === id);
  if (!x) throw new Error(`incidents.ts 里没有 ${id}`);
  return x;
};
