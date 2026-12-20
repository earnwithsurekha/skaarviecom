import { NextResponse } from 'next/server';
import { fetchBackend } from '@/lib/serverBackendUrl';
import { getAuthToken } from '@/lib/getAuthToken';

async function forward(request, params, method) {
  const token = method === 'POST' ? getAuthToken(request) : null;
  if (method === 'POST' && !token) return NextResponse.json({ status: 'error', message: 'Please sign in to review this product.' }, { status: 401 });
  try {
    const query = method === 'GET' ? new URL(request.url).search : '';
    const response = await fetchBackend(`/api/public/product-reviews/${encodeURIComponent(params.id)}${query}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      ...(method === 'POST' ? { body: await request.text() } : {}),
      cache: 'no-store',
    });
    return NextResponse.json(await response.json(), { status: response.status, headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('Product reviews proxy error:', error);
    return NextResponse.json({ status: 'error', message: 'Unable to access reviews' }, { status: 503 });
  }
}

export async function GET(request, { params }) { return forward(request, params, 'GET'); }
export async function POST(request, { params }) { return forward(request, params, 'POST'); }
