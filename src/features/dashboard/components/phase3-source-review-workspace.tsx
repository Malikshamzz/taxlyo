'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

type Phase3ReviewableTable =
  | 'tax_businesses'
  | 'tax_1099_forms'
  | 'tax_business_receipts'
  | 'tax_business_expenses'
  | 'tax_business_vehicles'
  | 'tax_business_home_offices'
  | 'tax_business_assets';

type ReviewOutcome =
  | 'taxpayer_matches_source'
  | 'taxpayer_conflicts_with_source'
  | 'taxpayer_unable_to_reconcile';

interface DocumentOption {
  readonly id: string;
  readonly file_name: string;
  readonly file_type: string;
  readonly created_at: string;
}

interface SourceArtifactOption {
  readonly id: string;
  readonly document_id: string;
  readonly source_record_table: Phase3ReviewableTable;
  readonly source_record_id: string;
  readonly source_kind: string;
  readonly page_locator: string | null;
  readonly created_at: string;
}

interface CandidateField {
  readonly field: string;
  readonly label: string;
  readonly value: string | number | boolean;
}

interface CandidateRecord {
  readonly table: Phase3ReviewableTable;
  readonly recordId: string;
  readonly label: string;
  readonly fields: readonly CandidateField[];
}

interface ReviewStatus {
  readonly id: string;
  readonly sourceRecordTable: Phase3ReviewableTable;
  readonly sourceRecordId: string;
  readonly sourceArtifactId: string;
  readonly sourceField: string;
  readonly outcome: ReviewOutcome;
  readonly createdAt: string;
  readonly reviewStatus: 'current' | 'stale' | 'superseded';
  readonly isCurrent: boolean;
}

interface CandidatePage {
  readonly candidateRecords: readonly CandidateRecord[];
  readonly reviews: readonly ReviewStatus[];
  readonly nextPage: number | null;
  readonly dataQualityBlockers: readonly string[];
  readonly calculationPermitted: false;
  readonly verifiedFactCount: 0;
}

interface DocumentPageResponse {
  readonly documents: readonly DocumentOption[];
  readonly nextPage: number | null;
}

interface ArtifactPageResponse {
  readonly artifacts: readonly SourceArtifactOption[];
  readonly nextPage: number | null;
}

const tableOptions: readonly { readonly value: Phase3ReviewableTable; readonly label: string }[] = [
  { value: 'tax_businesses', label: 'Businesses' },
  { value: 'tax_1099_forms', label: 'Forms 1099' },
  { value: 'tax_business_receipts', label: 'Receipt reconciliations' },
  { value: 'tax_business_expenses', label: 'Business expenses' },
  { value: 'tax_business_vehicles', label: 'Business vehicles' },
  { value: 'tax_business_home_offices', label: 'Home offices' },
  { value: 'tax_business_assets', label: 'Business assets' },
];

const outcomeOptions: readonly { readonly value: ReviewOutcome; readonly label: string }[] = [
  { value: 'taxpayer_matches_source', label: 'I compared it and it matches this source' },
  { value: 'taxpayer_conflicts_with_source', label: 'It conflicts with this source' },
  { value: 'taxpayer_unable_to_reconcile', label: 'I could not reconcile it' },
];

const EMPTY_REVIEW_STATUSES: readonly ReviewStatus[] = [];

async function readJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { cache: 'no-store', ...init });
  const payload = await response.json() as T & { error?: string | { message?: string } };
  if (!response.ok) {
    const message = typeof payload.error === 'string'
      ? payload.error
      : payload.error?.message;
    throw new Error(message ?? 'The source-review request failed.');
  }
  return payload;
}

async function readAllPages<T>(endpoint: string, key: 'documents' | 'artifacts'): Promise<T[]> {
  const rows: T[] = [];
  let page: number | null = 0;
  while (page !== null) {
    const separator = endpoint.includes('?') ? '&' : '?';
    const result: DocumentPageResponse | ArtifactPageResponse = key === 'documents'
      ? await readJson<DocumentPageResponse>(`${endpoint}${separator}page=${page}`)
      : await readJson<ArtifactPageResponse>(`${endpoint}${separator}page=${page}`);
    const batch: readonly T[] = key === 'documents'
      ? (result as DocumentPageResponse).documents as readonly T[]
      : (result as ArtifactPageResponse).artifacts as readonly T[];
    if (!Array.isArray(batch)) throw new Error('A source list response had an invalid shape.');
    rows.push(...batch);
    const followingPage: number | null = result.nextPage;
    if (followingPage !== null && (!Number.isSafeInteger(followingPage) || followingPage !== page + 1)) {
      throw new Error('A source list page could not be continued safely.');
    }
    page = followingPage;
  }
  return rows;
}

