/**
 * Caregiver account deletion. Public, so it also works as the web link the
 * Play Store asks for, without installing the app.
 */
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';

async function send(method: string, url: string, body: unknown, token?: string) {
  const res = await fetch(url, {
    method,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  if (res.ok) return res;
  const data = await res.json().catch(() => null);
  throw new Error(data?.error?.message ?? 'Something went wrong. Please try again.');
}

export default function DeleteAccount() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const login = await send('POST', '/api/auth/login', { email, password });
      const { accessToken } = (await login.json()) as { accessToken: string };
      await send('DELETE', '/api/auth/account', { password }, accessToken);
      setDone(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto flex max-w-lg flex-col gap-5 p-5">
      <h1 className="text-3xl">Delete your Dementia Memory Assistant account</h1>
      {done ? (
        <p className="card" role="status">
          Your account and its data have been deleted.
        </p>
      ) : (
        <form onSubmit={submit} className="card flex flex-col gap-4">
          <p>
            This permanently deletes your caregiver account. For each patient that only you look after, it
            also deletes their profile, familiar people, photos, face data, visits, notes and memories. It
            cannot be undone.
          </p>
          <label className="flex flex-col gap-1">
            Email
            <input
              className="input"
              type="email"
              required
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1">
            Password
            <input
              className="input"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          <label className="flex min-h-[44px] items-center gap-3">
            <input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} />I want to
            delete my account and this data
          </label>
          {error && (
            <p role="alert" className="rounded-xl bg-bad-bg p-3 text-bad-ink">
              {error}
            </p>
          )}
          <button className="btn-primary" disabled={!sure || busy}>
            {busy ? 'Deleting…' : 'Delete my account'}
          </button>
        </form>
      )}
      <Link to="/" className="link-btn self-start">
        Back to home
      </Link>
    </main>
  );
}
