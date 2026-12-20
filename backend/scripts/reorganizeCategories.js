const CATEGORY_GROUPS = [
  { slug: 'mobiles-tablets', name: 'Mobiles & Tablets', children: [
    ['smartphones', 'Smartphones'], ['tablets', 'Tablets'], ['mobile-accessories', 'Mobile Accessories'],
  ] },
  { slug: 'fashion', name: 'Fashion', children: [
    ['mens-clothing', "Men's Clothing"], ['womens-clothing', "Women's Clothing"], ['fashion-accessories', 'Fashion Accessories'],
  ] },
  { slug: 'electronics', name: 'Electronics', children: [
    ['laptops-computers', 'Laptops & Computers'], ['audio-headphones', 'Audio & Headphones'], ['cameras-photography', 'Cameras & Photography'],
  ] },
  { slug: 'home-kitchen', name: 'Home & Kitchen', children: [
    ['kitchen-appliances', 'Kitchen Appliances'], ['cookware', 'Cookware'], ['home-decor', 'Home Decor'],
  ] },
  { slug: 'beauty-personal-care', name: 'Beauty & Personal Care', children: [
    ['skin-care', 'Skin Care'], ['hair-care', 'Hair Care'], ['makeup', 'Makeup'], ['personal-hygiene', 'Personal Hygiene'],
  ] },
  { slug: 'footwear', name: 'Footwear', children: [
    ['mens-footwear', "Men's Footwear"], ['womens-footwear', "Women's Footwear"], ['kids-footwear', "Kids' Footwear"],
  ] },
  { slug: 'bags-accessories', aliases: ['bags-luggage'], name: 'Bags & Accessories', children: [
    ['backpacks', 'Backpacks'], ['handbags', 'Handbags'], ['travel-luggage', 'Travel Luggage'],
  ] },
  { slug: 'kids-toys', name: 'Kids & Toys', children: [
    ['kids-clothing', "Kids' Clothing", true], ['educational-toys', 'Educational Toys'], ['baby-toys', 'Baby Toys'], ['games-puzzles', 'Games & Puzzles'],
  ] },
  { slug: 'sports-fitness', name: 'Sports & Fitness', children: [
    ['sports-equipment', 'Sports Equipment'], ['fitness-equipment', 'Fitness Equipment'], ['outdoor-sports', 'Outdoor Sports'],
  ] },
  { slug: 'daily-essentials', name: 'Daily Essentials', children: [
    ['groceries', 'Groceries'], ['household-cleaning', 'Household Cleaning'], ['daily-personal-care', 'Daily Personal Care'],
  ] },
];

function buildPlan(categories) {
  const bySlug = new Map(categories.map((category) => [category.slug, category]));
  const operations = [];
  const roots = new Map();
  const rootIds = new Set();

  CATEGORY_GROUPS.forEach((group, index) => {
    const matches = [group.slug, ...(group.aliases || [])].map((slug) => bySlug.get(slug)).filter(Boolean);
    if (matches.length > 1) throw new Error(`Conflicting categories for ${group.name}; resolve them before proceeding.`);
    const existing = matches[0];
    roots.set(group.slug, existing);
    if (existing) {
      rootIds.add(existing.id);
      operations.push({ type: 'update', id: existing.id, values: { name: group.name, parentId: null, sortOrder: (index + 1) * 10 } });
    } else {
      operations.push({ type: 'create', slug: group.slug, name: group.name, parentSlug: null, sortOrder: (index + 1) * 10 });
    }
  });

  const otherRoots = categories.filter((category) => !category.parentId && !rootIds.has(category.id))
    .sort((a, b) => (a.sortOrder - b.sortOrder) || a.name.localeCompare(b.name));
  otherRoots.forEach((category, index) => {
    operations.push({ type: 'update', id: category.id, values: { sortOrder: 110 + index * 10 } });
  });

  for (const group of CATEGORY_GROUPS) {
    const root = roots.get(group.slug);
    group.children.forEach(([slug, name, allowMove], index) => {
      const existing = bySlug.get(slug);
      if (!existing) {
        operations.push({ type: 'create', slug, name, parentSlug: group.slug, sortOrder: (index + 1) * 10 });
      } else if (!root || existing.parentId !== root.id) {
        if (!allowMove) throw new Error(`Category "${name}" already belongs elsewhere; resolve it before proceeding.`);
        operations.push({ type: 'move', id: existing.id, parentSlug: group.slug });
      }
    });
  }
  return { roots, operations };
}

async function run() {
  const { Category, sequelize } = require('../models');
  const apply = process.argv.includes('--apply');
  const transaction = await sequelize.transaction();
  try {
    const categories = (await Category.findAll({ transaction, lock: transaction.LOCK.UPDATE }))
      .map((category) => category.get({ plain: true }));
    const { roots, operations } = buildPlan(categories);
    const rootIds = new Map([...roots].filter(([, category]) => category).map(([slug, category]) => [slug, category.id]));
    if (apply) {
      for (const operation of operations) {
        if (operation.type === 'update') {
          await Category.update(operation.values, { where: { id: operation.id }, transaction });
        } else if (operation.type === 'move') {
          await Category.update({ parentId: rootIds.get(operation.parentSlug) }, { where: { id: operation.id }, transaction });
        } else {
          const category = await Category.create({
            name: operation.name, slug: operation.slug,
            parentId: operation.parentSlug ? rootIds.get(operation.parentSlug) : null,
            sortOrder: operation.sortOrder, isActive: true,
          }, { transaction });
          if (!operation.parentSlug) rootIds.set(operation.slug, category.id);
        }
      }
      await transaction.commit();
    } else {
      await transaction.rollback();
    }
    const count = (type) => operations.filter((operation) => operation.type === type).length;
    console.log(`${apply ? 'Applied' : 'Preview'}: ${count('create')} categories to create, ${count('update')} to update, ${count('move')} to move.`);
    if (!apply) console.log('Run with --apply to make these changes. Product category assignments are not modified.');
  } catch (error) {
    if (!transaction.finished) await transaction.rollback();
    throw error;
  } finally {
    await sequelize.close();
  }
}

if (require.main === module) {
  run().catch((error) => { console.error('Category update failed:', error.message); process.exitCode = 1; });
}

module.exports = { buildPlan, CATEGORY_GROUPS };
