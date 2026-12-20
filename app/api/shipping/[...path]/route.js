import { NextResponse } from 'next/server';
import { fetchBackend } from '@/lib/serverBackendUrl';
import { getAuthToken } from '@/lib/getAuthToken';
export async function GET(request, { params }) {
  const token = getAuthToken(request);
  if (!token) return NextResponse.json({ status: 'error', message: 'Sign in to view tracking.' }, { status: 401 });
  try {
    const response = await fetchBackend(`/api/shipping/${params.path.map(encodeURIComponent).join('/')}`, { cache: 'no-store', headers: { Authorization: `Bearer ${token}` } });
    return NextResponse.json(await response.json(), { status: response.status, headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    console.error('[Tracking] Service unavailable:', error.name);
    return NextResponse.json({ status: 'error', message: 'Tracking is temporarily unavailable.' }, { status: 503 });
  }
}
