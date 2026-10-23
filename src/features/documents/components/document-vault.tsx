'use client';

import React, { useTransition, useState } from 'react';
import { Button } from '@/components/ui/button';
import { deleteDocument } from '../server/mutations';
import { FileText, Trash2, Upload, Loader2, FileDown, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import type { Document } from '@/types/database';

interface DocumentVaultProps {
  initialDocuments: Document[];
  uploadsDisabled?: boolean;
}

export function DocumentVault({ initialDocuments, uploadsDisabled = false }: DocumentVaultProps) {
  const [isPending, startTransition] = useTransition();
  const [docs, setDocs] = useState(initialDocuments);
  const [dragActive, setDragActive] = useState(false);

  const formatBytes = (bytes: number, decimals = 2) => {
    if (!+bytes) return '0 Bytes';
    const k = 1024;
    const dm = decimals < 0 ? 0 : decimals;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return `${parseFloat((bytes / Math.pow(k, i)).toFixed(dm))} ${sizes[i]}`;
  };

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);

    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      uploadFile(e.dataTransfer.files[0]);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    e.preventDefault();
    if (e.target.files && e.target.files[0]) {
      uploadFile(e.target.files[0]);
    }
  };

  const uploadFile = (file: File) => {
    if (uploadsDisabled) {
      toast.error('Document uploads are temporarily unavailable.');
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      toast.error('File size exceeds the 10MB limit.');
      return;
    }

    startTransition(async () => {
      try {
        const formData = new FormData();
        formData.append('file', file);

        const response = await fetch('/api/documents/upload', {
          method: 'POST',
          body: formData,
        });
        const payload = (await response.json()) as { document?: Document; error?: string };

        if (!response.ok || !payload.document) {
          throw new Error(payload.error ?? 'Upload failed');
        }

        const newDoc = payload.document;
        setDocs(prev => [newDoc, ...prev]);
        toast.success(`Successfully uploaded ${file.name}`);
      } catch {
        toast.error('Failed to upload document');
      }
    });
  };

  const handleDelete = (id: string, name: string) => {
    startTransition(async () => {
      try {
        await deleteDocument(id);
        setDocs(prev => prev.filter(d => d.id !== id));
        toast.success(`Deleted ${name}`);
      } catch {
        toast.error('Failed to delete document');
      }
    });
  };

  const handleOpen = (id: string, name: string) => {
    const openedWindow = window.open('about:blank', '_blank');
    if (!openedWindow) {
      toast.error('Allow a new tab to open this private document.');
      return;
    }
    openedWindow.opener = null;
    openedWindow.document.title = `Opening ${name}`;
    openedWindow.document.body.textContent = 'Checking document access…';

    startTransition(async () => {
      try {
        const response = await fetch('/api/documents/signed-download', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ documentId: id }),
        });
        const payload = (await response.json()) as { signedUrl?: string; error?: string };
        if (!response.ok || !payload.signedUrl) {
          throw new Error(payload.error ?? 'The private document could not be opened.');
        }
        openedWindow.location.replace(payload.signedUrl);
      } catch (error) {
        openedWindow.close();
        toast.error(error instanceof Error ? error.message : 'The private document could not be opened.');
      }
    });
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_360px] mt-6">
      {/* Document List & Ingestion Area */}
      <div className="space-y-6">
        {/* Dropzone Area */}
        <div
          onDragEnter={handleDrag}
          onDragOver={handleDrag}
          onDragLeave={handleDrag}
          onDrop={handleDrop}
          className={`relative border-2 border-dashed rounded-2xl p-8 text-center transition-all ${
            dragActive
              ? 'border-primary bg-primary/5'
              : 'border-border bg-card hover:border-primary/45 hover:bg-muted/45'
          }`}
        >
          <input
            type="file"
            id="file-upload"
            multiple={false}
            onChange={handleChange}
            className="hidden"
            accept=".pdf,.png,.jpg,.jpeg"
            disabled={uploadsDisabled}
          />
          
          <label
            htmlFor="file-upload"
            className={`flex flex-col items-center gap-3 ${uploadsDisabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}`}
          >
            <div className="p-3 rounded-full bg-primary/10 text-primary">
              {isPending ? (
                <Loader2 className="h-6 w-6 animate-spin" />
              ) : (
                <Upload className="h-6 w-6" />
              )}
            </div>
            <div>
              <span className="font-semibold text-foreground">
                {uploadsDisabled ? 'Uploads unavailable' : 'Click to upload'}
              </span>
              {!uploadsDisabled && ' or drag and drop'}
            </div>
            <div className="text-xs text-muted-foreground">
              PDF, PNG, or JPG up to 10MB (e.g. 1099-NEC, expense invoices)
            </div>
          </label>
        </div>

        {/* List of files */}
        <div className="rounded-xl border bg-card text-card-foreground shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-border bg-muted/45">
            <h3 className="font-semibold">My Tax Documents</h3>
          </div>
          <div className="divide-y divide-border">
            {docs.length === 0 ? (
              <div className="p-12 text-center text-muted-foreground">
                No tax documents uploaded yet. Drop a 1099-NEC or receipt above to scan.
              </div>
            ) : (
              docs.map((doc) => (
                <div key={doc.id} className="p-6 flex items-center justify-between gap-4 hover:bg-muted/35 transition-colors">
                  <div className="flex items-center space-x-4">
                    <div className="p-2 rounded-lg bg-muted text-muted-foreground">
                      <FileText className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="font-semibold text-foreground truncate max-w-xs md:max-w-md">{doc.file_name}</p>
                      <div className="flex items-center space-x-3 mt-1 text-xs text-muted-foreground">
                        <span>{formatBytes(doc.file_size)}</span>
                        <span>|</span>
                        <span className="capitalize">{doc.file_type.split('/')[1] || 'pdf'}</span>
                        <span>|</span>
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-green-50 text-green-700 border border-green-100">
                          {doc.status}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center space-x-2">
                    <Button
                      variant="ghost"
                      size="icon"
                      className="text-muted-foreground hover:text-primary hover:bg-primary/10"
                      aria-label={`Open ${doc.file_name}`}
                      onClick={() => handleOpen(doc.id, doc.file_name)}
                    >
                      <FileDown className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                      disabled={isPending}
                      onClick={() => handleDelete(doc.id, doc.file_name)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Info/Audit Vault Info Panel */}
      <div className="space-y-6">
        <div className="rounded-xl border bg-card p-6 shadow-sm space-y-4">
          <div className="flex items-start space-x-3">
            <ShieldCheck className="h-5 w-5 text-primary shrink-0 mt-0.5" />
            <div>
              <h4 className="font-semibold">Security & OCR Audit</h4>
              <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                All uploads are encrypted with AES-256 at the storage level. Our AI scanning engine parses information for deduction extraction, then discards session temporary files immediately.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
