import React, { useEffect, useRef, useState } from 'react';
import { Link, router, useForm, usePage } from '@inertiajs/react';
import {
  ArrowLeft, ArrowRight, ArrowUpRight, Check, ChevronDown,
  Heart, Menu, MessageSquare, Minus, Package as PackageIcon, Plus, Search, ShieldCheck, ShoppingBag, Truck, UserRound, X
} from 'lucide-react';
import type { SavedAddress } from './CustomerPages';
import type { Shared, Product, CartItem } from './types';
import { storefrontName } from './storefront-brand';
import './customer.css';

const paths: Record<string, string> = {
  Home: '/', Shop: '/shop', Bag: '/bag', Wishlist: '/wishlist', Checkout: '/checkout',
  Account: '/account', Admin: '/admin', 'Our Story': '/our-story',
  'Privacy Policy': '/policies/privacy-policy', 'Returns & Refunds': '/policies/returns-refunds',
  'Shipping & Delivery': '/policies/shipping-delivery', 'Cancellation Policy': '/policies/cancellation-policy',
  'Exchange Policy': '/policies/exchange-policy', 'Terms & Conditions': '/policies/terms-conditions',
  'Contact Us': '/policies/contact-us', FAQs: '/policies/faqs',
};

const money = amount => `₹${Number(amount || 0).toLocaleString('en-IN')}`;
const fallbackCategories = [
  { key: 'MEN', label: 'Men' }, { key: 'WOMEN', label: 'Women' }, { key: 'UNISEX', label: 'Unisex' },
];
interface Banner {
  id: string; title: string; subtitle?: string; image: string; mobileImage?: string; actionLabel: string; actionPath: string;
}
interface FeaturedCollection {
  slug: string; title: string; description?: string; image?: string;
}
const policyPages = {
  'Privacy Policy': [
    ['Information we collect', 'We may collect the contact, delivery, order and device information needed to operate the store and support your purchase. Payment credentials are handled by the payment provider; we do not store full card or UPI credentials.'],
    ['How information is used', 'Information is used to process and deliver orders, provide support, prevent fraud, improve the store and meet legal obligations. Newsletter emails are used only when you choose to subscribe.'],
    ['Sharing and security', 'We share only information necessary with payment, delivery and technology providers or where legally required. We use reasonable safeguards, but no online system is completely secure.'],
    ['Your choices', 'You may request access, correction or deletion of personal information, or withdraw marketing consent, by contacting the business using its published support details.']
  ],
  'Returns & Refunds': [
    ['Return eligibility', 'Contact customer support to check whether your item is eligible for a return. Keep the original tags and packaging until your request is reviewed.'],
    ['How to request', 'Contact customer support with your order number and reason before sending an item back. Wait for return instructions. Defective or incorrectly supplied items should be reported with relevant photographs.'],
    ['Refunds', 'Approved refunds are sent to the original payment method where supported. Processing time depends on the bank or payment provider.']
  ],
  'Shipping & Delivery': [
    ['Processing and delivery', 'Delivery estimates depend on your location and order. Contact customer support if you need help confirming delivery to your address.'],
    ['Shipping charges', 'Any shipping charges and free-shipping thresholds should be shown before an order is placed. Tracking details are shared after dispatch where available.'],
    ['Delivery issues', 'Contact customer support promptly if tracking shows a delivery issue or your parcel has not arrived.']
  ],
  'Cancellation Policy': [
    ['Requesting a cancellation', 'Contact customer support with your order number as soon as possible. Changes or cancellations may only be possible before an order is packed or dispatched.'],
    ['Refunds', 'If an order is cancelled after payment, any refund is initiated to the original payment method. Processing times depend on the payment provider.']
  ],
  'Exchange Policy': [
    ['Exchange request window', 'Request an exchange within 7 days of delivery. The item must be unused, unwashed, unworn and returned with original tags, packaging and invoice.'],
    ['Eligible items', 'Size exchanges are subject to available stock. Discounted, innerwear, personalised and final-sale items may not be eligible unless defective or incorrectly supplied.'],
    ['How to request', 'Open My Account, select Orders, choose the delivered order and submit an exchange or return request with a reason. Keep the product ready until reviewed.'],
    ['Collection and dispatch', 'Approved exchanges are collected or returned to the address provided by customer support. A replacement is dispatched after quality check.'],
    ['Incorrect or defective items', 'Contact customer support within 48 hours of delivery with the order number and photographs. Approved replacements or refunds are prioritised.']
  ],
  'Terms & Conditions': [
    ['Products and pricing', 'Product images and colours may vary slightly by screen. Prices and availability are displayed on the product listing and confirmed before payment.'],
    ['Orders and payment', 'Payments are processed by the selected payment provider. An order is confirmed only after the payment and order have been successfully verified.'],
    ['Customer responsibilities', 'Please provide accurate delivery and contact details and use the website lawfully. Nothing in these terms limits rights that cannot be excluded under applicable law.']
  ],
  'Contact Us': [
    ['We are here to help', 'For product, sizing, order, delivery or return questions, contact customer support using the email or phone details published by the store operator. Include your order number for order-related requests.']
  ],
  FAQs: [
    ['How do I choose my size?', 'Choose from the sizes listed on the product page. If you need fit guidance, contact customer support.'],
    ['Can I change my order?', 'Contact support promptly. Changes may only be possible before packing or dispatch.'],
    ['How can I track my order?', 'Tracking details are shared after dispatch where available.'],
    ['Which payments are accepted?', 'Available payment methods are shown in the secure Razorpay checkout.']
  ]
};

function readSavedCart(): CartItem[] {
  try {
    const saved = JSON.parse(localStorage.getItem('Vimora-cart') || '[]');
    return Array.isArray(saved) ? saved.filter(item => item && typeof item.id === 'string' && typeof item.size === 'string' && Number.isSafeInteger(item.qty) && item.qty > 0) : [];
  } catch (error) {
    console.warn('Could not restore the saved shopping bag.', error);
    return [];
  }
}

function readSavedWishlist(): string[] {
  try {
    const saved = JSON.parse(localStorage.getItem('Vimora-wishlist') || '[]');
    return Array.isArray(saved) ? saved.filter(id => typeof id === 'string') : [];
  } catch (error) {
    console.warn('Could not restore the saved wishlist.', error);
    return [];
  }
}

function StoreImage({ src, fallback, ...props }: React.ComponentPropsWithoutRef<'img'> & { fallback?: React.ReactNode }) {
  const [failedSource, setFailedSource] = useState<string>();
  if (!src || failedSource === src) return fallback ?? null;
  return <img {...props} src={src} onError={() => setFailedSource(src)} />;
}

function normalizeProduct(product: Product) {
  const brandedImages = [
    '/images/vimora-tshirt-front.svg',
    '/images/vimora-tshirt-back.svg',
    '/images/vimora-tshirt-detail.svg',
  ];
  const sourceImages = Array.isArray(product.images) ? product.images.filter(Boolean) : [];
  const hasUnsplash = sourceImages.some(src => typeof src === 'string' && src.includes('images.unsplash.com'));
  const images = sourceImages.length && !hasUnsplash ? sourceImages : brandedImages;
  return {
    ...product,
    id: String(product._id || product.id || product.slug),
    name: product.name || 'Activewear',
    category: String(product.category || 'UNISEX').toUpperCase(),
    price: Number(product.price || 0),
    originalPrice: Number(product.originalPrice || product.price || 0),
    discountPercentage: product.originalPrice > product.price ? Math.round((1 - product.price / product.originalPrice) * 100) : 0,
    images,
    image: images[0] || '',
    sizes: Array.isArray(product.sizes) ? product.sizes : [],
    soldCount: Number(product.soldCount || 0),
    recentSoldCount: Number(product.recentSoldCount || 0)
  };
}

