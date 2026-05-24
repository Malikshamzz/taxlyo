import { redirect } from 'next/navigation';
import { sanitizeRedirectPath } from '@/lib/env/site-url';

type RedirectPageProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

function getParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function SignInRedirectPage({ searchParams }: RedirectPageProps) {
  const params = await searchParams;
  const query = new URLSearchParams();
  const redirectPath = sanitizeRedirectPath(getParam(params?.redirect), '');
  const error = getParam(params?.error);

  if (redirectPath) query.set('redirect', redirectPath);
  if (error) query.set('error', error);

  redirect(`/auth/login${query.size ? `?${query.toString()}` : ''}`);
}
