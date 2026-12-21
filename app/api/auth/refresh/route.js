import { fetchBackend } from '@/lib/serverBackendUrl';
import { NextResponse } from 'next/server';
import jwt from 'jsonwebtoken';

// @route   POST /api/auth/refresh
// @desc    Proxy to backend refresh endpoint
// @access  Public
export async function POST(request) {
  try {
    const body = await request.json();
    
    // Forward request to backend
    const response = await fetchBackend(`/api/auth/refresh`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });

    const data = await response.json();
    
    const result = NextResponse.json(data, { status: response.status });
    if (response.ok && data.data?.token) {
      const claims = jwt.decode(data.data.token);
      if (!claims || typeof claims !== 'object') throw new Error('Backend returned an invalid token.');
      const privileged = ['admin', 'staff'].includes(claims.role);
      for (const name of ['token', 'refreshToken']) {
        if (typeof data.data[name] !== 'string') throw new Error('Backend returned incomplete credentials.');
        result.cookies.set(name, data.data[name], {
        httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: privileged ? 'strict' : 'lax',
        path: '/', maxAge: privileged ? name === 'token' ? 900 : 8 * 60 * 60 : name === 'token' ? 7 * 86400 : 30 * 86400,
      });
      }
    }
    return result;
  } catch (error) {
    console.error('Refresh proxy error:', error);
    return NextResponse.json(
      { status: 'error', message: 'Failed to refresh token' },
      { status: 500 }
    );
  }
}