type Reviews = {
  average: number | null; count: number; eligible: boolean; submitted: string | null;
  rows: { id: string; rating: number; body: string; createdAt: string }[];
};

type StoreProps = Shared & {
  reviews?: Reviews;
  screen?: string; newest?: Product[]; bestsellers?: Product[]; trending?: Product[];
  collection?: { products: Product[]; hasMore: boolean }; related?: Product[]; product?: Product;
  category?: string; subcategory?: string; subcategories?: string[]; search?: string; sort?: string; page?: number;
  storefrontPreferences?: { announcement?: string; supportEmail?: string; categories: typeof fallbackCategories };
  banners?: Banner[];
  addresses?: SavedAddress[];
  collectionFeatures?: FeaturedCollection[];
  featuredCollection?: Pick<FeaturedCollection, 'slug' | 'title'>;
};

export default function StoreLayout({ children }: { children: React.ReactNode }) {
  const { props, component } = usePage<StoreProps>();
  const page = props.screen || '';
  const filter = props.category || 'ALL';
  const subcategory = props.subcategory || '';
  const collectionSlug = props.featuredCollection?.slug;
  const categories = props.storefrontPreferences?.categories ?? fallbackCategories;
  const sort = props.sort || 'featured';
  const pageNumber = props.page || 1;
  const [cart, setCart] = useState(readSavedCart);
  const [wishlist, setWishlist] = useState(readSavedWishlist);
  const [savedProducts, setSavedProducts] = useState<Product[]>([]);
  const [wishlistError, setWishlistError] = useState('');
  const [search, setSearch] = useState(props.search || '');
  const [menuQuery, setMenuQuery] = useState('');
  const [loadedWishlist, setLoadedWishlist] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [newsletterMessage, setNewsletterMessage] = useState('');
  const menu = useRef<HTMLDialogElement>(null);
  const selectedProduct = props.product ? normalizeProduct(props.product) : null;
  const pageUrl = usePage().url;
  const accountScreen = Boolean(props.auth) && /^\/account(?:\/|\?|$)/.test(pageUrl);
  useEffect(() => { setMenuOpen(false); setSearchOpen(false); }, [pageUrl]);
  useEffect(() => {
    const dialog = menu.current;
    if (!dialog) return;
    if (menuOpen || searchOpen) {
      if (!dialog.open) dialog.showModal();
      if (searchOpen) dialog.querySelector('input')?.focus();
    }
    else if (dialog.open) dialog.close();
  }, [menuOpen, searchOpen]);

  useEffect(() => {
    const screen = ({ Home: 'home', Shop: 'catalogue', Product: 'product' } as const)[page];
    if (!screen || !window.crypto?.randomUUID) return;
    let visitor: string;
    try {
      visitor = sessionStorage.getItem('vimora.store-visit') || crypto.randomUUID();
      sessionStorage.setItem('vimora.store-visit', visitor);
    } catch { return; }
    void fetch('/api/store/view', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify({ id: crypto.randomUUID(), visitor, screen, productId: screen === 'product' ? selectedProduct?.id : undefined }),
    }).catch(() => {});
  }, [page, selectedProduct?.id]);

  useEffect(() => {
    if (page !== 'Wishlist') return;
    if (!wishlist.length) {
      setSavedProducts([]);
      setLoadedWishlist('');
      return;
    }
    const controller = new AbortController();
    setWishlistError('');
    const ids = wishlist.slice(0, 100).join(',');
    fetch('/api/products?ids=' + encodeURIComponent(ids), { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error('Could not load saved products.');
        return response.json();
      })
      .then(items => setSavedProducts(items))
      .catch(error => { if (error.name !== 'AbortError') setWishlistError(error.message); })
      .finally(() => { if (!controller.signal.aborted) setLoadedWishlist(ids); });
    return () => controller.abort();
  }, [page, wishlist]);

  useEffect(() => {
    if (page === 'Shop') setSearch(props.search || '');
  }, [page, props.search]);

  useEffect(() => {
    if (page !== 'Shop' || search === (props.search || '')) return;
    const timer = window.setTimeout(() => {
      router.get('/shop', { category: filter, sort, q: search, subcategory, ...(collectionSlug ? { collection: collectionSlug } : {}) }, {
        preserveState: true, preserveScroll: true, replace: true, only: ['search', 'page', 'collection'],
      });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [page, search, props.search, filter, sort, subcategory, collectionSlug]);

  useEffect(() => {
    try { localStorage.setItem('Vimora-cart', JSON.stringify(cart)); } catch {}
  }, [cart]);

  useEffect(() => {
    try { localStorage.setItem('Vimora-wishlist', JSON.stringify(wishlist)); } catch {}
  }, [wishlist]);

  useEffect(() => {
    if (!notice) return undefined;
    const timer = window.setTimeout(() => setNotice(''), 2400);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const cartCount = cart.reduce((total, item) => total + item.qty, 0);
  const subtotal = cart.reduce((total, item) => total + item.price * item.qty, 0);
  function navigate(nextPage: string, nextFilter?: string, nextSort?: string) {
    const path = paths[nextPage];
    if (!path) return;
    setMenuOpen(false);
    setSearchOpen(false);
    if (nextPage === 'Shop') {
      router.get(path, { category: nextFilter || 'ALL', sort: nextSort || 'featured', ...(search ? { q: search } : {}) });
      return;
    }
    router.visit(path);
  }

  function openProduct(product: Product) {
    router.visit('/products/' + encodeURIComponent(product.slug));
  }

  function changeCollection(category: string, mode: string, targetPage = 1, query = search, group = category === filter ? subcategory : '') {
    router.get('/shop', { category, sort: mode, page: targetPage, q: query, subcategory: group, ...(collectionSlug ? { collection: collectionSlug } : {}) }, {
      preserveState: true, preserveScroll: targetPage === pageNumber,
      only: ['category', 'subcategory', 'subcategories', 'sort', 'search', 'page', 'collection'],
    });
  }

  function addToBag(product, size, qty = 1) {
    if (!size) {
      setNotice('Please select a size first.');
      return false;
    }
    const duplicate = cart.find(item => item.id === product.id && item.size === size);
    const totalQuantity = cart.filter(item => item.id === product.id).reduce((total, item) => total + item.qty, 0);
    if (!Number.isSafeInteger(qty) || qty < 1 || (duplicate?.qty || 0) + qty > 10 || totalQuantity + qty > product.stock) {
      setNotice('That quantity is unavailable.');
      return false;
    }
    if (!duplicate && cart.length >= 20) {
      setNotice('Your bag can contain up to 20 product and size combinations.');
      return false;
    }
    setCart(current => {
      const found = current.find(item => item.id === product.id && item.size === size);
      return found
        ? current.map(item => item.id === product.id && item.size === size ? { ...item, qty: item.qty + qty } : item)
        : [...current, { ...product, size, qty }];
    });
    setNotice('Added to your bag');
    return true;
  }

  function buyNow(product, size, qty = 1) {
    if (addToBag(product, size, qty)) navigate('Checkout');
  }

  function updateQuantity(id, size, amount) {
    const line = cart.find(item => item.id === id && item.size === size);
    const total = cart.filter(item => item.id === id).reduce((sum, item) => sum + item.qty, 0);
    if (amount > 0 && (!line || line.qty + amount > 10 || (Number.isFinite(line.stock) && total + amount > line.stock))) {
      setNotice('That quantity is unavailable.');
      return;
    }
    setCart(current => current
      .map(item => item.id === id && item.size === size ? { ...item, qty: item.qty + amount } : item)
      .filter(item => item.qty > 0));
  }

  function toggleWishlist(product) {
    const saved = wishlist.includes(product.id);
    setWishlist(current => saved
      ? current.filter(id => id !== product.id)
      : [...current, product.id]);
    setNotice(saved ? 'Removed from your wishlist' : 'Added to your wishlist');
  }

  async function subscribe(event) {
    event.preventDefault();
    setNewsletterMessage('');
    try {
      const response = await fetch('/api/newsletter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: newsletterEmail, consent: true })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'We could not save your subscription.');
      setNewsletterMessage('You’re subscribed to store updates.');
      setNewsletterEmail('');
    } catch (error) {
      setNewsletterMessage(error.message || 'Newsletter sign-up is currently unavailable.');
    }
  }

  function openShop(category = 'ALL', mode = 'featured') {
    navigate('Shop', category, mode);
  }

  return <div className={accountScreen ? 'customer-store customer-store-account' : 'customer-store'}>
    <a className="skip-to-content" href="#page-content">Skip to content</a>
    <div className={page === 'Home' ? 'customer-chrome customer-chrome-home' : 'customer-chrome'}>
      <div className="customer-announcement">{props.storefrontPreferences?.announcement || 'Complimentary shipping on orders above ₹2,999'}</div>
      <header className="customer-header" aria-label="Store header">
        <div className="customer-header-group">
          <button className="customer-icon" type="button" onClick={() => { setMenuQuery(props.search || ''); setMenuOpen(true); }} aria-expanded={menuOpen} aria-controls="customer-menu" aria-label="Open menu"><Menu size={20} /></button>
          <Link href="/" className="customer-wordmark" aria-label={storefrontName + " home"}>
            <img src="/images/brand/vimora-logo.png" alt="" />
            <span>{storefrontName}</span>
          </Link>
        </div>
        <nav className="customer-desktop-nav" aria-label="Shop"><Link href="/shop">Shop</Link><Link href="/shop?sort=newest">New arrivals</Link><Link href="/shop?sort=bestsellers">Best sellers</Link></nav>
        <div className="customer-header-group">
          <button className="customer-icon" type="button" aria-label="Search products" onClick={() => { setMenuQuery(props.search || ''); setSearchOpen(true); }}><Search size={20} /></button>
          <Link className="customer-icon customer-desktop-action" href="/account" aria-label="Account"><UserRound size={19} /></Link>
          <Link className="customer-icon customer-desktop-action" href="/wishlist" aria-label="Wishlist"><Heart size={19} /></Link>
          <Link className="customer-icon customer-bag-link" href="/bag" aria-label={'Shopping bag, ' + cartCount + ' items'}><ShoppingBag size={19} />{cartCount > 0 && <small>{cartCount}</small>}</Link>
        </div>
      </header>
    </div>
    <dialog id="customer-menu" ref={menu} className="customer-menu" aria-label={searchOpen ? 'Search products' : 'Store menu'}
      onClose={() => { setMenuOpen(false); setSearchOpen(false); }}
      onClick={event => { if (event.target === event.currentTarget || (event.target as Element).closest('a[href]')) menu.current?.close(); }}>
      <div className="customer-menu-content">
        <div className="customer-menu-heading">
          {searchOpen ? <strong>Search</strong> : <img className="customer-menu-brand" src="/images/brand/vimora-logo.png" alt={storefrontName} />}
          <button type="button" className="customer-icon" aria-label="Close menu" onClick={() => menu.current?.close()}><X size={21} /></button>
        </div>
        <form className="customer-menu-search" role="search" onSubmit={event => { event.preventDefault(); setSearchOpen(false); setMenuOpen(false); router.get('/shop', { q: menuQuery.trim() }); }}>
          <input autoFocus={searchOpen} aria-label="Search products" placeholder="Search the collection" value={menuQuery} onChange={event => setMenuQuery(event.target.value)} />
          <button type="submit" className="customer-icon" aria-label="Submit search"><Search size={19} /></button>
        </form>
        {!searchOpen && <>
          <nav className="customer-menu-featured" aria-label="Featured shopping">
            <Link href="/shop">Shop all <ArrowUpRight size={19} /></Link>
            <Link href="/shop?sort=newest">New arrivals <ArrowUpRight size={19} /></Link>
            <Link href="/shop?sort=bestsellers">Best sellers <ArrowUpRight size={19} /></Link>
          </nav>
          <details open><summary>Shop by category <Plus size={17} /></summary>
            <div className="customer-menu-chips">{categories.map(category => <Link key={category.key} href={'/shop?category=' + encodeURIComponent(category.key)}>{category.label}</Link>)}</div>
          </details>
          <details><summary>Customer care <Plus size={17} /></summary>
            <div className="customer-menu-chips"><Link href="/policies/contact-us">Contact us</Link><Link href="/policies/faqs">FAQs</Link><Link href="/policies/shipping-delivery">Shipping</Link></div>
          </details>
          <nav className="customer-menu-account" aria-label="Account and store information">
            <Link href="/account">Account</Link>{props.auth && <Link href="/account/orders">My orders</Link>}<Link href="/wishlist">Wishlist {wishlist.length > 0 && '(' + wishlist.length + ')'}</Link><Link href="/our-story">Our story</Link>
          </nav>
        </>}
      </div>
    </dialog>

    <div id="page-content" tabIndex={-1} key={component + ':' + page + (selectedProduct?.id || '')}>
    {page === 'Home' && <HomePage
      banners={props.banners || []}
      collectionFeatures={props.collectionFeatures || []}
      newest={(props.newest || []).map(normalizeProduct)}
      bestsellers={props.bestsellers?.map(normalizeProduct)}
      trending={props.trending?.map(normalizeProduct)}
      categories={categories}
      error=""
      onShop={openShop}
      wishlist={wishlist}
      onWishlistToggle={toggleWishlist}
    />}
    {page === 'Shop' && <ShopPage
      categories={[{ key: 'ALL', label: 'All' }, ...categories]}
      collectionTitle={props.featuredCollection?.title}
      products={(props.collection?.products || []).map(normalizeProduct)}
      loading={!props.collection}
      error=""
      page={pageNumber}
      hasMore={props.collection?.hasMore}
      onPage={target => changeCollection(filter, sort, target)}
      onClear={() => { setSearch(''); changeCollection('ALL', sort, 1, '', ''); }}
      subcategory={subcategory}
      subcategories={props.subcategories || []}
      onSubcategory={value => changeCollection(filter, sort, 1, search, value)}
      filter={filter}
      search={search}
      sort={sort}
      onFilter={category => changeCollection(category, sort)}
      onSearch={setSearch}
      onSort={mode => changeCollection(filter, mode)}
      wishlist={wishlist}
      onWishlistToggle={toggleWishlist}
    />}
    {page === 'Product' && selectedProduct && <ProductPage
      product={selectedProduct}
      onBack={() => navigate('Shop')}
      onAdd={addToBag}
      onBuyNow={buyNow}
      related={(props.related || []).map(normalizeProduct)}
      wishlist={wishlist}
      onWishlistToggle={toggleWishlist}
    />}
    {page === 'Wishlist' && wishlistError && <p className="content-width" role="alert">{wishlistError}</p>}
    {page === 'Wishlist' && <WishlistPage
      loading={wishlist.slice(0, 100).join(',') !== loadedWishlist}
      products={savedProducts.map(normalizeProduct).filter(product => wishlist.includes(product.id))}
      wishlist={wishlist}
      onWishlistToggle={toggleWishlist}
      onShop={() => openShop()}
    />}
    {page === 'Bag' && <BagPage cart={cart} subtotal={subtotal} onQuantity={updateQuantity} onProduct={openProduct} onShop={() => openShop()} onCheckout={() => navigate('Checkout')} />}
    {page === 'Checkout' && <CheckoutPage
      cart={cart}
      subtotal={subtotal}
      addresses={props.addresses || []}
      account={props.auth}
      onSuccess={id => { setCart([]); router.visit('/checkout/confirmation/' + encodeURIComponent(id)); }}
    />}
    {page === 'Our Story' && <StoryPage onShop={() => openShop()} />}
    {policyPages[page] && <PolicyPage title={page} sections={policyPages[page]} supportEmail={props.storefrontPreferences?.supportEmail} />}
    {children}
    </div>

    <Footer email={newsletterEmail} setEmail={setNewsletterEmail} onSubscribe={subscribe} message={newsletterMessage} />
    {accountScreen && <nav className="customer-mobile-dock" aria-label="Quick shopping navigation">
      <Link href="/shop"><Search size={20} aria-hidden="true" />Shop</Link>
      <Link href="/wishlist"><Heart size={20} aria-hidden="true" />Wishlist</Link>
      <Link href="/bag"><span className="customer-dock-icon"><ShoppingBag size={20} aria-hidden="true" />
        {cartCount > 0 && <small aria-label={cartCount + ' items'}>{cartCount}</small>}</span>Bag</Link>
      <Link href="/account" aria-current={/^\/account(?:\?|$)/.test(pageUrl) ? 'page' : undefined}><UserRound size={20} aria-hidden="true" />Account</Link>
    </nav>}
    {notice && <div className="toast" role="status"><Check size={17} />{notice}</div>}
  </div>;
}

function HomePage({ banners, collectionFeatures, categories, newest, bestsellers, trending, error, onShop, wishlist, onWishlistToggle }) {
  const [bannerIndex, setBannerIndex] = useState(0);
  const banner: Banner | undefined = banners[bannerIndex];
  const defaultHero = 'https://images.unsplash.com/photo-1539109136881-3be0616acf4b?auto=format&fit=crop';
  const categoryImages = {
    MEN: 'photo-1517836357463-d25dfeac3438',
    WOMEN: 'photo-1518611012118-696072aa579a',
    UNISEX: 'photo-1515886657613-9f3515b0c78f',
  };

  return <main>
    <section className="customer-hero" aria-label="Featured collection">
      <picture>
        {banner?.mobileImage && <source media="(max-width: 760px)" srcSet={banner.mobileImage} />}
        {banner ? <StoreImage src={banner.image} alt="" /> :
          <img src={defaultHero + '&w=1280&q=80'} alt=""
            srcSet={[640, 960, 1280, 1920].map(width => defaultHero + '&w=' + width + '&q=80 ' + width + 'w').join(', ')} sizes="100vw" />}
      </picture>
      <div className="customer-hero-copy">
        <h1>{banner?.title || 'Made to move.'}</h1>
        {banner?.subtitle && <p>{banner.subtitle}</p>}
        <div className="customer-hero-actions">
          {banner ? <Link className="button button-light" href={banner.actionPath}>{banner.actionLabel}</Link>
            : <Link className="button button-light" href="/shop">Shop collection</Link>}
          <Link className="button customer-hero-secondary" href="/shop?sort=newest">New arrivals <ArrowUpRight size={15} /></Link>
        </div>
      </div>
      {banners.length > 1 && <nav className="customer-hero-controls" aria-label="Choose a banner">
        <button className="customer-icon" type="button" aria-label="Previous banner" onClick={() => setBannerIndex(index => (index + banners.length - 1) % banners.length)}><ArrowLeft size={18} /></button>
        <button className="customer-icon" type="button" aria-label="Next banner" onClick={() => setBannerIndex(index => (index + 1) % banners.length)}><ArrowRight size={18} /></button>
      </nav>}
    </section>

    <section className="customer-benefits content-width" aria-label="Shopping benefits">
      <article><Truck size={19} aria-hidden="true" /><div><strong>Delivery</strong><span>Calculated at checkout</span></div></article>
      <article><ShieldCheck size={19} aria-hidden="true" /><div><strong>Secure payment</strong><span>Protected Razorpay checkout</span></div></article>
      <Link href="/policies/contact-us"><MessageSquare size={19} aria-hidden="true" /><div><strong>Customer care</strong><span>Order and product support</span></div></Link>
      <Link href="/policies/returns-refunds"><PackageIcon size={19} aria-hidden="true" /><div><strong>Returns</strong><span>Review eligibility before sending</span></div></Link>
    </section>

    {categories.length > 0 && <section className="customer-categories content-width" aria-labelledby="collections">
      <div className="section-title-row"><h2 id="collections">Shop by category</h2><Link className="customer-section-link" href="/shop">View all <ArrowUpRight size={14} /></Link></div>
      <div className="customer-category-grid">
        {categories.map(category => {
          const editorial = categoryImages[category.key];
          const productImage = newest.find(product => product.category === category.key && product.image)?.image;
          const src = editorial ? 'https://images.unsplash.com/' + editorial + '?auto=format&fit=crop&w=850&q=79' : productImage;
          return <Link className="customer-category-card" key={category.key} href={'/shop?category=' + encodeURIComponent(category.key)}>
            {src && <StoreImage src={src} alt="" loading="lazy" decoding="async" />}
            <span>{category.label} <ArrowUpRight size={18} /></span>
          </Link>;
        })}
      </div>
    </section>}

    <ProductShelf title="Latest drop" products={newest} error={error}
      onViewAll={() => onShop('ALL', 'newest')} empty="New arrivals will appear here." wishlist={wishlist} onWishlistToggle={onWishlistToggle} />

    {collectionFeatures.length > 0 && <section className="content-width customer-categories">
      <div className="section-title-row"><h2>Curated collections</h2></div>
      <div className="customer-category-grid">{(collectionFeatures as FeaturedCollection[]).map(collection => <Link
        className="customer-category-card" key={collection.slug} href={'/shop?collection=' + encodeURIComponent(collection.slug)}>
        {collection.image && <StoreImage src={collection.image} loading="lazy" decoding="async" alt="" />}
        <span>{collection.title} <ArrowUpRight size={18} /></span>
      </Link>)}</div>
    </section>}

    {bestsellers?.length > 0 && <ProductShelf title="Best sellers" products={bestsellers} error={error}
      onViewAll={() => onShop('ALL', 'bestsellers')} wishlist={wishlist} onWishlistToggle={onWishlistToggle} />}
    {trending?.length > 0 && <ProductShelf title="Trending now" products={trending} error={error}
      onViewAll={() => onShop('ALL', 'trending')} wishlist={wishlist} onWishlistToggle={onWishlistToggle} />}
  </main>;
}

function ProductShelf({ title, products, error, onViewAll, empty = 'No products to show yet.', wishlist, onWishlistToggle }) {
  return <section className="product-shelf content-width">
    <div className="section-title-row"><h2>{title}</h2><button className="customer-section-link" onClick={onViewAll}>View all <ArrowUpRight size={14} /></button></div>
    {error ? <div className="inline-error" role="alert">{error}</div> : products.length ?
      <div className="product-grid">{products.map(product => <ProductCard key={product.id} product={product} isWishlisted={wishlist.includes(product.id)} onWishlistToggle={onWishlistToggle} />)}</div> :
      <p className="empty-note">{empty}</p>}
  </section>;
}

function ShopPage({ categories, subcategory, subcategories, onSubcategory, collectionTitle, products, loading, error, filter, search, sort, onFilter, onSearch, onSort, wishlist, onWishlistToggle, page, hasMore, onPage, onClear }) {
  return <main className="shop-page content-width">
    <div className="shop-heading"><div><h1>{collectionTitle || (filter === 'ALL' ? 'Shop all' : `Shop ${categories.find(category => category.key === filter)?.label || filter}`)}</h1></div><span className="product-count">{loading ? 'LOADING…' : `${products.length} PRODUCTS`}</span></div>
    <div className="shop-toolbar">
      <div className="filter-list" aria-label="Filter products by category">{categories.map(category => <button key={category.key} className={filter === category.key ? 'active' : ''} onClick={() => onFilter(category.key)}>{category.label}</button>)}</div>
      <div className="shop-controls">
        {(subcategories.length > 0 || subcategory) && <label className="sort-select"><span>TYPE</span><select aria-label="Subcategory"
          value={subcategory} onChange={event => onSubcategory(event.target.value)}>
          <option value="">All types</option>{[...new Set([subcategory, ...subcategories].filter(Boolean))].map(value => <option key={value}>{value}</option>)}
        </select><ChevronDown size={14} /></label>}

        <label className="shop-search"><Search size={16} aria-hidden="true" /><input aria-label="Search the collection" placeholder="Search products" value={search} onChange={event => onSearch(event.target.value)} /></label>
        <label className="sort-select"><span>SORT</span><select value={sort} onChange={event => onSort(event.target.value)} aria-label="Sort products">
          <option value="featured">Featured</option><option value="newest">Newest</option><option value="trending">Trending</option><option value="bestsellers">Best sellers</option><option value="price-low">Price: low to high</option><option value="price-high">Price: high to low</option>
        </select><ChevronDown size={14} /></label>
      </div>
    </div>
    {loading ? <ProductSkeletons count={8} /> : error ? <div className="load-error" role="alert"><h2>We couldn’t load the collection.</h2><p>{error}</p><p>Please try again shortly.</p></div> : products.length ?
      <div className="product-grid shop-grid">{products.map(product => <ProductCard key={product.id} product={product} isWishlisted={wishlist.includes(product.id)} onWishlistToggle={onWishlistToggle} />)}</div> :
      <div className="empty-state"><Search size={25} /><h2>No pieces found</h2><p>Try a different search or category.</p><button className="button button-dark" onClick={onClear}>CLEAR FILTERS</button></div>}
    {(page > 1 || hasMore) && <div className="admin-pagination">
      <button type="button" disabled={page === 1} onClick={() => onPage(page - 1)}>Previous</button>
      <span>Page {page}</span>
      <button type="button" disabled={!hasMore} onClick={() => onPage(page + 1)}>Next</button>
    </div>}
  </main>;
}

function WishlistPage({ products, loading, wishlist, onWishlistToggle, onShop }) {
  return <main className="wishlist-page content-width">
    <h1>Wishlist <span>({wishlist.length})</span></h1>
    {loading ? <ProductSkeletons /> : products.length ? <div className="product-grid wishlist-grid">{products.map(product =>
      <ProductCard key={product.id} product={product} isWishlisted={wishlist.includes(product.id)} onWishlistToggle={onWishlistToggle} />
    )}</div> : <div className="empty-state wishlist-empty"><Heart size={30} /><h2>Your wishlist is waiting.</h2><p>Save the pieces you love and find them here later.</p><button className="button button-dark" onClick={onShop}>EXPLORE THE COLLECTION <ArrowRight size={16} /></button></div>}
  </main>;
}

function ProductCard({ product, isWishlisted, onWishlistToggle }) {
  const age = product.createdAt ? Date.now() - new Date(product.createdAt).getTime() : Infinity;
  const label = product.featured ? 'Featured' : product.soldCount > 0 ? 'Best seller' : product.recentSoldCount > 0 ? 'Trending' : age >= 0 && age < 30 * 24 * 60 * 60 * 1000 ? 'New in' : '';
  const [preview, setPreview] = useState(false);
  const href = '/products/' + encodeURIComponent(product.slug);
  return <article className="product-card">
    <div className="product-card-media">
      <Link className="product-image-button" href={href} onPointerEnter={event => { if (event.pointerType === 'mouse') setPreview(true); }} onPointerLeave={() => setPreview(false)} aria-label={`View ${product.name}`}>
        <div className="product-image"><StoreImage src={(preview && product.images[1]) || product.image} alt={product.name} loading="lazy" decoding="async"
          fallback={<span className="image-placeholder">Image unavailable</span>} />
          {label && <span className="product-badge">{label}</span>}
        </div>
      </Link>
      <button className={`wishlist-toggle${isWishlisted ? ' is-active' : ''}`} onClick={() => onWishlistToggle(product)} aria-label={isWishlisted ? `Remove ${product.name} from wishlist` : `Add ${product.name} to wishlist`} aria-pressed={isWishlisted}>
        <Heart size={17} fill={isWishlisted ? 'currentColor' : 'none'} />
      </button>
    </div>
    <div className="product-meta">
      <div className="customer-card-meta">
        <Link className="product-name" href={href}>{product.name}</Link>
        <div className="customer-card-price"><span>{money(product.price)}</span>{product.discountPercentage > 0 && <del>{money(product.originalPrice)}</del>}</div>
      </div>
      <Link className="customer-icon customer-card-link" aria-label={`Choose options for ${product.name}`} href={href}><Plus size={18} /></Link>
    </div>
  </article>;
}

function ProductSkeletons({ count = 4 }) {
  return <div className="product-grid skeleton-grid" aria-label="Loading products">{Array.from({ length: count }, (_, index) => <div className="skeleton-card" key={index}><div className="skeleton-image" /><div className="skeleton-line" /><div className="skeleton-line skeleton-short" /></div>)}</div>;
}

function ProductPage({ product, onBack, onAdd, onBuyNow, related, wishlist, onWishlistToggle }) {
  const [selectedSize, setSelectedSize] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [activeImage, setActiveImage] = useState(0);
  const [sizeGuideOpen, setSizeGuideOpen] = useState(false);
  const sizeGuideTriggerRef = useRef(null);
  const sizeGuideDialog = useRef<HTMLDialogElement>(null);
  const images = product.images;
  const inStock = product.stock > 0 && product.sizes.length > 0;
  useEffect(() => {
    setSelectedSize('');
    setQuantity(1);
    setActiveImage(0);
    setSizeGuideOpen(false);
  }, [product.id]);
  useEffect(() => {
    const dialog = sizeGuideDialog.current;
    if (sizeGuideOpen && !dialog?.open) dialog?.showModal();
    if (!sizeGuideOpen && dialog?.open) dialog.close();
  }, [sizeGuideOpen]);
  return <main className="product-detail content-width">
    <button className="back-link" onClick={onBack}><ArrowLeft size={16} /> BACK TO SHOP</button>
    <div className="product-detail-layout">
      <div className="product-gallery">
        <div className="gallery-main"><StoreImage src={images[activeImage]} alt={product.name}
          fallback={<div className="gallery-placeholder">Product image unavailable</div>} /></div>
        {images.length > 1 && <div className="gallery-thumbs">{images.map((src, index) => <button key={`${src}-${index}`} className={activeImage === index ? 'active' : ''} onClick={() => setActiveImage(index)} aria-label={`View image ${index + 1}`}><StoreImage src={src} alt="" loading="lazy" fallback={<PackageIcon size={18} />} /></button>)}</div>}
      </div>
      <div className="product-detail-info">
        <span className="eyebrow">{product.category}</span>
        <h1>{product.name}</h1>
        <div className="detail-price"><strong>{money(product.price)}</strong>{product.discountPercentage > 0 && <><del>{money(product.originalPrice)}</del><span>{product.discountPercentage}% OFF</span></>}</div>
        <p className="detail-description">{product.description || 'Designed for movement and everyday versatility.'}</p>
        {!inStock && <p role="status">This item is currently out of stock.</p>}
        <div className="detail-rule" />
        <div className="size-heading"><span>SELECT SIZE</span>{product.sizes.length > 0 && <button ref={sizeGuideTriggerRef} className="size-guide-trigger" onClick={() => setSizeGuideOpen(true)}>SIZE GUIDE <ArrowUpRight size={12} /></button>}</div>
        <div className="size-options">{product.sizes.map(size => <button key={size} className={selectedSize === size ? 'selected' : ''} aria-pressed={selectedSize === size} onClick={() => setSelectedSize(size)}>{size}</button>)}</div>
        {!product.sizes.length && <p className="inline-error">Size options are not currently available for this item.</p>}
        <div className="quantity-row"><span>QUANTITY</span><div className="quantity-control"><button aria-label="Decrease quantity" onClick={() => setQuantity(value => Math.max(1, value - 1))}><Minus size={14} /></button><span>{quantity}</span><button aria-label="Increase quantity" onClick={() => setQuantity(value => value + 1)}><Plus size={14} /></button></div></div>
        <div className="product-purchase-actions">
          <button className="button button-dark add-to-bag" disabled={!inStock} onClick={() => onAdd(product, selectedSize, quantity)}>ADD TO BAG <ShoppingBag size={17} /></button>
          <button className="button button-outline add-to-bag" disabled={!inStock} onClick={() => onBuyNow(product, selectedSize, quantity)}>BUY NOW <ArrowRight size={16} /></button>
        </div>
        <div className="delivery-notes"><p><Truck size={17} /><span>Complimentary shipping on orders above ₹2,999.</span></p><p><ShieldCheck size={17} /><span>Secure payment through Razorpay checkout.</span></p></div>
        <details className="product-accordion" open><summary>PRODUCT DETAILS <Plus size={15} /></summary><p>{product.description || 'A versatile essential made for movement.'}</p><p>Category: {product.category}</p><p>Available sizes: {product.sizes.length ? product.sizes.join(', ') : 'Not listed'}</p></details>
        <details className="product-accordion"><summary>FABRIC & CARE <Plus size={15} /></summary><p>See the garment label for fibre composition and care instructions.</p></details>
        <details className="product-accordion"><summary>DELIVERY & RETURNS <Plus size={15} /></summary><p>Shipping charges and delivery estimates are confirmed at checkout. For eligibility and return instructions, contact customer support before sending an item back.</p></details>
      </div>
    </div>
    <dialog ref={sizeGuideDialog} className="size-guide-modal customer-size-guide" aria-labelledby="size-guide-title" onClose={() => setSizeGuideOpen(false)}>
        <button className="size-guide-close" onClick={() => setSizeGuideOpen(false)} aria-label="Close size guide"><X size={19} /></button>
        <span className="eyebrow">A BETTER FIT STARTS HERE</span>
        <h2 id="size-guide-title">SIZE GUIDE</h2>
        <p>Available sizes for <strong>{product.name}</strong></p>
        <div className="size-guide-sizes">{product.sizes.map(size => <span key={size}>{size}</span>)}</div>
        <div className="size-guide-note">
          <strong>Choosing your size</strong>
          <p>Compare your chest, waist or hip measurements with the size information on the garment label. If you are between sizes, consider whether you prefer a closer or more relaxed fit.</p>
          <p>Exact garment measurements are not available in this listing yet. For product-specific fit advice, please contact customer support before ordering.</p>
        </div>
        <button className="button button-dark size-guide-done" onClick={() => setSizeGuideOpen(false)}>GOT IT <Check size={15} /></button>
    </dialog>
    <ProductReviews slug={product.slug} />
    {related.length > 0 && <section className="related-products"><div className="section-title-row"><div><span className="eyebrow">COMPLETE YOUR ROTATION</span><h2>YOU MAY ALSO LIKE</h2></div></div><div className="product-grid">{related.map(item => <ProductCard key={item.id} product={item} isWishlisted={wishlist.includes(item.id)} onWishlistToggle={onWishlistToggle} />)}</div></section>}
  </main>;
}

function ProductReviews({ slug }: { slug: string }) {
  const { reviews, errors, flash } = usePage<StoreProps>().props;
  const form = useForm({ rating: 5, body: '' });
  if (!reviews) return null;
  return <section className="customer-order-card product-reviews" aria-labelledby="product-reviews">
    <h2 id="product-reviews">Customer reviews</h2>
    {reviews.count > 0 ? <p><strong>{reviews.average?.toFixed(1)}/5</strong> from {reviews.count} verified {reviews.count === 1 ? 'review' : 'reviews'}</p> : <p>No published reviews yet.</p>}
    {reviews.rows.map(review => <article key={review.id} className="customer-order-line">
      <div><strong>{review.rating}/5 · Verified purchase</strong><p>{review.body}</p>
        <time dateTime={review.createdAt}>{new Date(review.createdAt).toLocaleDateString('en-IN')}</time>
      </div>
    </article>)}
    {reviews.count > reviews.rows.length && <p>Showing the latest {reviews.rows.length} reviews.</p>}
    {errors.review && <p role="alert">{errors.review}</p>}
    {flash && <p role="status">{flash}</p>}
    {reviews.submitted === 'pending' && !flash && <p>Your review is awaiting moderation.</p>}
    {reviews.eligible && <form className="customer-order-form" onSubmit={event => {
      event.preventDefault();
      form.post('/products/' + encodeURIComponent(slug) + '/reviews', { preserveScroll: true });
    }}>
      <label>Rating<select value={form.data.rating} onChange={event => form.setData('rating', Number(event.target.value))}>
        {[5, 4, 3, 2, 1].map(rating => <option key={rating} value={rating}>{rating}/5</option>)}
      </select></label>
      <label>Your review<textarea rows={3} minLength={10} maxLength={1500} required value={form.data.body} onChange={event => form.setData('body', event.target.value)} /></label>
      <button className="button button-dark" disabled={form.processing}>{form.processing ? 'Submitting…' : 'Submit review'}</button>
    </form>}
  </section>;
}

function BagPage({ cart, subtotal, onQuantity, onProduct, onShop, onCheckout }) {
  return <main className="bag-page content-width">
    <h1>Shopping bag <span>({cart.reduce((sum, item) => sum + item.qty, 0)})</span></h1>
    {!cart.length ? <div className="empty-state bag-empty"><ShoppingBag size={31} /><h2>Your bag is taking a breather.</h2><p>Find the pieces that move with you.</p><button className="button button-dark" onClick={onShop}>DISCOVER THE COLLECTION <ArrowRight size={16} /></button></div> :
      <div className="bag-layout"><div className="bag-items">{cart.map(item => <article className="bag-item" key={`${item.id}-${item.size}`}>
        <StoreImage src={item.image} alt={item.name} fallback={<div className="bag-image-empty" aria-hidden="true"><ShoppingBag size={24} /></div>} />
        <div className="bag-item-info"><button className="bag-item-name" onClick={() => item.slug ? onProduct(item) : onShop()}>{item.name}</button><span>{item.category} · SIZE {item.size}</span><strong>{money(item.price)}</strong>
          <div className="quantity-control"><button aria-label={`Decrease ${item.name} quantity`} onClick={() => onQuantity(item.id, item.size, -1)}><Minus size={14} /></button><span>{item.qty}</span><button aria-label={`Increase ${item.name} quantity`} onClick={() => onQuantity(item.id, item.size, 1)}><Plus size={14} /></button></div>
          <button className="remove-item" onClick={() => onQuantity(item.id, item.size, -item.qty)}>REMOVE</button>
        </div><strong className="bag-line-total">{money(item.price * item.qty)}</strong>
      </article>)}</div>
      <aside className="order-summary"><h2>ORDER SUMMARY</h2><div><span>Subtotal</span><strong>{money(subtotal)}</strong></div><div><span>Shipping</span><strong>{subtotal >= 2999 ? 'COMPLIMENTARY' : 'CALCULATED AT CHECKOUT'}</strong></div><div className="summary-total"><span>Estimated total</span><strong>{money(subtotal)}</strong></div><button className="button button-dark full-button" onClick={onCheckout}>CONTINUE TO CHECKOUT <ArrowRight size={16} /></button><p>Taxes and delivery details are confirmed at checkout.</p><div className="secure-note"><ShieldCheck size={17} /> SECURE CHECKOUT</div></aside></div>}
  </main>;
}

function CheckoutPage({ cart, subtotal, addresses, account, onSuccess }) {
  const [form, setForm] = useState({ name: account?.name || '', email: account?.email || '', phone: '', address: '', city: '', state: '', pincode: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmedAmount, setConfirmedAmount] = useState(null);
  const [confirmedItems, setConfirmedItems] = useState(null);
  const [couponInput, setCouponInput] = useState('');
  const [coupon, setCoupon] = useState<{ code: string; discountPaise: number; totalPaise: number } | null>(null);
  const [couponPending, setCouponPending] = useState(false);
  const [couponMessage, setCouponMessage] = useState('');
  const [confirmedDiscount, setConfirmedDiscount] = useState<number | null>(null);
  const attempt = useRef<{ key: string; token: string } | null>(null);
  function update(event) { setForm(current => ({ ...current, [event.target.name]: event.target.value })); }

  async function applyCoupon() {
    if (!couponInput.trim() || couponPending || busy) return;
    setCouponPending(true);
    setCouponMessage('');
    try {
      const response = await fetch('/api/checkout/quote', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: cart.map(item => ({ productId: item.id, size: item.size, qty: item.qty })), coupon: couponInput }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Could not apply coupon.');
      setCoupon(result);
      setCouponMessage('Coupon applied.');
      setConfirmedAmount(null);
      setConfirmedDiscount(null);
    } catch (error) {
      setCouponMessage(error.message);
    } finally {
      setCouponPending(false);
    }
  }

  async function updatePaymentStatus(order, paymentStatus) {
    const response = await fetch('/api/checkout/payment-status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        localOrderId: order.localOrderId,
        checkoutToken: order.checkoutToken,
        paymentStatus
      })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || 'Could not update payment status.');
  }

  async function pay(event) {
    event.preventDefault();
    if (busy || couponPending) return;
    setBusy(true);
    setError('');
    try {
      if (!cart.length) throw new Error('Your shopping bag is empty.');
      if (!window.Razorpay) {
        await new Promise<void>((resolve, reject) => {
          const script = document.createElement('script');
          script.src = 'https://checkout.razorpay.com/v1/checkout.js';
          script.onload = () => resolve();
          script.onerror = () => reject(new Error('Could not load Razorpay Checkout.'));
          document.body.appendChild(script);
        });
      }
      const items = cart.map(item => ({ productId: item.id, size: item.size, qty: item.qty }));
      const key = JSON.stringify({ items, customer: form, coupon: coupon?.code });
      if (attempt.current?.key !== key) {
        const bytes = crypto.getRandomValues(new Uint8Array(32));
        attempt.current = { key, token: Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('') };
      }
      const response = await fetch('/api/checkout/create-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items, customer: form, coupon: coupon?.code, attemptToken: attempt.current.token })
      });
      const order = await response.json();
      if (!response.ok) {
        if (response.status !== 409) attempt.current = null;
        throw new Error(order.message || 'Unable to create your order.');
      }
      setConfirmedAmount(order.amountRupees);
      setConfirmedDiscount(order.discountPaise);
      setConfirmedItems(order.items);
      if (!window.Razorpay) throw new Error('Razorpay Checkout is unavailable.');
      const checkout = new window.Razorpay({
        key: order.keyId,
        amount: order.amount,
        currency: order.currency,
        name: storefrontName,
        description: 'Premium activewear order',
        order_id: order.orderId,
        prefill: { name: form.name, email: form.email, contact: form.phone },
        theme: { color: '#171916' },
        modal: {
          ondismiss: async () => {
            try {
              await updatePaymentStatus(order, 'cancelled');
              attempt.current = null;
              setError('Checkout was cancelled. No payment was confirmed.');
            } catch (statusError) {
              setError(statusError.message || 'Checkout was closed, but its status could not be updated.');
            }
          }
        },
        handler: async result => {
          try {
            const verification = await fetch('/api/checkout/verify-payment', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ ...result, localOrderId: order.localOrderId, checkoutToken: order.checkoutToken })
            });
            const data = await verification.json();
            if (!verification.ok) throw new Error(data.message || 'Payment verification failed.');
            onSuccess(data.orderId);
          } catch (verificationError) {
            setError(verificationError.message || 'Could not verify payment.');
          }
        }
      });
      checkout.on('payment.failed', async result => {
        try {
          await updatePaymentStatus(order, 'failed');
          attempt.current = null;
          setError(result.error?.description || 'Payment failed. You can try checkout again.');
        } catch (statusError) {
          setError(statusError.message || 'Payment failed, but its status could not be updated.');
        }
      });
      checkout.open();
    } catch (checkoutError) {
      setError(checkoutError.message || 'Checkout failed.');
    } finally {
      setBusy(false);
    }
  }

  if (!cart.length) return <main className="empty-state checkout-empty content-width"><h1>YOUR BAG IS EMPTY</h1><p>Add something to your bag before checkout.</p><Link className="button button-dark" href="/">Back to store</Link></main>;
  return <main className="checkout-page content-width">
    <h1>Delivery details</h1>
    <div className="bag-layout"><form className="checkout-form" onSubmit={pay}>
      <h2>Where should we send your order?</h2>
      {account && <div className="customer-checkout-addresses">
        {addresses.length > 0 && <label>Saved address<select defaultValue="" onChange={event => {
          const { id: _id, label: _label, ...address } = (addresses as SavedAddress[]).find(row => row.id === event.target.value) || {};
          if (Object.keys(address).length) setForm(current => ({ ...current, ...address }));
        }}><option value="">Enter an address</option>{(addresses as SavedAddress[]).map(address => <option value={address.id} key={address.id}>{address.label} · {address.city}</option>)}</select></label>}
        <Link href="/account/addresses">Manage saved addresses</Link>
      </div>}
      <div className="checkout-fields">{[['name', 'Full name'], ['email', 'Email address'], ['phone', 'Mobile number'], ['pincode', 'PIN code'], ['address', 'Address'], ['city', 'City'], ['state', 'State']].map(([name, label]) => <label key={name} className={name === 'address' ? 'wide' : ''}>{label}<input name={name} autoComplete={name === 'name' ? 'name' : name === 'email' ? 'email' : name === 'phone' ? 'tel' : name} value={form[name]} onChange={update} required type={name === 'email' ? 'email' : 'text'} /></label>)}</div>
      <div className="customer-checkout-addresses">
        {coupon ? <div className="customer-account-links"><span>Coupon {coupon.code}</span><button type="button" className="button button-outline" disabled={busy} onClick={() => {
          setCoupon(null); setCouponInput(''); setCouponMessage('Coupon removed.'); setConfirmedAmount(null); setConfirmedDiscount(null);
        }}>Remove coupon</button></div> : <>
          <label>Coupon code<input value={couponInput} onChange={event => setCouponInput(event.target.value.toUpperCase())} maxLength={24} /></label>
          <button type="button" className="button button-outline" disabled={busy || couponPending || !couponInput.trim()} onClick={() => void applyCoupon()}>{couponPending ? 'Checking coupon…' : 'Apply coupon'}</button>
        </>}
        {couponMessage && <p role="status">{couponMessage}</p>}
      </div>
      {error && <p className="checkout-error" role="alert">{error}</p>}
      <button className="button button-dark full-button" disabled={busy || couponPending}>{busy ? 'PROCESSING…' : 'PAY NOW'} <ArrowRight size={16} /></button>
      <p className="fine-print">Payments are protected and encrypted. Never share your OTP or UPI PIN.</p>
    </form><aside className="order-summary"><h2>ORDER SUMMARY</h2>{(confirmedItems || cart).map(item => <div key={`${item.productId || item.id}-${item.size}`}><span>{item.name} · {item.size} × {item.qty}</span><strong>{money(item.price * item.qty)}</strong></div>)}{(confirmedDiscount ?? coupon?.discountPaise ?? 0) > 0 && <div><span>Coupon discount</span><strong>−{money((confirmedDiscount ?? coupon.discountPaise) / 100)}</strong></div>}<div className="summary-total"><span>Total</span><strong>{money(confirmedAmount ?? (coupon ? coupon.totalPaise / 100 : subtotal))}</strong></div></aside></div>
  </main>;
}

