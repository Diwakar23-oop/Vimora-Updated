import { db, publicProductWhere } from './db.js';
import { escapeMarkup, policies } from './seo.js';

const pageSize = 10000;
const xml = '<?xml version="1.0" encoding="UTF-8"?>\n';
const namespace = ' xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"';
const fixedPaths = ['/', '/shop', '/our-story', ...Object.keys(policies).map(key => '/policies/' + key)];

export function registerDiscovery(app, origin) {
  const location = path => '<loc>' + escapeMarkup(new URL(path, origin).href) + '</loc>';
  const url = (path, updatedAt) => '<url>' + location(path) +
    (updatedAt ? '<lastmod>' + updatedAt.toISOString() + '</lastmod>' : '') + '</url>';
  const send = (res, body) => res.set('Cache-Control', 'public, max-age=300').type('application/xml').send(xml + body);

  app.get('/robots.txt', (req, res) => {
    res.set('Cache-Control', 'public, max-age=300').type('text/plain')
      .send('User-agent: *\nDisallow: /api/\nSitemap: ' + new URL('/sitemap.xml', origin).href + '\n');
  });

  async function products(page) {
    const rows = await db.product.findMany({
      where: publicProductWhere, orderBy: { id: 'asc' },
      skip: (page - 1) * pageSize, take: pageSize,
      select: { slug: true, updatedAt: true },
    });
    return rows.map(row => url('/products/' + encodeURIComponent(row.slug), row.updatedAt));
  }

  async function storefrontUrls() {
    const [categories, collections] = await Promise.all([
      db.storeCategory.findMany({ where: { active: true, key: { not: 'ALL' } }, select: { key: true }, orderBy: { key: 'asc' } }),
      db.storeCollection.findMany({ where: { active: true }, select: { slug: true }, orderBy: { slug: 'asc' } }),
    ]);
    return [
      ...fixedPaths.map(path => url(path)),
      ...categories.map(category => url('/shop?' + new URLSearchParams({ category: category.key }))),
      ...collections.map(collection => url('/shop?' + new URLSearchParams({ collection: collection.slug }))),
    ];
  }

  const urlset = entries => '<urlset' + namespace + '>\n' + entries.join('\n') + '\n</urlset>';
  app.get('/sitemap.xml', async (req, res) => {
    const count = await db.product.count({ where: publicProductWhere });
    if (count > pageSize) {
      const entries = ['/sitemaps/storefront.xml'];
      for (let page = 1; page <= Math.ceil(count / pageSize); page++) entries.push('/sitemaps/products/' + page + '.xml');
      return send(res, '<sitemapindex' + namespace + '>\n' +
        entries.map(path => '<sitemap>' + location(path) + '</sitemap>').join('\n') + '\n</sitemapindex>');
    }
    const [storePages, productPages] = await Promise.all([storefrontUrls(), products(1)]);
    return send(res, urlset([...storePages, ...productPages]));
  });

  app.get('/sitemaps/storefront.xml', async (req, res) => send(res, urlset(await storefrontUrls())));
  app.get('/sitemaps/products/:page.xml', async (req, res, next) => {
    const page = Number(req.params.page);
    if (!/^\d+$/.test(req.params.page) || !Number.isSafeInteger(page) || page < 1 || page > 10000) return next();
    const entries = await products(page);
    return entries.length ? send(res, urlset(entries)) : next();
  });
}
