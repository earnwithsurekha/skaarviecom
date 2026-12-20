export function matchesProductSearch(product, query) {
  const term = query.trim().toLocaleLowerCase();
  if (!term) return false;
  return [
    product.name, product.productName, product.sku, product.productSku, product.description,
    product.brandName, product.brand_name, product.manufacturerName,
    product.manufacturer_brand_name, product.manufacturer?.brandName,
    product.manufacturer?.companyName, product.categoryName,
    product.category_name, product.category?.name,
  ].some((field) => typeof field === 'string' && field.toLocaleLowerCase().includes(term));
}

export function getProductSuggestions(products, query) {
  const seen = new Set();
  return products.filter((product) => {
    const name = product.name || product.productName;
    if (typeof name !== 'string' || seen.has(name) || !matchesProductSearch(product, query)) return false;
    seen.add(name);
    return true;
  }).slice(0, 6);
}
