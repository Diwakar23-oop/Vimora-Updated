import { Router } from 'express';
import { z } from 'zod';
import { flash } from './auth.js';
import { catalogue, findPublicProduct } from './catalogue.js';
import { deferred } from './inertia.js';
import { db, publicProductWhere } from './db.js';

import { policies } from './seo.js';

export const storefront = Router();

export async function publicPreferences() {
  const [config, categories] = await Promise.all([
    db.settings.findUnique({ where: { id: 1 }, select: { announcement: true, supportEmail: true } }),
    db.storeCategory.findMany({ where: { active: true }, select: { key: true, label: true }, orderBy: [{ position: 'asc' }, { key: 'asc' }], take: 25 }),
  ]);
  return { ...config, categories };
}

storefront.use((req, res, next) => {
  const render = req.inertia;
  req.inertia = (component, props, status) => render(component,
    component === 'Store' ? { ...props, storefrontPreferences: publicPreferences } : props, status);
  next();
});
const simple = {
  '/bag': 'Bag', '/checkout': 'Checkout', '/wishlist': 'Wishlist', '/our-story': 'Our Story',
};
for (const [path, screen] of Object.entries(simple)) {
  storefront.get(path, (req) => req.inertia('Store', { screen }));
}

storefront.get('/', (req) => req.inertia('Store', {
  screen: 'Home',
  banners: () => db.heroBanner.findMany({ where: { active: true }, orderBy: [{ position: 'asc' }, { id: 'asc' }], take: 8 }),
  collectionFeatures: () => db.storeCollection.findMany({ where: { active: true }, select: { slug: true, title: true, description: true, image: true }, orderBy: [{ position: 'asc' }, { id: 'asc' }], take: 8 }),
  newest: async () => (await catalogue({ sort: 'newest', limit: 4 })).products,
  bestsellers: deferred(async () => (await catalogue({ sort: 'bestsellers', sold: true, limit: 4 })).products),
  trending: deferred(async () => (await catalogue({ sort: 'trending', sold: true, limit: 4 })).products),
}));

storefront.get('/shop', async req => {
  const categoryKey = typeof req.query.category === 'string' ? req.query.category.slice(0, 64).toUpperCase() : 'ALL';
  const collectionSlug = typeof req.query.collection === 'string' ? req.query.collection.slice(0, 80) : null;
  const [categoryRecord, featuredCollection] = await Promise.all([
    categoryKey !== 'ALL' ? db.storeCategory.findFirst({ where: { key: categoryKey, active: true }, select: { key: true, label: true } }) : null,
    collectionSlug ? db.storeCollection.findFirst({ where: { slug: collectionSlug, active: true }, select: { slug: true, title: true, description: true, image: true } }) : null,
  ]);
  if (collectionSlug && !featuredCollection) return req.inertia('Error', { status: 404 }, 404);
  const category = categoryRecord?.key || 'ALL';
  const search = typeof req.query.q === 'string' ? req.query.q.slice(0, 100) : '';
  const subcategory = typeof req.query.subcategory === 'string' ? req.query.subcategory.trim().slice(0, 80) : '';
  const sort = typeof req.query.sort === 'string' ? req.query.sort.slice(0, 25) : 'featured';
  const page = Math.max(1, Math.min(10000, parseInt(req.query.page, 10) || 1));
  return req.inertia('Store', {
    screen: 'Shop', category, categoryLabel: categoryRecord?.label, search, subcategory, sort, page, featuredCollection,
    subcategories: () => db.product.findMany({
      where: { ...publicProductWhere, subcategory: { not: null }, ...(category !== 'ALL' && { category: { equals: category, mode: 'insensitive' } }),
        ...(featuredCollection && { collectionEntries: { some: { collection: { slug: featuredCollection.slug } } } }) },
      select: { subcategory: true }, distinct: ['subcategory'], orderBy: { subcategory: 'asc' }, take: 50,
    }).then(rows => rows.map(row => row.subcategory).filter(Boolean)),
    collection: () => catalogue({ sort, category, subcategory, collectionSlug: featuredCollection?.slug, search: search.trim(), page }),
  });
});

storefront.get('/products/:slug', async (req) => {
  const product = await findPublicProduct(req.params.slug);
  if (!product) return req.inertia('Error', { status: 404 }, 404);
  return req.inertia('Store', {
    screen: 'Product', product,
    reviews: () => productReviews(product.id, req.user?.id),
    related: async () => (await catalogue({ category: product.category, limit: 5 })).products.filter(row => row.id !== product.id).slice(0, 4),
  });
});

async function reviewEligibility(productId, userId) {
  if (!userId) return { eligible: false, submitted: null };
  const [purchase, review] = await Promise.all([
    db.orderItem.findFirst({ where: { productId, order: { customerId: userId, paymentStatus: 'paid', fulfilmentStatus: 'delivered' } }, select: { id: true } }),
    db.productReview.findUnique({ where: { productId_userId: { productId, userId } }, select: { state: true } }),
  ]);
  return { eligible: Boolean(purchase) && !review, submitted: review?.state || null };
}

async function productReviews(productId, userId) {
  const where = { productId, state: 'published' };
  const [rows, summary, eligibility] = await Promise.all([
    db.productReview.findMany({
      where, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], take: 20,
      select: { id: true, rating: true, body: true, createdAt: true },
    }),
    db.productReview.aggregate({ where, _avg: { rating: true }, _count: { _all: true } }),
    reviewEligibility(productId, userId),
  ]);
  return { rows, average: summary._avg.rating, count: summary._count._all, ...eligibility };
}

const reviewInput = z.object({ rating: z.coerce.number().int().min(1).max(5), body: z.string().trim().min(10).max(1500) });
storefront.post('/products/:slug/reviews', async (req, res) => {
  if (!req.user) return res.redirect(303, '/account');
  const product = await db.product.findFirst({ where: { ...publicProductWhere, slug: req.params.slug }, select: { id: true, slug: true } });
  if (!product) return req.inertia('Error', { status: 404 }, 404);
  const path = '/products/' + encodeURIComponent(product.slug);
  const input = reviewInput.safeParse(req.body);
  if (!input.success) return flash(req, path, null, { review: 'Choose a rating and enter a review of 10 to 1,500 characters.' });
  const { eligible } = await reviewEligibility(product.id, req.user.id);
  if (!eligible) return flash(req, path, null, { review: 'Reviews require a delivered purchase and are limited to one per product.' });
  const created = await db.productReview.createMany({ data: { ...input.data, productId: product.id, userId: req.user.id }, skipDuplicates: true });
  return created.count ? flash(req, path, 'Review submitted for moderation.') : flash(req, path, null, { review: 'You already reviewed this product.' });
});

storefront.get('/policies/:policy', (req, res, next) => {
  if (!Object.hasOwn(policies, req.params.policy)) return next();
  return req.inertia('Store', { screen: policies[req.params.policy][0] });
});
