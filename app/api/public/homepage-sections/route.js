import { NextResponse } from 'next/server';
import { fetchBackend } from '@/lib/serverBackendUrl';

export async function GET() {
  try {
    const response = await fetchBackend('/api/public/homepage-sections', { cache: 'no-store' });
    return NextResponse.json(await response.json(), { status: response.status });
  } catch (error) {
    console.error('Homepage sections proxy error:', error);
    return NextResponse.json({ status: 'error', message: 'Failed to load homepage sections' }, { status: 500 });
  }
}