function StoryPage({ onShop }) {
  return <main className="story-page">
    <section className="story-hero"><img src="https://images.unsplash.com/photo-1534438327276-14e5300c3a48?auto=format&fit=crop&w=1800&q=85" alt="Training space ready for a new challenge" /><div className="story-overlay" /><div className="story-copy"><img className="story-brand-mark" src="/images/brand/vimora-logo.png" alt="VIMORA" /><span className="eyebrow eyebrow-light">OUR PHILOSOPHY</span><h1>BUILT FOR<br /><i>THE EVERYDAY ATHLETE.</i></h1><p>Movement belongs to everyone. We create considered activewear for training, recovery and everything in between. No noise. No unnecessary. Just pieces designed to help you feel ready.</p><button className="button button-light" onClick={onShop}>Explore the collection <ArrowUpRight size={16} /></button></div></section>
    <section className="story-note content-width"><span className="eyebrow">THE WAY WE MOVE</span><h2>Show up.<br /><i>Move forward.</i></h2><p>There is no single definition of progress. It is the first rep, the long walk, the stretch between plans. Our activewear is made for all of it.</p></section>
  </main>;
}

function PolicyPage({ title, sections, supportEmail }: { title: string; sections: string[][]; supportEmail?: string }) {
  return <main className="policy-page content-width">
    <span className="eyebrow">Customer care</span><h1>{title}</h1>
    <small className="policy-updated">Last updated: 26 December 2026</small>
    <article>{sections.map(([heading, body]) => <section key={heading}><h2>{heading}</h2><p>{body}</p></section>)}</article>
    {title === 'Contact Us' && <EnquiryForm supportEmail={supportEmail} />}
  </main>;
}

