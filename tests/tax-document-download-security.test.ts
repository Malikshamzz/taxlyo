import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/api-security', () => ({
  withApiSecurity: (_options: unknown, handler: unknown) => handler,
}));

import { POST } from '@/app/api/documents/signed-download/route';

const ownerId = '00000000-0000-4000-8000-000000000011';
const documentId = '00000000-0000-4000-8000-000000000012';
const storagePath = `uploads/${ownerId}/return.pdf`;

function createSupabaseDouble(document: Readonly<Record<string, unknown>> | null) {
  const signedUrlRequests: Array<{ bucket: string; path: string; expiresIn: number }> = [];
  const supabase = {
    from(table: string) {
      return {
        select(columns: string) {
          expect(table).toBe('documents');
          expect(columns).toBe('id,file_name,storage_path');
          const filters: Array<{ column: string; value: string }> = [];
          const query = {
            eq(column: string, value: string) {
              filters.push({ column, value });
              return query;
            },
            maybeSingle() {
              const matchesOwner = filters.some((filter) => filter.column === 'user_id' && filter.value === ownerId);
              const matchesId = filters.some((filter) => filter.column === 'id' && filter.value === documentId);
              return Promise.resolve({ data: matchesOwner && matchesId ? document : null, error: null });
            },
          };
          return query;
        },
      };
    },
    storage: {
      from(bucket: string) {
        return {
          async createSignedUrl(pathValue: string, expiresIn: number) {
            signedUrlRequests.push({ bucket, path: pathValue, expiresIn });
            return { data: { signedUrl: 'https://private.example/signed' }, error: null };
          },
        };
      },
    },
  };
  return { client: supabase as never, signedUrlRequests };
}

describe('private document signed-download route', () => {
  it('checks document row ownership before creating a five-minute signed URL', async () => {
    const { client, signedUrlRequests } = createSupabaseDouble({
      id: documentId,
      file_name: '2025 return.pdf',
      storage_path: storagePath,
    });
    const request = { user: { id: ownerId } };

    const response = await POST(request as never, {
      payload: { documentId },
      supabase: client,
    } as never);
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.fileName).toBe('2025 return.pdf');
    expect(body.signedUrl).toBe('https://private.example/signed');
    expect(body).not.toHaveProperty('storagePath');
    expect(signedUrlRequests).toEqual([{ bucket: 'documents', path: storagePath, expiresIn: 300 }]);
  });

  it("does not sign a document row that is unavailable in the authenticated owner's scope", async () => {
    const { client, signedUrlRequests } = createSupabaseDouble(null);
    const request = { user: { id: ownerId } };

    const response = await POST(request as never, {
      payload: { documentId },
      supabase: client,
    } as never);

    expect(response.status).toBe(404);
    expect(signedUrlRequests).toHaveLength(0);
  });

  it('keeps storage paths and checksums out of the paged document-list response', () => {
    const route = readFileSync(path.resolve(__dirname, '../src/app/api/documents/route.ts'), 'utf8');

    expect(route).toContain(".select('id,file_name,file_type,file_size,status,created_at,updated_at')");
    expect(route).toContain('.range(payload.page * 100, payload.page * 100 + 99)');
    expect(route).not.toContain(".select('*')");
    expect(route).not.toContain('storage_path');
    expect(route).not.toContain('checksum_sha256');
  });
});
