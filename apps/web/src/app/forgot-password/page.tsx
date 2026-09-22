import Link from 'next/link';

interface Props {
  searchParams: Promise<{ sent?: string }>;
}

export default async function ForgotPasswordPage({ searchParams }: Props) {
  const { sent } = await searchParams;
  return (
    <main className="min-h-screen bg-surface flex items-center justify-center px-4 py-10">
      <section className="w-full max-w-md rounded-xl border border-hub-slate-200 bg-white p-7 shadow-card">
        <h1 className="text-h2 font-bold text-ink">Reset password</h1>
        <p className="mt-1 text-hub-slate-600">Enter your email address. If an account exists, we’ll send a secure reset link.</p>
        {sent ? (
          <p role="status" className="mt-4 rounded-md bg-primary-bg px-3 py-2 text-body text-ink">
            If an account exists for that address, the reset email is on its way.
          </p>
        ) : null}
        <form method="post" action="/api/auth/forgot-password" className="mt-6 space-y-4">
          <label className="block">
            <span className="font-medium text-ink">Email</span>
            <input name="email" type="email" autoComplete="email" required className="mt-1 w-full rounded-md border border-hub-slate-300 px-3 py-2.5" />
          </label>
          <button type="submit" className="w-full rounded-md bg-primary px-4 py-2.5 font-semibold text-white hover:opacity-90">
            Send reset link
          </button>
        </form>
        <Link href="/login" className="mt-5 inline-block text-small text-primary hover:underline">Back to sign in</Link>
      </section>
    </main>
  );
}
