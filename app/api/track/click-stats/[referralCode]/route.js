import { fetchBackend } from '@/lib/serverBackendUrl';
import { getAuthToken } from '@/lib/getAuthToken';
export async function GET(request, { params }) {
  const token = getAuthToken(request);
  if (!token) return Response.json({ status: 'error', message: 'Authentication required' }, { status: 401 });
  try {
    const { referralCode } = params;
    const response = await fetchBackend(
      `/api/track/click-stats/${encodeURIComponent(referralCode)}`,
      {
        cache: 'no-store',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      }
    );

    const data = await response.json();
    return Response.json(data, { status: response.status });
  } catch (error) {
    console.error('Click stats API error:', error);
    return Response.json({ error: 'Failed to fetch click statistics' }, { status: 500 });
  }
}
