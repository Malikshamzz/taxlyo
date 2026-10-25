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

async function readAllPages<T>(url: string, collection: string, label: string): Promise<T[]> {
  const rows: T[] = [];
  let page: number | null = 0;
  while (page !== null) {
    const response = await fetch(`${url}${url.includes('?') ? '&' : '?'}page=${page}`, { cache: 'no-store' });
    const payload = await response.json().catch(() => null);
    if (!response.ok || !payload || typeof payload !== 'object') throw new Error(`${label} could not be loaded.`);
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

export function Phase2Schedule1AMagiSourceLinks({
  sourceRecordId,
  taxYear,
}: {
  readonly sourceRecordId: string;
  readonly taxYear: 2025 | 2026;
}) {
  const sourceRecordTable = taxYear === 2025
    ? 'tax_phase2_schedule1a_magi_facts'
    : 'tax_phase2_schedule1a_2026_magi_facts';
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
        readAllPages<DocumentOption>('/api/documents', 'documents', 'Private documents'),
        readAllPages<SourceArtifactOption>(`/api/tax-accuracy/federal-return/source-artifacts?taxYear=${taxYear}`, 'artifacts', `${taxYear} Schedule 1-A source documents`),
      ]);
      setDocuments(allDocuments);
      setArtifacts(allArtifacts.filter((artifact) =>
        artifact.source_record_table === sourceRecordTable
        && artifact.source_record_id === sourceRecordId
        && artifact.source_kind === 'schedule1a_magi'
        && artifact.evidence_status === 'uploaded_needs_review'));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : `${taxYear} Schedule 1-A source documents could not be loaded.`);
    } finally {
      setLoading(false);
    }
  }, [sourceRecordId, sourceRecordTable, taxYear]);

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
          sourceKind: 'schedule1a_magi',
          sourceRecordTable,
          sourceRecordId,
          pageLocator: pageLocator.trim() || null,
        }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload || typeof payload !== 'object') {
        const message = payload && typeof payload === 'object' ? (payload as Record<string, unknown>).error : null;
        throw new Error(typeof message === 'string' ? message : 'The Schedule 1-A source could not be linked.');
      }
      const result = payload as Record<string, unknown>;
      const artifact = result.artifact as Record<string, unknown> | undefined;
      if (result.saved !== true || result.calculationPermitted !== false || result.verifiedFactCount !== 0
        || artifact?.evidence_status !== 'uploaded_needs_review') {
        throw new Error(`The server returned an invalid ${taxYear} Schedule 1-A source-evidence status.`);
      }
      setSelectedDocumentId('');
      setPageLocator('');
      setNotice('Private source linked with a checksum. The facts still need independent source review.');
      await loadSources();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The Schedule 1-A source could not be linked.');
    } finally {
      setSaving(false);
    }
  }

  const documentsById = new Map(documents.map((document) => [document.id, document]));
  return (
    <details className="rounded-md border border-border/60 p-3 sm:col-span-2">
      <summary className="cursor-pointer text-sm font-medium">Schedule 1-A source documents · {artifacts.length} linked</summary>
      <p className="mt-3 text-xs text-muted-foreground">
        Link the relevant Form 1040, Form 2555, Form 4563, or supporting document to these exact {taxYear} MAGI facts. A checksum-protected link records the file and page only; it does not verify the reported amounts.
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
              <Label htmlFor={pageLocatorId}>Page or line (optional)</Label>
              <Input id={pageLocatorId} maxLength={160} value={pageLocator} onChange={(event) => setPageLocator(event.target.value)} placeholder="e.g. Form 2555, line 45" />
            </div>
            <Button type="button" onClick={() => void linkDocument()} disabled={saving || !selectedDocumentId}>{saving ? 'Linking…' : 'Link document'}</Button>
          </div>
          {documents.length === 0 && <p className="mt-3 text-xs text-muted-foreground">No private documents found. <Link className="underline" href="/documents">Upload one in Documents</Link>, then return here.</p>}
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
      <Button type="button" variant="ghost" size="sm" disabled={loading || saving} onClick={() => void loadSources()} className="mt-2">Refresh Schedule 1-A document links</Button>
    </details>
  );
}
