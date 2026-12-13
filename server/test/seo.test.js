import assert from 'node:assert/strict';
import test from 'node:test';
import { seoHead, storeSeo } from '../src/seo.js';

const origin = 'https://vimora.example';

test('shop metadata keeps category, collection and pagination while excluding internal search', () => {
  const data = {
    screen: 'Shop', category: 'RUN & TRAIN', categoryLabel: 'Running', page: 2, sort: 'price-low',
    featuredCollection: { slug: 'training', title: 'Training Essentials' },
  };
  const seo = storeSeo(origin, data, { collection: { products: [{}] } });
  assert.equal(seo.canonical, origin + '/shop?collection=training&category=RUN+%26+TRAIN&page=2');
  assert.match(seo.title, /Training Essentials.*Page 2/);
  assert.equal(storeSeo(origin, { ...data, search: 'shirt' }, {}).robots, 'noindex, follow');
  assert.equal(storeSeo(origin, data, { collection: { products: [] } }).canonical, undefined);
});

test('product SEO uses stored price and stock and safely encodes metadata and JSON-LD', () => {
  const product = {
    slug: 'training-tee', name: 'Training & Recovery Tee </script><script>alert(1)</script>',
    description: 'A <b>training</b> tee.', price: 1250, sizes: ['M'], stock: 0,
    images: ['/media/photo', 'javascript:alert(1)'],
  };
  const seo = storeSeo(origin, { screen: 'Product', product }, {});
  assert.equal(seo.canonical, origin + '/products/training-tee');
  assert.deepEqual(seo.structured.image, [origin + '/media/photo']);
  assert.equal(seo.structured.offers.price, 1250);
  assert.equal(seo.structured.offers.availability, 'https://schema.org/OutOfStock');
  const markup = seoHead(seo);
  assert.match(markup, /Training &amp; Recovery Tee/);
  assert.equal(markup.includes('<script>alert(1)</script>'), false);
  const parsed = JSON.parse(markup.match(/<script[^>]*>(.+)<\/script>/)[1]);
  assert.equal(parsed.name, product.name);
});

test('all private shopping screens are excluded from indexing', () => {
  for (const screen of ['Wishlist', 'Checkout', 'Bag']) {
    assert.deepEqual(storeSeo(origin, { screen }, {}), { robots: 'noindex, follow' });
  }
});
