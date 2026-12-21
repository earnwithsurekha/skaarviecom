'use client';
import { useState } from 'react';
import { useDispatch } from 'react-redux';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import BrandLogo from '@/components/BrandLogo';
import { setCredentials } from '@/store/slices/authSlice';
import { persistor } from '@/store';

export default function AdminSignIn({ role }) {
  const dispatch = useDispatch();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [challenge, setChallenge] = useState('');
  const [otp, setOtp] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event) {
    event.preventDefault(); setBusy(true); setError('');
    try {
      const response = await fetch(challenge ? '/api/auth/admin/verify-otp' : '/api/auth/login/password', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(challenge ? { challengeToken: challenge, otp } : { identifier: email.trim(), password, userType: role }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message || 'Unable to sign in.');
      if (body.data?.mfaRequired) {
        setChallenge(body.data.challengeToken); setPassword(''); return;
      }
      const { user, token, refreshToken } = body.data;
      if (user?.role !== role || !token || !refreshToken) throw new Error('A verified account with the correct role is required.');
      localStorage.setItem('token', token); localStorage.setItem('refreshToken', refreshToken);
      dispatch(setCredentials({ user, token, refreshToken })); await persistor.flush();
      router.replace(role === 'admin' ? '/admin/dashboard' : '/admin/workspace');
    } catch (err) { setError(err.message || 'Unable to sign in.'); }
    finally { setBusy(false); }
  }
  return <main className="flex min-h-screen items-center justify-center bg-primary-900 p-4">
    <form onSubmit={submit} className="w-full max-w-md space-y-5 rounded-2xl bg-white p-6 text-gray-900 shadow-xl">
      <BrandLogo className="h-12 w-12" />
      <h1 className="text-2xl font-bold">{role === 'admin' ? 'Admin Portal' : 'Staff Login'}</h1>
      <p className="text-sm text-gray-600">Password and a one-time code sent to your registered email are required.</p>
      {!challenge ? <>
        <label className="grid gap-1">Email<input type="email" autoComplete="username" required className="rounded border p-3" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label className="grid gap-1">Password<input type="password" autoComplete="current-password" required className="rounded border p-3" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
      </> : <>
        <p role="status">Check your registered email. The code expires in five minutes.</p>
        <label className="grid gap-1">Verification code<input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required className="rounded border p-3" value={otp} onChange={(e) => setOtp(e.target.value)} /></label>
        <button type="button" disabled={busy} onClick={() => { setChallenge(''); setOtp(''); setError(''); }} className="text-sm text-primary-700">Sign in again / request another code</button>
      </>}
      {error && <p role="alert" className="text-red-700">{error}</p>}
      <button disabled={busy} className="w-full rounded-lg bg-primary-600 p-3 text-white">{busy ? 'Please wait...' : challenge ? 'Verify and sign in' : 'Continue securely'}</button>
      <Link href="/" className="block text-sm text-primary-700">Back to home</Link>
    </form>
  </main>;
}
