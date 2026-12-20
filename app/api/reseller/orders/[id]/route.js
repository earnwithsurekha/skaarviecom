import { fetchBackend } from '@/lib/serverBackendUrl';
import { getAuthToken } from '@/lib/getAuthToken';

export async function GET(request, { params }) {
  const token = getAuthToken(request);
  if (!token) return Response.json({ status: 'error', message: 'Authentication required' }, { status: 401 });
  try {
    const response = await fetchBackend(`/api/reseller/orders/${encodeURIComponent(params.id)}`, {
      cache: 'no-store', headers: { Authorization: `Bearer ${token}` },
    });
    return Response.json(await response.json(), { status: response.status });
  } catch (error) {
    console.error('Reseller order detail proxy error:', error);
    return Response.json({ status: 'error', message: 'Unable to load order details' }, { status: 503 });
  }
}
