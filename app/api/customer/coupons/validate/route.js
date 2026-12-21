import { NextResponse } from 'next/server';
import { fetchBackend } from '@/lib/serverBackendUrl';
import { getAuthToken } from '@/lib/getAuthToken';
export async function POST(request) {
  const token = getAuthToken(request);
  if (!token) return NextResponse.json({ status: 'error', message: 'Sign in to apply a coupon' }, { status: 401 });
  try {
    const response = await fetchBackend('/api/customer/coupons/validate', {
      method: 'POST', cache: 'no-store', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: await request.text(),
    });
    return NextResponse.json(await response.json(), { status: response.status, headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    console.error('Coupon proxy failed:', error);
    return NextResponse.json({ status: 'error', message: 'Unable to validate coupon' }, { status: 503 });
  }
}
