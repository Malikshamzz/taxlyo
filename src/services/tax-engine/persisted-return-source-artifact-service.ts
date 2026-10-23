import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/database';
import {
  readPersistedRows,
  readPersistedRowsForValueChunks,
} from './persisted-row-pagination';

type SourceArtifactRow = Record<string, unknown>;

export interface PersistedReturnSourceArtifactSnapshot {
  readonly loadStatus: 'loaded' | 'unavailable';
  /** Internal rows only; callers must not serialize this snapshot to a client. */
  readonly records: readonly SourceArtifactRow[];
  readonly blockers: readonly string[];
}

function emptySnapshot(): PersistedReturnSourceArtifactSnapshot {
  return {
    loadStatus: 'unavailable',
    records: [],
    blockers: ['Tax-year source artifacts could not be securely loaded; no document evidence was used.'],
  };
}

/**
 * Loads return-level, owner-scoped source-document links and their current
 * document digest. A successful digest comparison proves only byte identity;
 * it does not review or verify any tax fact extracted from the document.
 */
export async function loadPersistedReturnSourceArtifacts(
  supabase: SupabaseClient<Database>,
  taxProfileId: string,
  taxYear: number,
  ownerUserId: string,
): Promise<PersistedReturnSourceArtifactSnapshot> {
  try {
    const artifacts = await readPersistedRows(
      supabase,
      'tax_return_source_artifacts',
      'id,tax_profile_id,tax_year,document_id,source_record_table,source_record_id,source_kind,page_locator,sha256_at_link,evidence_status,created_by',
      [
        { column: 'tax_profile_id', operator: 'eq', value: taxProfileId },
        { column: 'tax_year', operator: 'eq', value: taxYear },
      ],
    );
    const factIntakeEvents = await readPersistedRows(
      supabase,
      'tax_phase3_fact_intake_events',
      'supersedes_source_record_table,supersedes_source_record_id',
      [
        { column: 'tax_profile_id', operator: 'eq', value: taxProfileId },
        { column: 'tax_year', operator: 'eq', value: taxYear },
      ],
    );
    const supersededSourceKeys = new Set<string>();
    for (const event of factIntakeEvents) {
      if (event.supersedes_source_record_table === null && event.supersedes_source_record_id === null) continue;
      if (typeof event.supersedes_source_record_table !== 'string'
        || typeof event.supersedes_source_record_id !== 'string'
        || event.supersedes_source_record_id.length === 0) {
        throw new Error('A Phase 3 supersession event has an incomplete source identity.');
      }
      supersededSourceKeys.add(`${event.supersedes_source_record_table}:${event.supersedes_source_record_id}`);
    }
    const currentArtifacts = artifacts.filter((artifact) => {
      const table = artifact.source_record_table;
      const recordId = artifact.source_record_id;
      return typeof table !== 'string' || typeof recordId !== 'string'
        || !supersededSourceKeys.has(`${table}:${recordId}`);
    });
    const documentIds = [...new Set(currentArtifacts
      .map((artifact) => artifact.document_id)
      .filter((id): id is string => typeof id === 'string'))];

    const documents = documentIds.length === 0
      ? []
      : await readPersistedRowsForValueChunks(
        supabase,
        'documents',
        'id,user_id,checksum_sha256',
        [{ column: 'user_id', operator: 'eq', value: ownerUserId }],
        'id',
        documentIds,
      );

    const documentsById = new Map(documents
      .filter((document) => typeof document.id === 'string')
      .map((document) => [String(document.id), document]));
    return {
      loadStatus: 'loaded',
      records: currentArtifacts.map((artifact) => {
        const document = typeof artifact.document_id === 'string'
          ? documentsById.get(artifact.document_id)
          : undefined;
        return {
          ...artifact,
          document_owner_user_id: document?.user_id ?? null,
          document_checksum_sha256: document?.checksum_sha256 ?? null,
        };
      }),
      blockers: [],
    };
  } catch {
    return emptySnapshot();
  }
}
