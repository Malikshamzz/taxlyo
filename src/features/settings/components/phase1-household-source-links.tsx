'use client';

import { useCallback, useEffect, useId, useState } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

interface DocumentOption {
  readonly id: string;
  readonly file_name: string;
  readonly file_type: string;
  readonly file_size: number;
  readonly status: string;
  readonly created_at: string;
}

interface SourceArtifactOption {
  readonly id: string;
  readonly document_id: string;
  readonly source_record_table: string;
  readonly source_record_id: string;
  readonly source_kind: string;
  readonly page_locator: string | null;
  readonly evidence_status: string;
  readonly created_at: string;
}

interface PageResult<T> {
  readonly rows: readonly T[];
  readonly nextPage: number | null;
}

function responseError(body: unknown): string {
  if (body && typeof body === 'object') {
    const error = (body as Record<string, unknown>).error;
    if (typeof error === 'string') return error;
    if (error && typeof error === 'object' && typeof (error as Record<string, unknown>).message === 'string') {
      return (error as Record<string, unknown>).message as string;
    }
  }
  return 'The document source link could not be loaded.';
}

async function readPage<T>(url: string, collection: string, page: number): Promise<PageResult<T>> {
  const separator = url.includes('?') ? '&' : '?';
  const response = await fetch(`${url}${separator}page=${page}`, { cache: 'no-store' });
  const body = await response.json().catch(() => null);
  if (!response.ok || !body || typeof body !== 'object') throw new Error(responseError(body));
  const record = body as Record<string, unknown>;
  if (!Array.isArray(record[collection])) throw new Error('The document source list returned an invalid response.');
  const nextPage = record.nextPage;
  if (nextPage !== null && (!Number.isInteger(nextPage) || Number(nextPage) <= page)) {
    throw new Error('The document source list returned an invalid page cursor.');
  }
  return { rows: record[collection] as T[], nextPage: nextPage === null ? null : Number(nextPage) };
}

async function readAllPages<T>(url: string, collection: string): Promise<T[]> {
  const rows: T[] = [];
  let page: number | null = 0;
  while (page !== null) {
    const pageResult: PageResult<T> = await readPage<T>(url, collection, page);
    rows.push(...pageResult.rows);
    page = pageResult.nextPage;
  }
  return rows;
}

export function Phase1HouseholdSourceLinks({ memberId, taxYear }: { memberId: string; taxYear: number }) {
  const [documents, setDocuments] = useState<DocumentOption[]>([]);
  const [artifacts, setArtifacts] = useState<SourceArtifactOption[]>([]);
  const [selectedDocumentId, setSelectedDocumentId] = useState('');
  const [pageLocator, setPageLocator] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const documentSelectId = useId();
  const pageLocatorId = useId();

  const loadSources = useCallback(async () => {
    if (taxYear < 2024 || taxYear > 2026) {
      setDocuments([]);
      setArtifacts([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const [allDocuments, allArtifacts] = await Promise.all([
        readAllPages<DocumentOption>('/api/documents', 'documents'),
        readAllPages<SourceArtifactOption>(`/api/tax-accuracy/federal-return/source-artifacts?taxYear=${taxYear}`, 'artifacts'),
      ]);
      setDocuments(allDocuments);
      setArtifacts(allArtifacts.filter((artifact) =>
        artifact.source_record_table === 'household_members'
        && artifact.source_record_id === memberId
        && artifact.evidence_status === 'uploaded_needs_review'));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'The document source list could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [memberId, taxYear]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void loadSources(); }, 0);
    return () => window.clearTimeout(timer);
  }, [loadSources]);

  async function linkDocument(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedDocumentId) {
      setError('Choose a document before linking it.');
      return;
    }
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const response = await fetch('/api/tax-accuracy/federal-return/source-artifacts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          taxYear,
          documentId: selectedDocumentId,
          sourceKind: 'taxpayer_identity',
          sourceRecordTable: 'household_members',
          sourceRecordId: memberId,
          pageLocator: pageLocator.trim() || null,
        }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok || !body || typeof body !== 'object') throw new Error(responseError(body));
      const result = body as Record<string, unknown>;
      const artifact = result.artifact as Record<string, unknown> | undefined;
      if (result.saved !== true
        || result.calculationPermitted !== false
        || result.verifiedFactCount !== 0
        || artifact?.evidence_status !== 'uploaded_needs_review') {
        throw new Error('The server returned an invalid source-evidence status.');
      }
      setSelectedDocumentId('');
      setPageLocator('');
      setNotice('Document linked to this household record · uploaded, still needs review.');
      await loadSources();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'The document could not be linked.');
    } finally {
      setSaving(false);
    }
  }

  if (taxYear < 2024 || taxYear > 2026) {
    return (
      <p className="rounded-md border border-border/60 p-3 text-xs text-muted-foreground">
        Source-document linking is currently available for tax years 2024–2026. This does not change the reported-fact status.
      </p>
    );
  }

  const documentsById = new Map(documents.map((document) => [document.id, document]));

  return (
    <details className="rounded-md border border-border/60 p-3">
      <summary className="cursor-pointer text-sm font-medium">Supporting documents · {artifacts.length} linked</summary>
      <p className="mt-3 text-xs text-muted-foreground">
        Link a private document already in Documents to this household row. The upload checksum protects the exact file bytes; it does not verify any fact or authorize a calculation.
      </p>

      {loading ? <p className="mt-3 text-sm text-muted-foreground">Loading private documents…</p> : (
        <>
          <form onSubmit={linkDocument} className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto] sm:items-end">
            <div className="space-y-2">
              <Label htmlFor={documentSelectId}>Private document</Label>
              <select id={documentSelectId} value={selectedDocumentId} onChange={(event) => setSelectedDocumentId(event.target.value)} className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm">
                <option value="">Choose a document</option>
                {documents.map((document) => (
                  <option key={document.id} value={document.id}>{document.file_name} · {document.created_at.slice(0, 10)}</option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor={pageLocatorId}>Page or location (optional)</Label>
              <Input id={pageLocatorId} maxLength={160} value={pageLocator} onChange={(event) => setPageLocator(event.target.value)} placeholder="e.g. page 2" />
            </div>
            <Button type="submit" disabled={saving || !selectedDocumentId}>{saving ? 'Linking…' : 'Link document'}</Button>
          </form>
          {documents.length === 0 && <p className="mt-3 text-xs text-muted-foreground">No private documents were found. <Link className="underline" href="/documents">Upload one in Documents</Link>, then return here.</p>}
          {artifacts.length > 0 && (
            <ul className="mt-4 space-y-2">
              {artifacts.map((artifact) => {
                const document = documentsById.get(artifact.document_id);
                return (
                  <li key={artifact.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-muted/40 px-3 py-2 text-sm">
                    <span>{document?.file_name ?? 'Private source document'}{artifact.page_locator ? ` · ${artifact.page_locator}` : ''}</span>
                    <span className="text-xs text-muted-foreground">uploaded_needs_review</span>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
      {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
      {notice && <p role="status" className="mt-3 text-sm text-muted-foreground">{notice}</p>}
      <Button type="button" variant="ghost" size="sm" disabled={loading || saving} onClick={() => void loadSources()} className="mt-2">Refresh document links</Button>
    </details>
  );
}
