import { NextResponse } from 'next/server';
import { fetchBackend } from '@/lib/serverBackendUrl';
import { getAuthToken } from '@/lib/getAuthToken';

async function proxy(request, { params }) {
  const token = getAuthToken(request);
  if (!token) return NextResponse.json({ status: 'error', message: 'Authentication required' }, { status: 401 });
  try {
    const suffix = params.workspace.map(encodeURIComponent).join('/');
    const response = await fetchBackend(`/api/admin/${suffix}${new URL(request.url).search}`, {
      method: request.method, cache: 'no-store',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      ...(!['GET', 'HEAD'].includes(request.method) && { body: await request.text() }),
    });
    return new NextResponse(await response.arrayBuffer(), { status: response.status, headers: {
      'Content-Type': response.headers.get('content-type') || 'application/json',
      'Cache-Control': 'private, no-store',
      ...(response.headers.has('content-disposition') && { 'Content-Disposition': response.headers.get('content-disposition') }),
    } });
  } catch (error) {
    console.error('Admin workspace proxy failed:', error);
    return NextResponse.json({ status: 'error', message: 'Unable to connect to admin service' }, { status: 503 });
  }
}
export { proxy as GET, proxy as POST, proxy as PUT, proxy as PATCH, proxy as DELETE };