function EnquiryForm({ supportEmail }: { supportEmail?: string }) {
  const [feedback, setFeedback] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    setFeedback('');
    try {
      const response = await fetch('/api/enquiries', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(new FormData(form))),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Could not send your enquiry.');
      setFailed(false);
      setFeedback(data.message);
      form.reset();
    } catch (failure) {
      setFailed(true);
      setFeedback(failure.message);
    } finally { setBusy(false); }
  }
  return <form className="admin-product-form contact-form" onSubmit={submit}>
    <h2>Send an enquiry</h2>
    {supportEmail && <p><a href={'mailto:' + encodeURIComponent(supportEmail)}>{supportEmail}</a></p>}
    <label>Your name<input name="name" autoComplete="name" required maxLength={120} /></label>
    <label>Your email<input name="email" type="email" autoComplete="email" required maxLength={254} /></label>
    <label>Subject<input name="subject" required minLength={3} maxLength={140} /></label>
    <label>Message<textarea name="message" rows={5} required minLength={10} maxLength={3000} /></label>
    <button className="button button-dark" disabled={busy}>Send enquiry <ArrowRight size={16} /></button>
    {feedback && <p role={failed ? 'alert' : 'status'}>{feedback}</p>}
  </form>;
}

function Footer({ email, setEmail, onSubscribe, message }) {
  const policies = ['Shipping & Delivery', 'Returns & Refunds', 'Exchange Policy', 'Cancellation Policy', 'Privacy Policy', 'Terms & Conditions'];
  return <footer className="customer-footer content-width">
    <div className="customer-footer-row">
      <section className="customer-footer-column"><span className="customer-footer-heading">Connect with us</span><Link href={paths['Contact Us']}>Contact us</Link><Link href={paths.FAQs}>FAQs</Link><Link href={paths['Shipping & Delivery']}>Shipping</Link><Link href={paths['Our Story']}>Our story</Link></section>
      <section className="customer-footer-column"><span className="customer-footer-heading">Order support</span><Link className="customer-footer-highlight" href="/account/orders">Track your order</Link>{policies.map(policy => <Link key={policy} href={paths[policy]}>{policy}</Link>)}</section>
      <section className="customer-footer-column"><span className="customer-footer-heading">We are VIMORA</span><Link href={paths['Our Story']}>Our story</Link><Link href="/shop">Shop collection</Link><Link href={paths.FAQs}>Customer care</Link><Link href={paths['Privacy Policy']}>Privacy</Link></section>
      <form className="customer-footer-newsletter" onSubmit={onSubscribe}>
        <label className="sr-only" htmlFor="newsletter-email">Email address for new arrivals</label>
        <div><input id="newsletter-email" type="email" placeholder="Email for new arrivals" autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} required />
          <button className="customer-icon" type="submit" aria-label="Subscribe to newsletter"><ArrowRight size={18} /></button></div>
        <small>Subscribe for email updates. Unsubscribe anytime.</small>
        {message && <p role="status">{message}</p>}
      </form>
    </div>
    <div className="customer-footer-bottom">
      <img src="/images/brand/vimora-logo.png" alt={storefrontName} />
      <small>© {new Date().getFullYear()} {storefrontName}</small>
    </div>
  </footer>;
}
