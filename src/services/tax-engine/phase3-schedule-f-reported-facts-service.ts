import { createHash } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  normalizePhase2Schedule1ABusinessTipInventory,
  phase2Schedule1ABusinessTipInventoryCrosswalkMatchesCurrentSources,
  phase2Schedule1ABusinessTipInventoryScheduleCMatchesCurrentSources,
  type Phase2Schedule1ABusinessTipInventoryActivityV2,
} from '@/engines/tax/accuracy/phase2-schedule1a-business-tip-inventory-contract';
import { loadCurrentPhase2BusinessTipInventorySources } from '@/services/tax-engine/phase2-business-tip-inventory-source-service';
import type { Database } from '@/types/database';

type Row = Record<string, unknown>;

export interface CurrentScheduleFFarmInventory {
  readonly id: string | null;
  readonly sequence: number | null;
  readonly sha256: string | null;
  readonly inventory: ReturnType<typeof normalizePhase2Schedule1ABusinessTipInventory>;
  readonly crosswalkCurrent: boolean;
  readonly farmActivities: readonly Phase2Schedule1ABusinessTipInventoryActivityV2[];
}

export async function loadCurrentScheduleFFarmInventory(
  supabase: SupabaseClient<Database>,
  taxProfileId: string,
  taxYear: 2024 | 2025 | 2026,
): Promise<CurrentScheduleFFarmInventory> {
  const [inventoryResult, currentSources] = await Promise.all([
    supabase.from('tax_phase2_schedule1a_business_tip_inventory_attestations')
      .select('id,inventory_sequence,activity_inventory,inventory_sha256')
      .eq('tax_profile_id', taxProfileId).eq('tax_year', taxYear)
      .order('inventory_sequence', { ascending: false }).limit(1).maybeSingle(),
    loadCurrentPhase2BusinessTipInventorySources(supabase, taxProfileId, taxYear),
  ]);
  if (inventoryResult.error) throw inventoryResult.error;
  const row = inventoryResult.data as unknown as Row | null;
  const inventory = row ? normalizePhase2Schedule1ABusinessTipInventory(row.activity_inventory) : null;
  const crosswalkCurrent = Boolean(inventory?.schemaVersion === 'business-tip-inventory-v3'
    && (taxYear !== 2024 || inventory.activities.every((activity) => activity.reportedTipIncomeCents === null))
    && phase2Schedule1ABusinessTipInventoryCrosswalkMatchesCurrentSources(inventory, {
    businessProfiles: currentSources.businessProfiles.map(({ id, updatedAt }) => ({ id, updatedAt })),
    rentalProperties: currentSources.rentalProperties.map(({ id, updatedAt }) => ({ id, updatedAt })),
    informationReturns: currentSources.informationReturns.map(({ id, updatedAt }) => ({ id, updatedAt })),
    }) && phase2Schedule1ABusinessTipInventoryScheduleCMatchesCurrentSources(inventory, currentSources.scheduleCBusinesses));
  return {
    id: typeof row?.id === 'string' ? row.id : null,
    sequence: typeof row?.inventory_sequence === 'number' ? row.inventory_sequence : null,
    sha256: typeof row?.inventory_sha256 === 'string' ? row.inventory_sha256 : null,
    inventory,
    crosswalkCurrent,
    farmActivities: crosswalkCurrent && inventory?.schemaVersion === 'business-tip-inventory-v3'
      ? inventory.activities.filter((activity) => activity.kind === 'schedule_f')
      : [],
  };
}

export async function verifyPhase3PrivateDocumentBytes(admin: SupabaseClient<Database>, document: {
  readonly storage_path: string | null;
  readonly checksum_sha256: string | null;
  readonly file_size: number;
}, expectedChecksum = document.checksum_sha256): Promise<boolean> {
  if (!document.storage_path || !expectedChecksum || document.file_size < 0 || document.file_size > 50 * 1024 * 1024
    || document.checksum_sha256 !== expectedChecksum || !/^[0-9a-f]{64}$/.test(expectedChecksum)) return false;
  const { data, error } = await admin.storage.from('documents').download(document.storage_path);
  if (error || !data || data.size !== document.file_size || data.size > 50 * 1024 * 1024) return false;
  return createHash('sha256').update(Buffer.from(await data.arrayBuffer())).digest('hex') === expectedChecksum;
}
