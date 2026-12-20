import { NextResponse } from 'next/server';
import { fetchBackend } from '@/lib/serverBackendUrl';
import { getAuthToken } from '@/lib/getAuthToken';

export async function GET(request) {
  const token = getAuthToken(request);
  if (!token) return NextResponse.json({ status: 'error', message: 'Unauthorized' }, { status: 401 });
  try {
    const response = await fetchBackend(`/api/admin/product-reviews${new URL(request.url).search}`, {
      headers: { Authorization: `Bearer ${token}` }, cache: 'no-store',
    });
    return NextResponse.json(await response.json(), { status: response.status });
  } catch (error) {
    console.error('Review moderation proxy error:', error);
    return NextResponse.json({ status: 'error', message: 'Unable to load reviews' }, { status: 503 });
  }
}
