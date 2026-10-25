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

function errorMessage(body: unknown): string {
  if (body && typeof body === 'object') {
    const error = (body as Record<string, unknown>).error;
    if (typeof error === 'string') return error;
    if (error && typeof error === 'object' && typeof (error as Record<string, unknown>).message === 'string') {
      return (error as Record<string, unknown>).message as string;
    }
  }
  return 'W-2 source documents could not be loaded.';
}

async function readPage<T>(url: string, collection: string, page: number): Promise<PageResult<T>> {
  const separator = url.includes('?') ? '&' : '?';
  const response = await fetch(`${url}${separator}page=${page}`, { cache: 'no-store' });
  const body = await response.json().catch(() => null);
  if (!response.ok || !body || typeof body !== 'object') throw new Error(errorMessage(body));
  const result = body as Record<string, unknown>;
  if (!Array.isArray(result[collection])) throw new Error('The document source list returned an invalid response.');
  const nextPage = result.nextPage;
  if (nextPage !== null && (!Number.isInteger(nextPage) || Number(nextPage) <= page)) {
    throw new Error('The document source list returned an invalid page cursor.');
  }
  return { rows: result[collection] as T[], nextPage: nextPage === null ? null : Number(nextPage) };
}

async function readAllPages<T>(url: string, collection: string): Promise<T[]> {
  const rows: T[] = [];
  let page: number | null = 0;
  while (page !== null) {
    const pageResult: { readonly rows: readonly T[]; readonly nextPage: number | null } = await readPage<T>(url, collection, page);
    rows.push(...pageResult.rows);
    page = pageResult.nextPage;
  }
  return rows;
}

