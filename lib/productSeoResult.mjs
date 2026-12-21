export async function getProductSeoResult(fetchSeo) {
  let response;
  try {
    response = await fetchSeo();
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
    console.error('Product metadata service could not be reached:', error.message);
    return { status: 'unavailable' };
  }

  if (response.status === 404) return { status: 'not_found' };
  if (response.status >= 500 || response.status === 429) {
    console.error('Product metadata service unavailable:', response.status);
    return { status: 'unavailable' };
  }
  if (!response.ok) throw new Error(`Product metadata request failed (${response.status}).`);

  const result = await response.json();
  if (!result.data || typeof result.data !== 'object') throw new Error('Invalid product metadata response.');
  return { status: 'available', data: result.data };
}
