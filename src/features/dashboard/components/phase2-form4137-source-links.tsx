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

interface ArtifactOption {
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
    const response = await fetch(`${url}${url.includes('?') ? '&' : '?'}page=${page}`, { cache: 'no-store' });
    const body = await response.json().catch(() => null);
    if (!response.ok || !body || typeof body !== 'object') throw new Error('Form 4137 private sources could not be loaded.');
    const result = body as Record<string, unknown>;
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

export function Phase2Form4137SourceLinks({ recipientFactId, taxYear, purpose = 'qualified-tip' }: {
  readonly recipientFactId: string;
  readonly taxYear: 2024 | 2025 | 2026;
  readonly purpose?: 'qualified-tip' | 'employer-identity';
}) {
  const sourceKind = purpose === 'employer-identity' ? 'form_4137_employer_identity' : 'form_4137_qualified_tip';
  const isIdentity = purpose === 'employer-identity';
  const [documents, setDocuments] = useState<DocumentOption[]>([]);
  const [artifacts, setArtifacts] = useState<ArtifactOption[]>([]);
  const [selectedDocumentId, setSelectedDocumentId] = useState('');
  const [pageLocator, setPageLocator] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const selectId = useId();
  const pageId = useId();

  const loadSources = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [documentRows, artifactRows] = await Promise.all([
        readCollection<DocumentOption>('/api/documents', 'documents'),
        readCollection<ArtifactOption>(`/api/tax-accuracy/federal-return/source-artifacts?taxYear=${taxYear}`, 'artifacts'),
      ]);
      setDocuments(documentRows);
      setArtifacts(artifactRows.filter((row) => row.source_record_table === 'tax_form_4137_recipient_facts'
        && row.source_record_id === recipientFactId
        && row.source_kind === sourceKind
        && row.evidence_status === 'uploaded_needs_review'));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Form 4137 private sources could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [recipientFactId, sourceKind, taxYear]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void loadSources(); }, 0);
    return () => window.clearTimeout(timer);
  }, [loadSources]);

  async function linkDocument() {
    if (artifacts.length > 0) {
      setError(`A ${isIdentity ? 'Form 4137 identity' : 'qualified-tip'} source is already linked to this recipient row. The link is append-only; contact an administrator if it is incorrect.`);
      return;
    }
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
          sourceKind,
          sourceRecordTable: 'tax_form_4137_recipient_facts',
          sourceRecordId: recipientFactId,
          pageLocator: pageLocator.trim() || null,
        }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok || !body || typeof body !== 'object') {
        const message = body && typeof body === 'object' ? (body as Record<string, unknown>).error : null;
        throw new Error(typeof message === 'string' ? message : 'The Form 4137 source could not be linked.');
      }
      const result = body as Record<string, unknown>;
      const artifact = result.artifact as Record<string, unknown> | undefined;
      if (result.saved !== true || result.calculationPermitted !== false || result.verifiedFactCount !== 0
        || artifact?.evidence_status !== 'uploaded_needs_review') {
        throw new Error('The server returned an invalid Form 4137 source evidence status.');
      }
      setSelectedDocumentId('');
      setPageLocator('');
      setNotice(isIdentity
        ? 'The source is linked with its private-file checksum. A separate tax reviewer must compare each W-2 employer EIN with the EIN shown on Form 4137. This does not establish calculation permission.'
        : 'The source is linked with its private-file checksum. A separate tax reviewer must compare each reported qualified amount; this does not establish eligibility or permit calculation.');
      await loadSources();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The Form 4137 source could not be linked.');
    } finally {
      setSaving(false);
    }
  }

  const documentsById = new Map(documents.map((document) => [document.id, document]));
  return (
    <details className="rounded-md border border-border/60 p-3">
      <summary className="cursor-pointer text-sm font-medium">{isIdentity ? 'Form 4137 employer identity evidence' : 'Form 4137 qualified-tip evidence'} · {artifacts.length} linked</summary>
      <p className="mt-3 text-xs text-muted-foreground">
        {isIdentity
          ? 'Link the private Form 4137 source showing the employer names and EINs. A reviewer compares each Form 4137 employer EIN against the exact active W-2 row and its linked source. EIN matching does not reconcile reported amounts or decide tax treatment.'
          : `For 2025 or draft 2026, link the private source that supports the reported qualified-tip subset included in Form 4137 line 1(c). A reviewer compares every saved employer amount with this document, including an explicit zero. The comparison does not decide statutory eligibility or tax treatment.`}
      </p>
      <p className="mt-2 text-xs text-muted-foreground">Choose carefully: this evidence category accepts one append-only source link for the recipient row, while the reviewer records a separate page comparison for each employer.</p>
      {loading ? <p className="mt-3 text-sm text-muted-foreground">Loading private documents…</p> : (
        <>
          {artifacts.length === 0 ? (
            <div className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto] sm:items-end">
              <div className="space-y-2">
                <Label htmlFor={selectId}>Private document</Label>
                <select id={selectId} value={selectedDocumentId} onChange={(event) => setSelectedDocumentId(event.target.value)} className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm">
                  <option value="">Choose a document</option>
                  {documents.map((document) => <option key={document.id} value={document.id}>{document.file_name} · {document.created_at.slice(0, 10)}</option>)}
                </select>
              </div>
              <div className="space-y-2">
                <Label htmlFor={pageId}>Page or location (optional)</Label>
                <Input id={pageId} maxLength={160} value={pageLocator} onChange={(event) => setPageLocator(event.target.value)} placeholder="e.g. Form 4137, page 1" />
              </div>
              <Button type="button" disabled={saving || !selectedDocumentId} onClick={() => void linkDocument()}>{saving ? 'Linking…' : 'Link document'}</Button>
            </div>
          ) : (
            <ul className="mt-4 space-y-2">
              {artifacts.map((artifact) => (
                <li key={artifact.id} className="rounded-md bg-muted/40 px-3 py-2 text-sm">
                  {documentsById.get(artifact.document_id)?.file_name ?? 'Private source document'}{artifact.page_locator ? ` · ${artifact.page_locator}` : ''}
                  <span className="ml-2 text-xs text-muted-foreground">uploaded_needs_review</span>
                </li>
              ))}
            </ul>
          )}
          {documents.length === 0 && <p className="mt-3 text-xs text-muted-foreground">No private documents were found. <Link className="underline" href="/documents">Upload one in Documents</Link>, then return here.</p>}
        </>
      )}
      {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
      {notice && <p role="status" className="mt-3 text-sm text-muted-foreground">{notice}</p>}
      <Button type="button" variant="ghost" size="sm" disabled={loading || saving} onClick={() => void loadSources()} className="mt-2">Refresh Form 4137 document links</Button>
    </details>
  );
}
