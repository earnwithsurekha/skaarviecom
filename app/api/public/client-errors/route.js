import { NextResponse } from 'next/server';
import { fetchBackend } from '@/lib/serverBackendUrl';
export async function POST(request) {
  try {
    const body = await request.json();
    const response = await fetchBackend('/api/public/client-errors', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: body.code, digest: body.digest }) });
    return NextResponse.json(await response.json(), { status: response.status });
  } catch (error) {
    console.warn('[Error monitoring] Report failed:', error.name);
    return NextResponse.json({ status: 'error', message: 'Error reporting is unavailable.' }, { status: 503 });
  }
}
