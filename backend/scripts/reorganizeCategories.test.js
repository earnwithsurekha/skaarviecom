const { buildPlan, CATEGORY_GROUPS } = require('./reorganizeCategories');

test('preserves existing IDs and slugs while promoting and moving categories', () => {
  const categories = [
    { id: 'fashion', slug: 'fashion', name: 'Fashion', parentId: null, sortOrder: 1 },
    { id: 'mobiles', slug: 'mobiles-tablets', name: 'Mobiles & Tablets', parentId: 'electronics', sortOrder: 1 },
    { id: 'bags', slug: 'bags-luggage', name: 'Bags & Luggage', parentId: 'fashion', sortOrder: 2, isActive: false },
    { id: 'kids', slug: 'kids-clothing', name: "Kids' Clothing", parentId: 'fashion', sortOrder: 3 },
    { id: 'books', slug: 'books', name: 'Books', parentId: null, sortOrder: 4 },
  ];
  const { operations } = buildPlan(categories);
  expect(operations).toContainEqual({ type: 'update', id: 'mobiles', values: { name: 'Mobiles & Tablets', parentId: null, sortOrder: 10 } });
  expect(operations).toContainEqual({ type: 'update', id: 'bags', values: { name: 'Bags & Accessories', parentId: null, sortOrder: 70 } });
  expect(operations).toContainEqual({ type: 'move', id: 'kids', parentSlug: 'kids-toys' });
  expect(operations).toContainEqual({ type: 'update', id: 'books', values: { sortOrder: 110 } });
  expect(operations.find((operation) => operation.slug === 'bags-accessories')).toBeUndefined();
  expect(CATEGORY_GROUPS.every((group) => group.children.length > 0)).toBe(true);
});

test('refuses ambiguous or unrelated existing categories', () => {
  expect(() => buildPlan([
    { id: 'a', slug: 'bags-luggage' },
    { id: 'b', slug: 'bags-accessories' },
  ])).toThrow('Conflicting categories');
  expect(() => buildPlan([
    { id: 'other', slug: 'smartphones', name: 'Smartphones', parentId: 'unrelated' },
  ])).toThrow('already belongs elsewhere');
});
