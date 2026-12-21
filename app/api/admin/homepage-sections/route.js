import { NextResponse } from 'next/server';
import { fetchBackend } from '@/lib/serverBackendUrl';
import { getAuthToken } from '@/lib/getAuthToken';

async function forward(request, method) {
  const token = getAuthToken(request);
  if (!token) return NextResponse.json({ status: 'error', message: 'Unauthorized' }, { status: 401 });

  try {
    const response = await fetchBackend('/api/admin/homepage-sections', {
      method,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      ...(method === 'PUT' ? { body: JSON.stringify(await request.json()) } : {}),
      cache: 'no-store',
    });
    return NextResponse.json(await response.json(), { status: response.status });
  } catch (error) {
    console.error('Admin homepage sections proxy error:', error);
    return NextResponse.json({ status: 'error', message: 'Failed to access homepage sections' }, { status: 500 });
  }
}

export async function GET(request) {
  return forward(request, 'GET');
}

export async function PUT(request) {
  return forward(request, 'PUT');
}
