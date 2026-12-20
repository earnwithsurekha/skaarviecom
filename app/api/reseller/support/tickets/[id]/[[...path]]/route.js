import { fetchBackend } from '@/lib/serverBackendUrl';
import { getAuthToken } from '@/lib/getAuthToken';

async function proxy(request, { params }) {
  const token = getAuthToken(request);
  if (!token) return Response.json({ status: 'error', message: 'Authentication required' }, { status: 401 });
  const suffix = (params.path || []).join('/');
  if ((request.method === 'GET' && suffix) || (request.method === 'POST' && suffix !== 'reply'))
    return Response.json({ status: 'error', message: 'Ticket endpoint not found' }, { status: 404 });
  try {
    const response = await fetchBackend(`/api/reseller/support/tickets/${encodeURIComponent(params.id)}${suffix ? '/reply' : ''}`, {
      method: request.method, cache: 'no-store',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      ...(request.method === 'POST' && { body: await request.text() }),
    });
    return Response.json(await response.json(), { status: response.status });
  } catch (error) {
    console.error('Reseller support conversation proxy error:', error);
    return Response.json({ status: 'error', message: 'Unable to access support conversation' }, { status: 503 });
  }
}
export { proxy as GET, proxy as POST };
