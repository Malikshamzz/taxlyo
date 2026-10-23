import { NextResponse } from 'next/server';
import { z } from 'zod';
import { withApiSecurity } from '@/lib/api-security';

export const dynamic = 'force-dynamic';

const requestSchema = z.object({ documentId: z.uuid() }).strict();

/** Creates a short-lived private-document URL only after checking row ownership. */
export const POST = withApiSecurity(
  {
    requireAuth: true,
    schema: requestSchema,
    rateLimit: { max: 20, windowMs: 60_000 },
  },
  async (req, { payload, supabase }) => {
    const { data: document, error: documentError } = await supabase
      .from('documents')
      .select('id,file_name,storage_path')
      .eq('id', payload.documentId)
      .eq('user_id', req.user.id)
      .maybeSingle();

    if (documentError) throw documentError;
    if (!document) {
      return NextResponse.json({ error: 'The selected document is unavailable for this account.' }, {
        status: 404,
        headers: { 'Cache-Control': 'private, no-store' },
      });
    }

    const { data: signedDocument, error: signingError } = await supabase.storage
      .from('documents')
      .createSignedUrl(document.storage_path, 300);
    if (signingError || !signedDocument?.signedUrl) {
      return NextResponse.json({ error: 'The private document could not be opened.' }, {
        status: 502,
        headers: { 'Cache-Control': 'private, no-store' },
      });
    }

    return NextResponse.json({
      fileName: document.file_name,
      signedUrl: signedDocument.signedUrl,
      expiresInSeconds: 300,
    }, {
      headers: { 'Cache-Control': 'private, no-store' },
    });
  },
);
