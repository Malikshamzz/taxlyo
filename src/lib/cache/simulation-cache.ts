import Dexie, { type Table } from "dexie";
import type { AIReadyTaxOutput, TaxProfile } from "@/services/tax-engine";
import type { ScenarioMatrixResult } from "@/features/simulations/types";

export interface CachedSimulation {
  id: string;
  updatedAt: string;
  profile: TaxProfile;
  output: AIReadyTaxOutput;
  scenarioMatrix?: ScenarioMatrixResult;
}

class SimulationCacheDatabase extends Dexie {
  simulations!: Table<CachedSimulation, string>;

  constructor() {
    super("taxlayer_simulations");
    this.version(1).stores({
      simulations: "id, updatedAt",
    });
  }
}

export const simulationCacheDb = new SimulationCacheDatabase();

export async function saveSimulationCache(item: CachedSimulation) {
  await simulationCacheDb.simulations.put(item);
}

export async function getRecentSimulationCache(limit = 5) {
  return simulationCacheDb.simulations.orderBy("updatedAt").reverse().limit(limit).toArray();
}
