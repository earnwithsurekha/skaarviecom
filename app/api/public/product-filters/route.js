import { NextResponse } from 'next/server';
import { fetchBackend } from '@/lib/serverBackendUrl';

export async function GET() {
  try {
    const response = await fetchBackend('/api/public/product-filters', { cache: 'no-store' });
    return NextResponse.json(await response.json(), { status: response.status });
  } catch (error) {
    console.error('Product filter options proxy error:', error);
    return NextResponse.json({ status: 'error', message: 'Unable to load filter options' }, { status: 503 });
  }
}
