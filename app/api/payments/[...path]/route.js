import { NextResponse } from 'next/server';
import { fetchBackend } from '@/lib/serverBackendUrl';
import { getAuthToken } from '@/lib/getAuthToken';
export const dynamic = 'force-dynamic';

async function proxy(request, { params }) {
  const webhook = params.path.join('/') === 'cashfree/webhook';
  const token = getAuthToken(request);
  if (!webhook && params.path[0] !== 'config' && !token)
    return NextResponse.json(
      { status: 'error', message: 'Authentication required' },
      { status: 401 },
    );
  try {
    const headers = {
      'Content-Type': request.headers.get('content-type') || 'application/json',
    };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (webhook)
      for (const name of [
        'x-webhook-signature',
        'x-webhook-timestamp',
        'x-webhook-version',
      ]) {
        const value = request.headers.get(name);
        if (value) headers[name] = value;
      }
    const response = await fetchBackend(
      `/api/payments/${params.path.map(encodeURIComponent).join('/')}${new URL(request.url).search}`,
      {
        method: request.method,
        cache: 'no-store',
        headers,
        ...(!['GET', 'HEAD'].includes(request.method) && {
          body: Buffer.from(await request.arrayBuffer()),
        }),
      },
    );
    return new NextResponse(await response.arrayBuffer(), {
      status: response.status,
      headers: {
        'Content-Type':
          response.headers.get('content-type') || 'application/json',
        'Cache-Control': 'private, no-store',
        ...(response.headers.has('content-disposition') && {
          'Content-Disposition': response.headers.get('content-disposition'),
        }),
      },
    });
  } catch (error) {
    console.error('Payment proxy failed:', error.message);
    return NextResponse.json(
      {
        status: 'error',
        message:
          'Unable to reach payment service; check your order before retrying',
      },
      { status: 503 },
    );
  }
}
export { proxy as GET, proxy as POST };
