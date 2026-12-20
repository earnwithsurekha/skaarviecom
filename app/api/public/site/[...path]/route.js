import { NextResponse } from 'next/server';
import { fetchBackend } from '@/lib/serverBackendUrl';
export async function GET(request, { params }) {
  try {
    const response = await fetchBackend(`/api/public/site/${params.path.map(encodeURIComponent).join('/')}`, { cache: 'no-store' });
    return new NextResponse(await response.arrayBuffer(), { status: response.status, headers: { 'Content-Type': response.headers.get('content-type') || 'application/json' } });
  } catch (error) {
    console.error('[Public site] Service unavailable:', error.name);
    return NextResponse.json({ status: 'error', message: 'Site information is temporarily unavailable.' }, { status: 503 });
  }
}