export function Phase2W2SourceLinks({ w2RecordId, taxYear }: { readonly w2RecordId: string; readonly taxYear: number }) {
  const [documents, setDocuments] = useState<DocumentOption[]>([]);
  const [artifacts, setArtifacts] = useState<SourceArtifactOption[]>([]);
  const [selectedDocumentId, setSelectedDocumentId] = useState('');
  const [selectedSourceKind, setSelectedSourceKind] = useState<'w2' | 'w2_qualified_tip'>('w2');
  const effectiveSourceKind = taxYear >= 2025 ? selectedSourceKind : 'w2';
  const [pageLocator, setPageLocator] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const documentSelectId = useId();
  const pageLocatorId = useId();

  const loadSources = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [allDocuments, allArtifacts] = await Promise.all([
        readAllPages<DocumentOption>('/api/documents', 'documents'),
        readAllPages<SourceArtifactOption>(`/api/tax-accuracy/federal-return/source-artifacts?taxYear=${taxYear}`, 'artifacts'),
      ]);
      setDocuments(allDocuments);
      setArtifacts(allArtifacts.filter((artifact) =>
        artifact.source_record_table === 'tax_w2_records'
        && artifact.source_record_id === w2RecordId
        && (artifact.source_kind === 'w2' || artifact.source_kind === 'w2_qualified_tip')
        && artifact.evidence_status === 'uploaded_needs_review'));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'W-2 source documents could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [taxYear, w2RecordId]);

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
          sourceKind: effectiveSourceKind,
          sourceRecordTable: 'tax_w2_records',
          sourceRecordId: w2RecordId,
          pageLocator: pageLocator.trim() || null,
        }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok || !body || typeof body !== 'object') throw new Error(errorMessage(body));
      const result = body as Record<string, unknown>;
      const artifact = result.artifact as Record<string, unknown> | undefined;
      if (result.saved !== true
        || result.calculationPermitted !== false
        || result.verifiedFactCount !== 0
        || artifact?.evidence_status !== 'uploaded_needs_review') {
        throw new Error('The server returned an invalid W-2 source-evidence status.');
      }
      setSelectedDocumentId('');
      setPageLocator('');
      setNotice(effectiveSourceKind === 'w2_qualified_tip'
        ? 'Tip-support document linked · uploaded, still needs independent amount and eligibility review.'
        : 'Document linked to this W-2 · uploaded, still needs independent review.');
      await loadSources();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'The W-2 document could not be linked.');
    } finally {
      setSaving(false);
    }
  }

  const documentsById = new Map(documents.map((document) => [document.id, document]));
  const hasTipSupportSource = artifacts.some((artifact) => artifact.source_kind === 'w2_qualified_tip');
  return (
    <details className="rounded-md border border-border/60 p-3">
      <summary className="cursor-pointer text-sm font-medium">Supporting documents · {artifacts.length} linked</summary>
      <p className="mt-3 text-xs text-muted-foreground">Link the W-2 document for box comparisons. For 2025 or 2026, link one separate tip statement or payroll record for the qualified-tip amount and eligibility review. Its checksum protects the linked bytes; a link alone does not verify facts or permit calculation.</p>
      {loading ? <p className="mt-3 text-sm text-muted-foreground">Loading private documents…</p> : (
        <>
          <form onSubmit={(event) => void linkDocument(event)} className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto] sm:items-end">
            <div className="space-y-2 sm:col-span-3">
              <Label htmlFor={`w2-source-kind-${w2RecordId}`}>Evidence type</Label>
              <select
                id={`w2-source-kind-${w2RecordId}`}
                value={effectiveSourceKind}
                onChange={(event) => setSelectedSourceKind(event.target.value as 'w2' | 'w2_qualified_tip')}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              >
                <option value="w2">Form W-2 source · boxes and employer details</option>
                {taxYear >= 2025 && <option value="w2_qualified_tip">Tip records · qualified amount and eligibility</option>}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor={documentSelectId}>Private document</Label>
              <select id={documentSelectId} value={selectedDocumentId} onChange={(event) => setSelectedDocumentId(event.target.value)} className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm">
                <option value="">Choose a document</option>
                {documents.map((document) => <option key={document.id} value={document.id}>{document.file_name} · {document.created_at.slice(0, 10)}</option>)}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor={pageLocatorId}>Page or location (optional)</Label>
              <Input id={pageLocatorId} maxLength={160} value={pageLocator} onChange={(event) => setPageLocator(event.target.value)} placeholder="e.g. page 1" />
            </div>
            <Button type="submit" disabled={saving || !selectedDocumentId || (effectiveSourceKind === 'w2_qualified_tip' && hasTipSupportSource)}>{saving ? 'Linking…' : 'Link document'}</Button>
          </form>
          {effectiveSourceKind === 'w2_qualified_tip' && (
            <p className="mt-2 text-xs text-muted-foreground">
              {hasTipSupportSource
                ? 'A tip-support source is already linked to this W-2. Source links are append-only; contact a tax administrator if it is incorrect.'
                : taxYear === 2026
                  ? '2026 tip reviews are retained for draft review only and cannot authorize a calculation.'
                  : 'The reviewer will compare the claimed amount with this source and independently assess each statutory tip criterion.'}
            </p>
          )}
          {documents.length === 0 && <p className="mt-3 text-xs text-muted-foreground">No private documents were found. <Link className="underline" href="/documents">Upload one in Documents</Link>, then return here.</p>}
          {artifacts.length > 0 && (
            <ul className="mt-4 space-y-2">
              {artifacts.map((artifact) => (
                <li key={artifact.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-muted/40 px-3 py-2 text-sm">
                  <span>{documentsById.get(artifact.document_id)?.file_name ?? 'Private source document'}{artifact.page_locator ? ` · ${artifact.page_locator}` : ''}</span>
                  <span className="text-xs text-muted-foreground">{artifact.source_kind === 'w2_qualified_tip' ? 'tip-support source' : 'W-2 source'} · {artifact.evidence_status}</span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
      {notice && <p role="status" className="mt-3 text-sm text-muted-foreground">{notice}</p>}
      <Button type="button" variant="ghost" size="sm" disabled={loading || saving} onClick={() => void loadSources()} className="mt-2">Refresh W-2 document links</Button>
    </details>
  );
}