async function readCandidatePage(
  taxYear: number,
  table: Phase3ReviewableTable,
  page: number,
): Promise<CandidatePage> {
  const query = new URLSearchParams({ taxYear: String(taxYear), sourceRecordTable: table, page: String(page) });
  return readJson<CandidatePage>(`/api/tax-accuracy/federal-return/source-reviews?${query}`);
}

function formatFieldValue(field: string, value: string | number | boolean): string {
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (field.endsWith('_cents')) return `${value} cents`;
  if (field.endsWith('_percentage') || field.endsWith('_rate_percent')) return `${value}%`;
  return String(value);
}

function outcomeLabel(outcome: ReviewOutcome): string {
  return outcomeOptions.find((option) => option.value === outcome)?.label ?? outcome;
}

function sourceKindForTable(table: Phase3ReviewableTable): '1099' | 'schedule_c' {
  return table === 'tax_1099_forms' ? '1099' : 'schedule_c';
}

export function Phase3SourceReviewWorkspace({ taxYear }: { taxYear: number }) {
  const [table, setTable] = useState<Phase3ReviewableTable>('tax_business_expenses');
  const [documents, setDocuments] = useState<readonly DocumentOption[]>([]);
  const [artifacts, setArtifacts] = useState<readonly SourceArtifactOption[]>([]);
  const [candidates, setCandidates] = useState<readonly CandidateRecord[]>([]);
  const [reviews, setReviews] = useState<readonly ReviewStatus[]>([]);
  const [reviewBlockers, setReviewBlockers] = useState<readonly string[]>([]);
  const [nextPage, setNextPage] = useState<number | null>(null);
  const [recordId, setRecordId] = useState('');
  const [field, setField] = useState('');
  const [documentId, setDocumentId] = useState('');
  const [pageLocator, setPageLocator] = useState('');
  const [outcome, setOutcome] = useState<ReviewOutcome | ''>('');
  const [optionsLoadedForTaxYear, setOptionsLoadedForTaxYear] = useState<number | null>(null);
  const [loadedCandidateQuery, setLoadedCandidateQuery] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const candidateQueryKey = `${taxYear}:${table}`;
  const loadingOptions = optionsLoadedForTaxYear !== taxYear;
  const loadingCandidates = loadedCandidateQuery !== candidateQueryKey;

  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      readAllPages<DocumentOption>('/api/documents', 'documents'),
      readAllPages<SourceArtifactOption>(`/api/tax-accuracy/federal-return/source-artifacts?taxYear=${taxYear}`, 'artifacts'),
    ]).then(([loadedDocuments, loadedArtifacts]) => {
      if (cancelled) return;
      setDocuments(loadedDocuments);
      setArtifacts(loadedArtifacts);
      setDocumentId((current) => current || loadedDocuments[0]?.id || '');
    }).catch((cause: unknown) => {
      if (!cancelled) setError(cause instanceof Error ? cause.message : 'Source documents could not be loaded.');
    }).finally(() => {
      if (!cancelled) setOptionsLoadedForTaxYear(taxYear);
    });
    return () => { cancelled = true; };
  }, [taxYear]);

  useEffect(() => {
    let cancelled = false;
    void readCandidatePage(taxYear, table, 0).then((result) => {
      if (cancelled) return;
      if (result.calculationPermitted || result.verifiedFactCount !== 0) {
        throw new Error('Source review cannot authorize a tax calculation.');
      }
      setCandidates(result.candidateRecords);
      setReviews(result.reviews);
      setReviewBlockers(result.dataQualityBlockers);
      setNextPage(result.nextPage);
      setRecordId(result.candidateRecords[0]?.recordId ?? '');
      setField(result.candidateRecords[0]?.fields[0]?.field ?? '');
      setError(null);
      setLoadedCandidateQuery(candidateQueryKey);
    }).catch((cause: unknown) => {
      if (!cancelled) {
        setCandidates([]);
        setReviews([]);
        setReviewBlockers([]);
        setNextPage(null);
        setRecordId('');
        setField('');
        setError(cause instanceof Error ? cause.message : 'Phase 3 facts could not be loaded.');
        setLoadedCandidateQuery(candidateQueryKey);
      }
    });
    return () => { cancelled = true; };
  }, [taxYear, table, candidateQueryKey]);

  const visibleCandidates = loadingCandidates ? [] : candidates;
  const visibleReviews = loadingCandidates ? EMPTY_REVIEW_STATUSES : reviews;
  const visibleNextPage = loadingCandidates ? null : nextPage;
  const selectedRecord = visibleCandidates.find((candidate) => candidate.recordId === recordId);
  const selectedField = selectedRecord?.fields.find((candidateField) => candidateField.field === field);
  const selectedDocument = loadingOptions ? undefined : documents.find((document) => document.id === documentId);
  const recordReviews = useMemo(() => visibleReviews
    .filter((review) => review.sourceRecordTable === table && review.sourceRecordId === recordId
      && review.sourceField === field)
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt)), [visibleReviews, table, recordId, field]);

  const loadMore = async () => {
    if (nextPage === null || loadingMore) return;
    setLoadingMore(true);
    setError(null);
    try {
      const page = nextPage;
      const result = await readCandidatePage(taxYear, table, page);
      setCandidates((current) => [...current, ...result.candidateRecords]);
      setReviews((current) => [...current, ...result.reviews]);
      setReviewBlockers(result.dataQualityBlockers);
      setNextPage(result.nextPage);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'More Phase 3 facts could not be loaded.');
    } finally {
      setLoadingMore(false);
    }
  };

  const openSourceDocument = () => {
    if (!selectedDocument) return;
    const openedWindow = window.open('about:blank', '_blank');
    if (!openedWindow) {
      setError('Allow a new tab to open this private document.');
      return;
    }
    openedWindow.opener = null;
    openedWindow.document.title = `Opening ${selectedDocument.file_name}`;
    openedWindow.document.body.textContent = 'Checking document access…';
    void readJson<{ signedUrl: string }>('/api/documents/signed-download', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ documentId: selectedDocument.id }),
    }).then(({ signedUrl }) => {
      openedWindow.location.replace(signedUrl);
    }).catch((cause: unknown) => {
      openedWindow.close();
      setError(cause instanceof Error ? cause.message : 'The private source document could not be opened.');
    });
  };

  const submitReview = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedRecord || !selectedField || !selectedDocument || !outcome || saving) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const sourceKind = sourceKindForTable(table);
      const normalizedLocator = pageLocator.trim();
      let artifact = artifacts.find((candidate) => candidate.document_id === documentId
        && candidate.source_record_table === table
        && candidate.source_record_id === recordId
        && candidate.source_kind === sourceKind
        && candidate.page_locator === (normalizedLocator || null));

      if (!artifact) {
        const linked = await readJson<{
          artifact: SourceArtifactOption;
        }>('/api/tax-accuracy/federal-return/source-artifacts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            taxYear,
            documentId,
            sourceKind,
            sourceRecordTable: table,
            sourceRecordId: recordId,
            pageLocator: normalizedLocator || null,
          }),
        });
        artifact = linked.artifact;
        setArtifacts((current) => [artifact as SourceArtifactOption, ...current]);
      }

      const saved = await readJson<{
        review: ReviewStatus;
        calculationPermitted: false;
        verifiedFactCount: 0;
      }>('/api/tax-accuracy/federal-return/source-reviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          taxYear,
          sourceArtifactId: artifact.id,
          sourceRecordTable: table,
          sourceRecordId: recordId,
          sourceField: field,
          reviewOutcome: outcome,
        }),
      });
      if (saved.calculationPermitted || saved.verifiedFactCount !== 0) {
        throw new Error('Source review cannot authorize a tax calculation.');
      }
      setReviews((current) => [
        ...current.map((review) => review.sourceRecordTable === table
          && review.sourceRecordId === recordId
          && review.sourceField === field
          && review.isCurrent
          ? { ...review, reviewStatus: 'superseded' as const, isCurrent: false }
          : review),
        saved.review,
      ]);
      setNotice('Your comparison was saved as a taxpayer claim. It does not verify the fact or enable a calculation.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The source comparison could not be saved.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card aria-labelledby="phase3-source-review-title">
      <CardHeader>
        <CardTitle id="phase3-source-review-title">Compare Schedule C facts with source documents</CardTitle>
        <CardDescription>
          Tax year {taxYear}. Open the private document, compare the selected persisted value, and record your own result. TaxLayer does not extract or independently verify the document here.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="rounded-md border bg-muted/35 px-3 py-2 text-sm text-muted-foreground">
          These records remain review-only. A match is not a tax-law decision, independent review, or permission to calculate.
        </p>

        {error && <p role="alert" className="rounded-md border border-destructive/40 px-3 py-2 text-sm text-destructive">{error}</p>}
        {notice && <p role="status" className="rounded-md border border-emerald-600/30 px-3 py-2 text-sm">{notice}</p>}
        {reviewBlockers.length > 0 && (
          <details className="rounded-md border px-3 py-2 text-sm">
            <summary className="cursor-pointer">Persisted-data blockers ({reviewBlockers.length})</summary>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
              {reviewBlockers.map((blocker) => <li key={blocker}>{blocker}</li>)}
            </ul>
          </details>
        )}

        <div className="grid gap-4 md:grid-cols-2">
          <label className="space-y-1 text-sm">
            <span className="font-medium">Fact group</span>
            <select
              className="w-full rounded-md border bg-background px-3 py-2"
              value={table}
              onChange={(event) => setTable(event.target.value as Phase3ReviewableTable)}
            >
              {tableOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </label>
          <label className="space-y-1 text-sm">
            <span className="font-medium">Persisted record</span>
            <select
              className="w-full rounded-md border bg-background px-3 py-2"
              value={recordId}
              onChange={(event) => {
                const nextRecord = candidates.find((candidate) => candidate.recordId === event.target.value);
                setRecordId(event.target.value);
                setField(nextRecord?.fields[0]?.field ?? '');
              }}
              disabled={loadingCandidates || visibleCandidates.length === 0}
            >
              {visibleCandidates.length === 0 && <option value="">No reviewable records found</option>}
              {visibleCandidates.map((candidate) => <option key={candidate.recordId} value={candidate.recordId}>{candidate.label}</option>)}
            </select>
          </label>
          <label className="space-y-1 text-sm">
            <span className="font-medium">Fact field</span>
            <select
              className="w-full rounded-md border bg-background px-3 py-2"
              value={field}
              onChange={(event) => setField(event.target.value)}
              disabled={!selectedRecord}
            >
              {selectedRecord?.fields.map((candidateField) => (
                <option key={candidateField.field} value={candidateField.field}>{candidateField.label}</option>
              ))}
            </select>
          </label>
          <div className="space-y-1 text-sm">
            <span className="font-medium">Persisted value</span>
            <p className="min-h-10 rounded-md border bg-muted/25 px-3 py-2 font-mono text-xs break-all">
              {selectedField ? formatFieldValue(selectedField.field, selectedField.value) : 'No reviewable value selected'}
            </p>
          </div>
          <label className="space-y-1 text-sm">
            <span className="font-medium">Uploaded source document</span>
            <select
              className="w-full rounded-md border bg-background px-3 py-2"
              value={documentId}
              onChange={(event) => setDocumentId(event.target.value)}
              disabled={loadingOptions || documents.length === 0}
            >
              {documents.length === 0 && <option value="">No uploaded documents</option>}
              {documents.map((document) => (
                <option key={document.id} value={document.id}>{document.file_name}</option>
              ))}
            </select>
          </label>
          <div className="flex items-end">
            <button
              type="button"
              className="rounded-md border px-3 py-2 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50"
              onClick={openSourceDocument}
              disabled={loadingOptions || !selectedDocument}
            >
              Open private source document
            </button>
          </div>
          <label className="space-y-1 text-sm">
            <span className="font-medium">Page or source location (optional)</span>
            <input
              className="w-full rounded-md border bg-background px-3 py-2"
              value={pageLocator}
              onChange={(event) => setPageLocator(event.target.value)}
              maxLength={160}
              placeholder="For example: page 2, box 1"
            />
          </label>
          <label className="space-y-1 text-sm">
            <span className="font-medium">Your comparison</span>
            <select
              className="w-full rounded-md border bg-background px-3 py-2"
              value={outcome}
              onChange={(event) => setOutcome(event.target.value as ReviewOutcome | '')}
              required
            >
              <option value="">Choose a result</option>
              {outcomeOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </label>
        </div>

        {!loadingCandidates && visibleCandidates.length === 0 && (
          <p className="text-sm text-muted-foreground">
            No persisted non-null values in this group are available for field review. Missing values remain unknown.
          </p>
        )}
        {!loadingOptions && documents.length === 0 && (
          <p className="text-sm text-muted-foreground">
            Upload the source document in the <Link className="underline" href="/documents">Document Vault</Link> before recording a comparison.
          </p>
        )}

        {visibleNextPage !== null && (
          <button
            type="button"
            className="rounded-md border px-3 py-2 text-sm disabled:opacity-50"
            onClick={() => void loadMore()}
            disabled={loadingMore}
          >
            {loadingMore ? 'Loading more records…' : `Load more records (${visibleCandidates.length} loaded)`}
          </button>
        )}

        {recordReviews.length > 0 && (
          <section aria-label="Previous comparisons" className="rounded-md border p-3">
            <h3 className="text-sm font-semibold">Previous comparisons for this field</h3>
            <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
              {recordReviews.map((review) => (
                <li key={review.id}>
                  {new Date(review.createdAt).toLocaleString()} · {outcomeLabel(review.outcome)} · {review.reviewStatus}
                </li>
              ))}
            </ul>
          </section>
        )}

        <form onSubmit={(event) => void submitReview(event)}>
          <button
            type="submit"
            className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:cursor-not-allowed disabled:opacity-50"
            disabled={saving || loadingCandidates || loadingOptions || !selectedRecord || !selectedField || !selectedDocument || !outcome}
          >
            {saving ? 'Saving comparison…' : 'Save source comparison'}
          </button>
        </form>
      </CardContent>
    </Card>
  );
}
