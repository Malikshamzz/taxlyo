'use server';

import { createClient } from '@/services/supabase/server';
import { revalidatePath } from 'next/cache';

export async function deleteDocument(id: string) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Unauthorized');

  // Get storage path before deleting record
  const { data: doc } = await supabase
    .from('documents')
    .select('storage_path')
    .eq('id', id)
    .eq('user_id', user.id)
    .single();

  if (doc) {
    const storagePath = (doc as Record<string, string>).storage_path;
    if (storagePath) {
      await supabase.storage.from('documents').remove([storagePath]);
    }
  }

  const { error } = await supabase
    .from('documents')
    .delete()
    .eq('id', id)
    .eq('user_id', user.id);

  if (error) throw error;
  revalidatePath('/dashboard/documents');
}

export async function uploadDocumentAction(fileName: string, fileType: string, fileSize: number) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Unauthorized');

  const storagePath = `uploads/${user.id}/${Date.now()}-${fileName}`;

  // Insert document entry
  const { data, error } = await supabase
    .from('documents')
    .insert({
      user_id: user.id,
      file_name: fileName,
      file_type: fileType,
      file_size: fileSize,
      storage_path: storagePath,
      status: 'processed'
    } as any)
    .select()
    .single();

  if (error) throw error;
  revalidatePath('/dashboard/documents');
  return data;
}
