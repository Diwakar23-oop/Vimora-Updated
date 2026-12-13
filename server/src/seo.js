const brand = 'VIMORA';
const schema = 'https://schema.org/';
const productPath = slug => '/products/' + encodeURIComponent(slug);

export const policies = {
  'privacy-policy': ['Privacy Policy', 'Learn how VIMORA handles your account, order, delivery, and contact information.'],
  'returns-refunds': ['Returns & Refunds', 'Find out how to request a VIMORA return and how approved refunds are processed.'],
  'shipping-delivery': ['Shipping & Delivery', 'Find VIMORA shipping, delivery and order-tracking information.'],
  'cancellation-policy': ['Cancellation Policy', 'Find out how to request a VIMORA order cancellation and what happens to your payment.'],
  'exchange-policy': ['Exchange Policy', 'Learn how to request a size exchange or report an incorrect or defective VIMORA item.'],
  'terms-conditions': ['Terms & Conditions', 'Read the VIMORA store terms for products, pricing, payments and orders.'],
  'contact-us': ['Contact Us', 'Contact VIMORA customer support about product sizing, orders, delivery, exchanges or returns.'],
  faqs: ['FAQs', 'Find answers to common questions about VIMORA sizing, payments, order changes and tracking.'],
};

const homeDescription = 'Shop VIMORA activewear for training, recovery and everyday movement. Browse new arrivals and explore the collection.';
const homeImage = 'https://images.unsplash.com/photo-1539109136881-3be0616acf4b?auto=format&fit=crop&w=1200&q=80';
const byScreen = {
  Home: ['Activewear for Training & Everyday Movement', homeDescription],
  'Our Story': ['Our Story', 'Meet VIMORA and learn why we design activewear for training, recovery and everyday movement.'],
  ...Object.fromEntries(Object.values(policies).map(entry => [entry[0], entry])),
};

export const escapeMarkup = value => String(value).replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[character]));
const clean = value => String(value || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const excerpt = (value, fallback, max = 160) => {
  const text = clean(value) || fallback;
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  return (cut.lastIndexOf(' ') > max / 2 ? cut.slice(0, cut.lastIndexOf(' ')) : cut) + '…';
};
const absoluteImage = (value, origin) => {
  if (!value) return undefined;
  try {
    const url = new URL(value, origin);
    if (['https:', 'http:'].includes(url.protocol) && !url.username && !url.password) return url.href;
  } catch { /* Ignore an invalid image URL. */ }
};
const urlFor = (origin, path, params = {}) => {
  const url = new URL(path, origin);
  for (const [key, value] of Object.entries(params)) {
    if (value) url.searchParams.set(key, value);
  }
  return url.href;
};

export function storeSeo(origin, data, props) {
  const { screen } = data;
  let path;
  let params;
  let title;
  let description;
  let image;
  let structured;
  let robots;
  if (screen === 'Shop') {
    const { featuredCollection, category, categoryLabel, subcategory, search, page = 1 } = data;
    const baseTitle = featuredCollection?.title || (categoryLabel ? categoryLabel + ' Activewear' : 'Shop Activewear');
    const listing = subcategory ? excerpt(subcategory, baseTitle, 65) + ' – ' + baseTitle : baseTitle;
    title = listing + (page > 1 ? ' – Page ' + page : '');
    description = excerpt(featuredCollection?.description, 'Browse ' + listing.toLowerCase() + ' from VIMORA. Explore styles, prices and available sizes.');
    path = '/shop';
    params = { collection: featuredCollection?.slug, category: category !== 'ALL' ? category : undefined, subcategory, page: page > 1 ? page : undefined };
    if (search?.trim() || ((page > 1 || subcategory) && props.collection?.products?.length === 0)) robots = 'noindex, follow';
    image = absoluteImage(featuredCollection?.image, origin);
  } else if (screen === 'Product' && data.product) {
    const product = data.product;
    title = excerpt(product.name, 'Activewear', 70);
    description = excerpt(product.description, 'Explore ' + title + ' from VIMORA. View product details, pricing and available sizes.');
    path = productPath(product.slug);
    const images = (product.images || []).map(value => absoluteImage(value, origin)).filter(Boolean);
    image = images[0];
    if (product.price > 0) {
      structured = {
        '@context': schema, '@type': 'Product', name: product.name, description,
        ...(images.length && { image: images }),
        ...(product.sku && { sku: product.sku }),
        brand: { '@type': 'Brand', name: brand },
        ...(props.reviews?.count > 0 && { aggregateRating: { '@type': 'AggregateRating', ratingValue: props.reviews.average, reviewCount: props.reviews.count } }),
        offers: {
          '@type': 'Offer', url: urlFor(origin, path), priceCurrency: 'INR', price: product.price,
          availability: schema + (product.stock > 0 && product.sizes?.length ? 'InStock' : 'OutOfStock'),
        },
      };
    }
  } else if (Object.hasOwn(byScreen, screen)) {
    [title, description] = byScreen[screen];
    path = screen === 'Home' ? '/' : screen === 'Our Story' ? '/our-story' :
      '/policies/' + Object.keys(policies).find(key => policies[key][0] === screen);
    if (screen === 'Home') {
      image = absoluteImage(props.banners?.[0]?.image, origin) || homeImage;
      structured = { '@context': schema, '@type': 'WebSite', name: brand, url: urlFor(origin, '/') };
    }
  } else {
    return { robots: 'noindex, follow' };
  }
  return {
    title: title + ' | ' + brand, description, image,
    canonical: robots ? undefined : urlFor(origin, path, params),
    type: screen === 'Product' ? 'product' : 'website',
    robots, structured,
  };
}

export function seoHead(seo) {
  const meta = (key, property, value) => value ? '<meta inertia="' + key + '" ' + property + ' content="' + escapeMarkup(value) + '">' : '';
  return [
    seo.title && '<title inertia="">' + escapeMarkup(seo.title) + '</title>',
    meta('description', 'name="description"', seo.description),
    meta('robots', 'name="robots"', seo.robots),
    seo.canonical && '<link inertia="canonical" rel="canonical" href="' + escapeMarkup(seo.canonical) + '">',
    meta('og:title', 'property="og:title"', seo.title),
    meta('og:description', 'property="og:description"', seo.description),
    meta('og:type', 'property="og:type"', seo.type),
    meta('og:url', 'property="og:url"', seo.canonical),
    meta('og:site_name', 'property="og:site_name"', seo.title && brand),
    meta('og:image', 'property="og:image"', seo.image),
    meta('twitter:card', 'name="twitter:card"', seo.title && (seo.image ? 'summary_large_image' : 'summary')),
    // JSON-LD is data, but escape '<' so database text cannot close the script tag.
    seo.structured && '<script inertia="structured" type="application/ld+json">' + JSON.stringify(seo.structured).replace(/</g, '\\u003c') + '</script>',
  ].filter(Boolean).join('\n');
}
