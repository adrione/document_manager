import { redirect } from 'next/navigation';

export default function RootPage() {
  // Redirect to the app - the AuthGuard will handle redirecting to login if not authenticated
  redirect('/app');
}
