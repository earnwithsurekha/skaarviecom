export function getHomepageLayout(sections) {
  const seenProducts = new Set();
  const productSections = [];
  for (const section of sections.filter((item) => item.type === 'products')) {
    const assigned = section.selectionMode === 'assigned';
    const products = assigned
      ? section.products
      : section.products.filter((product) => !seenProducts.has(product.id)).slice(0, 6);
    if (!products.length) continue;
    products.forEach((product) => seenProducts.add(product.id));
    productSections.push({ ...section, products });
  }

  const categorySection = sections.find((section) => section.type === 'category_grid');
  const partners = sections.filter((section) => section.type === 'seller' || section.type === 'reseller');
  const contentSections = [...productSections];
  if (categorySection) contentSections.splice(Math.min(1, contentSections.length), 0, categorySection);
  if (partners.length) contentSections.push({ key: 'partners', type: 'partners', partners });
  contentSections.push(...sections.filter((section) => section.type === 'support'));

  return {
    navigationSection: sections.find((section) => section.type === 'categories'),
    bannerSection: sections.find((section) => section.type === 'banners'),
    contentSections,
  };
}
