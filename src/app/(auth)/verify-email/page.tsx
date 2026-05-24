import { redirect } from 'next/navigation';

export default function VerifyEmailRedirectPage() {
  redirect('/auth/verify-email');
}
