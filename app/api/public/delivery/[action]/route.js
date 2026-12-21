import { NextResponse } from 'next/server';
import { fetchBackend } from '@/lib/serverBackendUrl';

export async function POST(request, { params }) {
  if (params.action !== 'serviceability') {
    return NextResponse.json({ status: 'error', message: 'Not found' }, { status: 404 });
  }
  try {
    const body = await request.text();
    const response = await fetchBackend(`/api/public/delivery/${params.action}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      cache: 'no-store',
    });
    return NextResponse.json(await response.json(), {
      status: response.status,
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    console.error('[Delivery proxy] Backend request failed:', error.message);
    return NextResponse.json({ status: 'error', message: 'Delivery service is unavailable. Please try again.' }, { status: 503 });
  }
}
