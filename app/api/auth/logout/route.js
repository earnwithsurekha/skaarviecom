import { NextResponse } from 'next/server';
import { fetchBackend } from '@/lib/serverBackendUrl';
import { getAuthToken } from '@/lib/getAuthToken';

export async function POST(request) {
  try {
    const token = getAuthToken(request);
    let status = 200;
    let body = { status: 'success', message: 'Logged out successfully' };
    if (token || request.cookies.get('refreshToken')?.value) {
      const backend = await fetchBackend('/api/auth/logout', { method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
        body: JSON.stringify({ refreshToken: request.cookies.get('refreshToken')?.value }),
      });
      status = backend.status; body = await backend.json();
    }
    const response = NextResponse.json(
      body, { status }
    );

    // Clear authentication cookies
    response.cookies.set('token', '', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 0,
      path: '/',
    });

    response.cookies.set('refreshToken', '', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 0,
      path: '/',
    });

    return response;
  } catch (error) {
    console.error('Logout error:', error);
    return NextResponse.json(
      { status: 'error', message: 'Failed to logout' },
      { status: 500 }
    );
  }
}
