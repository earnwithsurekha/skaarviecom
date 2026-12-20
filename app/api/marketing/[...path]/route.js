import { NextResponse } from 'next/server';
import { fetchBackend } from '@/lib/serverBackendUrl';
async function proxy(request, { params }) {
  try {
    const authorization = request.headers.get('authorization');
    const response = await fetchBackend(`/api/marketing/${params.path.map(encodeURIComponent).join('/')}`, {
      method: request.method, cache: 'no-store', headers: { 'Content-Type': 'application/json', ...(authorization && { Authorization: authorization }) },
      ...(request.method === 'POST' && { body: await request.text() }),
    });
    return NextResponse.json(await response.json(), { status: response.status, headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    console.error('[Marketing proxy] Request failed:', error.name);
    return NextResponse.json({ status: 'error', message: 'Marketing preferences are unavailable.' }, { status: 503 });
  }
}
export { proxy as GET, proxy as POST };
