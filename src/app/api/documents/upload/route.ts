import { NextResponse } from 'next/server';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { createClient } from '@/services/supabase/server';
import type { Database } from '@/types/database';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024;
const allowedMimeTypes = new Set(['application/pdf', 'image/png', 'image/jpeg']);

const documentMetadataSchema = z.object({
  fileName: z.string().min(1).max(255),
  fileType: z.enum(['application/pdf', 'image/png', 'image/jpeg']),
  fileSize: z.number().int().positive().max(MAX_FILE_SIZE_BYTES),
});

function sanitizeFileName(fileName: string): string {
  return fileName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 180);
}

export async function POST(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const formData = await req.formData();
  const file = formData.get('file');

  if (!(file instanceof File)) {
    return NextResponse.json({ error: 'A document file is required.' }, { status: 400 });
  }

  const parsed = documentMetadataSchema.safeParse({
    fileName: file.name,
    fileType: file.type,
    fileSize: file.size,
  });

  if (!parsed.success || !allowedMimeTypes.has(file.type)) {
    return NextResponse.json(
      { error: 'Upload must be a PDF, PNG, or JPG file up to 10MB.' },
      { status: 400 },
    );
  }

  const checksumSha256 = createHash('sha256')
    .update(Buffer.from(await file.arrayBuffer()))
    .digest('hex');
  const storagePath = `uploads/${user.id}/${crypto.randomUUID()}-${sanitizeFileName(file.name)}`;
  const { error: storageError } = await supabase.storage
    .from('documents')
    .upload(storagePath, file, {
      contentType: file.type,
      upsert: false,
    });

  if (storageError) {
    return NextResponse.json(
      { error: 'Document storage upload failed.' },
      { status: 502 },
    );
  }

  const documentInsert: Database['public']['Tables']['documents']['Insert'] = {
    user_id: user.id,
    file_name: parsed.data.fileName,
    file_type: parsed.data.fileType,
    file_size: parsed.data.fileSize,
    storage_path: storagePath,
    checksum_sha256: checksumSha256,
    status: 'uploaded',
  };

  const { data, error } = await supabase
    .from('documents')
    .insert(documentInsert)
    .select('id,file_name,file_type,file_size,status,created_at,updated_at')
    .single();

  if (error) {
    await supabase.storage.from('documents').remove([storagePath]);

    return NextResponse.json(
      { error: 'Document record could not be created.' },
      { status: 502 },
    );
  }

  return NextResponse.json(
    { document: data },
    { status: 201, headers: { 'Cache-Control': 'private, no-store' } },
  );
}
