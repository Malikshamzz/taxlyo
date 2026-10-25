'use client';

import { useCallback, useEffect, useId, useState } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

interface DocumentOption {
  readonly id: string;
  readonly file_name: string;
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

async function readCollection<T>(url: string, collection: string): Promise<T[]> {
  const rows: T[] = [];
  let page: number | null = 0;
  while (page !== null) {
    const separator = url.includes('?') ? '&' : '?';
    const response = await fetch(`${url}${separator}page=${page}`, { cache: 'no-store' });
    const payload = await response.json().catch(() => null);
    if (!response.ok || !payload || typeof payload !== 'object') throw new Error('Form 8919 source documents could not be loaded.');
    const result = payload as Record<string, unknown>;
    if (!Array.isArray(result[collection])) throw new Error('The private source list returned an invalid response.');
    rows.push(...result[collection] as T[]);
    const nextPage = result.nextPage;
    if (nextPage !== null && (!Number.isInteger(nextPage) || Number(nextPage) <= page)) {
      throw new Error('The private source list returned an invalid page cursor.');
    }
    page = nextPage === null ? null : Number(nextPage);
  }
  return rows;
}

export function Phase2Form8919SourceLinks({ recipientFactId, taxYear }: { readonly recipientFactId: string; readonly taxYear: 2024 | 2025 | 2026 }) {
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
    setLoading(true);
    setError('');
    try {
      const [allDocuments, allArtifacts] = await Promise.all([
        readCollection<DocumentOption>('/api/documents', 'documents'),
        readCollection<SourceArtifactOption>(`/api/tax-accuracy/federal-return/source-artifacts?taxYear=${taxYear}`, 'artifacts'),
      ]);
      setDocuments(allDocuments);
      setArtifacts(allArtifacts.filter((artifact) =>
        artifact.source_record_table === 'tax_form_8919_recipient_facts'
        && artifact.source_record_id === recipientFactId
        && artifact.source_kind === 'form_8919'
        && artifact.evidence_status === 'uploaded_needs_review'));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Form 8919 source documents could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [recipientFactId, taxYear]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void loadSources(); }, 0);
    return () => window.clearTimeout(timer);
  }, [loadSources]);

  async function linkDocument() {
    if (!selectedDocumentId) {
      setError('Choose a private document before linking it.');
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
          sourceKind: 'form_8919',
          sourceRecordTable: 'tax_form_8919_recipient_facts',
          sourceRecordId: recipientFactId,
          pageLocator: pageLocator.trim() || null,
        }),
      });
      const payload = await response.json().catch(() => null);
      const artifact = payload && typeof payload === 'object'
        ? (payload as Record<string, unknown>).artifact as Record<string, unknown> | undefined
        : undefined;
      if (!response.ok || !payload || typeof payload !== 'object') {
        const message = payload && typeof payload === 'object'
          ? (payload as Record<string, unknown>).error
          : null;
        throw new Error(typeof message === 'string' ? message : 'The Form 8919 source could not be linked.');
      }
      const result = payload as Record<string, unknown>;
      if (result.saved !== true || result.calculationPermitted !== false || result.verifiedFactCount !== 0
        || artifact?.evidence_status !== 'uploaded_needs_review') {
        throw new Error('The server returned an invalid Form 8919 source-evidence status.');
      }
      setSelectedDocumentId('');
      setPageLocator('');
      setNotice('Source linked with its private-file checksum. A separate tax reviewer must compare the saved fields; the link does not establish worker status.');
      await loadSources();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The Form 8919 source could not be linked.');
    } finally {
      setSaving(false);
    }
  }

  const documentsById = new Map(documents.map((document) => [document.id, document]));
  return (
    <details className="rounded-md border border-border/60 p-3">
      <summary className="cursor-pointer text-sm font-medium">Form 8919 evidence · {artifacts.length} linked</summary>
      <p className="mt-3 text-xs text-muted-foreground">
        Link the filed Form 8919 or supporting wage, 1099, SS-8, or IRS correspondence. A tax reviewer can compare selected reported fields against these exact private bytes. A match does not determine worker status, IRS agreement, or tax treatment.
      </p>
      {loading ? <p className="mt-3 text-sm text-muted-foreground">Loading private documents…</p> : (
        <>
          <div className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto] sm:items-end">
            <div className="space-y-2">
              <Label htmlFor={documentSelectId}>Private document</Label>
              <select id={documentSelectId} value={selectedDocumentId} onChange={(event) => setSelectedDocumentId(event.target.value)} className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm">
                <option value="">Choose a document</option>
                {documents.map((document) => <option key={document.id} value={document.id}>{document.file_name} · {document.created_at.slice(0, 10)}</option>)}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor={pageLocatorId}>Page or location (optional)</Label>
              <Input id={pageLocatorId} maxLength={160} value={pageLocator} onChange={(event) => setPageLocator(event.target.value)} placeholder="e.g. Form 8919, page 1" />
            </div>
            <Button type="button" onClick={() => void linkDocument()} disabled={saving || !selectedDocumentId}>{saving ? 'Linking…' : 'Link document'}</Button>
          </div>
          {documents.length === 0 && <p className="mt-3 text-xs text-muted-foreground">No private documents were found. <Link className="underline" href="/documents">Upload one in Documents</Link>, then return here.</p>}
          {artifacts.length > 0 && (
            <ul className="mt-4 space-y-2">
              {artifacts.map((artifact) => (
                <li key={artifact.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-muted/40 px-3 py-2 text-sm">
                  <span>{documentsById.get(artifact.document_id)?.file_name ?? 'Private source document'}{artifact.page_locator ? ` · ${artifact.page_locator}` : ''}</span>
                  <span className="text-xs text-muted-foreground">uploaded_needs_review</span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
      {notice && <p role="status" className="mt-3 text-sm text-muted-foreground">{notice}</p>}
      <Button type="button" variant="ghost" size="sm" disabled={loading || saving} onClick={() => void loadSources()} className="mt-2">Refresh Form 8919 document links</Button>
    </details>
  );
}
