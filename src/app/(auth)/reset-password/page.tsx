import { redirect } from 'next/navigation';

type RedirectPageProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

function getParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function ResetPasswordRedirectPage({ searchParams }: RedirectPageProps) {
  const params = await searchParams;
  const error = getParam(params?.error);
  redirect(`/auth/reset-password${error ? `?error=${encodeURIComponent(error)}` : ''}`);
}
