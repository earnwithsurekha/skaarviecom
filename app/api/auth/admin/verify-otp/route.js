import { NextResponse } from 'next/server';
import { fetchBackend } from '@/lib/serverBackendUrl';
export async function POST(request) {
  try {
    const response = await fetchBackend('/api/auth/admin/verify-otp', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(await request.json()),
    });
    const data = await response.json();
    const result = NextResponse.json(data, { status: response.status });
    if (response.ok && data.data?.token) {
      for (const name of ['token', 'refreshToken']) result.cookies.set(name, data.data[name], {
        httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict',
        path: '/', maxAge: name === 'token' ? 900 : 8 * 60 * 60,
      });
    }
    return result;
  } catch (error) {
    console.error('[Admin MFA proxy] Request failed:', error.name);
    return NextResponse.json({ status: 'error', message: 'Verification service is unavailable.' }, { status: 503 });
  }
}
