import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ArrowDown, ArrowLeft, ArrowRight, ArrowUpRight, Check, ChevronDown,
  Heart, Instagram, Menu, Minus, Plus, Search, ShieldCheck, ShoppingBag, Truck, UserRound, X
} from 'lucide-react';
import './style.css';

const money = amount => `₹${Number(amount || 0).toLocaleString('en-IN')}`;
const categories = ['ALL', 'MEN', 'WOMEN', 'UNISEX'];
const policyPages = {
  'Privacy Policy': [
    ['Information we collect', 'We may collect the contact, delivery, order and device information needed to operate the store and support your purchase. Payment credentials are handled by the payment provider; we do not store full card or UPI credentials.'],
    ['How information is used', 'Information is used to process and deliver orders, provide support, prevent fraud, improve the store and meet legal obligations. Newsletter emails are used only when you choose to subscribe.'],
    ['Sharing and security', 'We share only information necessary with payment, delivery and technology providers or where legally required. We use reasonable safeguards, but no online system is completely secure.'],
    ['Your choices', 'You may request access, correction or deletion of personal information, or withdraw marketing consent, by contacting the business using its published support details.']
  ],
  'Returns & Refunds': [
    ['Return eligibility', 'Before launch, publish the actual return window and eligibility rules for unused items with original tags and packaging. Any exclusions and refund deductions must be disclosed before purchase and comply with applicable law.'],
    ['How to request', 'Contact customer support with your order number and reason before sending an item back. Wait for return instructions. Defective or incorrectly supplied items should be reported with relevant photographs.'],
    ['Refunds', 'Approved refunds are sent to the original payment method where supported. Processing time depends on the bank or payment provider.']
  ],
  'Shipping & Delivery': [
    ['Processing and delivery', 'Publish the actual order processing times, serviceable locations and estimated delivery windows before launch. Delivery estimates are not guaranteed dates.'],
    ['Shipping charges', 'Any shipping charges and free-shipping thresholds should be shown before an order is placed. Tracking details are shared after dispatch where available.'],
    ['Delivery issues', 'Contact customer support promptly if tracking shows a delivery issue or your parcel has not arrived.']
  ],
  'Cancellation Policy': [
    ['Requesting a cancellation', 'Contact customer support with your order number as soon as possible. Changes or cancellations may only be possible before an order is packed or dispatched.'],
    ['Refunds', 'If an order is cancelled after payment, any refund is initiated to the original payment method. Processing times depend on the payment provider.']
  ],
  'Exchange Policy': [
    ['Size exchanges', 'Exchange eligibility, request window and shipping arrangements must be confirmed by customer support. Exchanges depend on stock availability and item condition. Contact support before returning an item.'],
    ['Incorrect or defective items', 'Contact customer support with your order number and relevant photographs so the issue can be reviewed.']
  ],
  'Terms & Conditions': [
    ['Products and pricing', 'Product images and colours may vary slightly by screen. Prices and availability are displayed on the product listing and confirmed before payment.'],
    ['Orders and payment', 'Payments are processed by the selected payment provider. An order is confirmed only after the payment and order have been successfully verified.'],
    ['Customer responsibilities', 'Please provide accurate delivery and contact details and use the website lawfully. Nothing in these terms limits rights that cannot be excluded under applicable law.']
  ],
  'Contact Us': [
    ['We are here to help', 'For product, sizing, order, delivery or return questions, contact the Vimora support team using the email or phone details published by the store operator. Include your order number for order-related requests.']
  ],
  FAQs: [
    ['How do I choose my size?', 'Choose from the sizes listed on the product page. If you need fit guidance, contact customer support.'],
    ['Can I change my order?', 'Contact support promptly. Changes may only be possible before packing or dispatch.'],
    ['How can I track my order?', 'Tracking details are shared after dispatch where available.'],
    ['Which payments are accepted?', 'Available payment methods are shown in the secure Razorpay checkout.']
  ]
};

function readSavedCart() {
  try {
    const saved = JSON.parse(localStorage.getItem('Vimora-cart') || '[]');
    return Array.isArray(saved) ? saved : [];
  } catch (error) {
    console.warn('Could not restore the saved shopping bag.', error);
    return [];
  }
}

function readSavedWishlist() {
  try {
    const saved = JSON.parse(localStorage.getItem('Vimora-wishlist') || '[]');
    return Array.isArray(saved) ? saved.filter(id => typeof id === 'string') : [];
  } catch (error) {
    console.warn('Could not restore the saved wishlist.', error);
    return [];
  }
}

function normalizeProduct(product) {
  const images = Array.isArray(product.images) ? product.images.filter(Boolean) : [];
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

function App() {
  const [products, setProducts] = useState([]);
  const [productsLoading, setProductsLoading] = useState(true);
  const [productsError, setProductsError] = useState('');
  const [cart, setCart] = useState(readSavedCart);
  const [wishlist, setWishlist] = useState(readSavedWishlist);
  const [page, setPage] = useState('Home');
  const [filter, setFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [sort, setSort] = useState('featured');
  const [menuOpen, setMenuOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [notice, setNotice] = useState('');
  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [newsletterMessage, setNewsletterMessage] = useState('');

  useEffect(() => {
    let active = true;
    async function loadProducts() {
      try {
        const response = await fetch('/api/products');
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || 'Products could not be loaded.');
        if (!Array.isArray(data)) throw new Error('The product service returned an unexpected response.');
        if (active) setProducts(data.map(normalizeProduct));
      } catch (error) {
        if (active) setProductsError(error.message || 'Products could not be loaded.');
      } finally {
        if (active) setProductsLoading(false);
      }
    }
    loadProducts();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    localStorage.setItem('Vimora-cart', JSON.stringify(cart));
  }, [cart]);

  useEffect(() => {
    localStorage.setItem('Vimora-wishlist', JSON.stringify(wishlist));
  }, [wishlist]);

  useEffect(() => {
    if (!notice) return undefined;
    const timer = window.setTimeout(() => setNotice(''), 2400);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    const elements = document.querySelectorAll('.reveal:not(.is-visible)');
    if (!('IntersectionObserver' in window)) {
      elements.forEach(element => element.classList.add('is-visible'));
      return undefined;
    }
    const observer = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.08, rootMargin: '0px 0px -30px 0px' });
    elements.forEach(element => observer.observe(element));
    return () => observer.disconnect();
  }, [page, productsLoading]);

  const cartCount = cart.reduce((total, item) => total + item.qty, 0);
  const subtotal = cart.reduce((total, item) => total + item.price * item.qty, 0);
  const filteredProducts = useMemo(() => {
    const query = search.trim().toLowerCase();
    const rows = products.filter(product => {
      const categoryMatch = filter === 'ALL' || product.category === filter || product.category === 'UNISEX' && filter !== 'ALL';
      const searchMatch = !query || `${product.name} ${product.category} ${product.description || ''}`.toLowerCase().includes(query);
      return categoryMatch && searchMatch;
    });
    if (sort === 'price-low') return [...rows].sort((a, b) => a.price - b.price);
    if (sort === 'price-high') return [...rows].sort((a, b) => b.price - a.price);
    if (sort === 'newest') return [...rows].sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    if (sort === 'bestsellers') return [...rows].sort((a, b) => b.soldCount - a.soldCount);
    if (sort === 'trending') return [...rows].sort((a, b) => b.recentSoldCount - a.recentSoldCount);
    if (sort === 'featured') return [...rows].sort((a, b) => Number(b.featured) - Number(a.featured));
    return rows;
  }, [products, filter, search, sort]);
  const newest = useMemo(
    () => [...products].sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0)).slice(0, 4),
    [products]
  );
  const bestsellers = useMemo(
    () => products.filter(product => product.soldCount > 0).sort((a, b) => b.soldCount - a.soldCount).slice(0, 4),
    [products]
  );
  const trending = useMemo(
    () => products.filter(product => product.recentSoldCount > 0).sort((a, b) => b.recentSoldCount - a.recentSoldCount).slice(0, 4),
    [products]
  );

  function navigate(nextPage, nextFilter, nextSort) {
    if (nextFilter) setFilter(nextFilter);
    if (nextSort) setSort(nextSort);
    setPage(nextPage);
    setSelectedProduct(null);
    setMenuOpen(false);
    setSearchOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function addToBag(product, size, qty = 1) {
    if (!size) {
      setNotice('Please select a size first.');
      return false;
    }
    setCart(current => {
      const found = current.find(item => item.id === product.id && item.size === size);
      return found
        ? current.map(item => item.id === product.id && item.size === size ? { ...item, qty: item.qty + qty } : item)
        : [...current, { ...product, size, qty }];
    });
    setSelectedProduct(null);
    setNotice('Added to your bag');
    return true;
  }

  function buyNow(product, size, qty = 1) {
    if (addToBag(product, size, qty)) navigate('Checkout');
  }

  function updateQuantity(id, size, amount) {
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
      setNewsletterMessage(data.message || 'You’re on the list. Look out for Vimora updates.');
      setNewsletterEmail('');
    } catch (error) {
      setNewsletterMessage(error.message || 'Newsletter sign-up is currently unavailable.');
    }
  }

  function openShop(category = 'ALL', mode = 'featured') {
    setSort(mode);
    navigate('Shop', category);
  }

  return <>
    <div className="announcement">
      <span>COMPLIMENTARY SHIPPING ON ORDERS ABOVE ₹2,999</span>
      <span className="announcement-divider">•</span>
      <span>DESIGNED TO MOVE</span>
    </div>
    <header className="site-header">
      <button className="icon-button mobile-menu-button" onClick={() => setMenuOpen(value => !value)} aria-label={menuOpen ? 'Close menu' : 'Open menu'}>
        {menuOpen ? <X size={21} /> : <Menu size={21} />}
      </button>
      <button className="wordmark" onClick={() => navigate('Home')} aria-label="Vimora home">Vimora<span>®</span></button>
      <div className="header-actions">
        <button className="icon-button search-action" onClick={() => { setSearchOpen(value => !value); setMenuOpen(false); }} aria-label="Search products"><Search size={19} /></button>
        <button className="icon-button account-action" onClick={() => navigate('Account')} aria-label="Account"><UserRound size={19} /></button>
        <button className="icon-button wishlist-action" onClick={() => navigate('Wishlist')} aria-label={`Wishlist, ${wishlist.length} items`}><Heart size={19} /><span className="action-count">{wishlist.length}</span></button>
        <button className="bag-action" onClick={() => navigate('Bag')} aria-label={`Shopping bag, ${cartCount} items`}>
          <ShoppingBag size={19} /><span className="bag-label">BAG</span><span className="bag-count">{cartCount}</span>
        </button>
      </div>
    </header>
    <nav className={`primary-nav category-nav${menuOpen ? ' is-open' : ''}`} aria-label="Shop categories">
      <button onClick={() => openShop('ALL')}>SHOP ALL</button>
      <button onClick={() => openShop('MEN')}>MEN</button>
      <button onClick={() => openShop('WOMEN')}>WOMEN</button>
      <button onClick={() => openShop('UNISEX')}>UNISEX</button>
      <button onClick={() => openShop('ALL', 'newest')}>NEW ARRIVALS</button>
      <button onClick={() => openShop('ALL', 'bestsellers')}>BEST SELLERS</button>
      <button onClick={() => navigate('Our Story')}>OUR STORY</button>
      <button className="mobile-only-link" onClick={() => navigate('Account')}>ACCOUNT</button>
    </nav>
    {searchOpen && <form className="search-panel" onSubmit={event => { event.preventDefault(); openShop(); }}>
      <Search size={19} aria-hidden="true" />
      <input autoFocus aria-label="Search products" placeholder="Search the collection" value={search} onChange={event => setSearch(event.target.value)} />
      <button className="search-submit" type="submit">SEARCH <ArrowRight size={15} /></button>
      <button className="icon-button" type="button" aria-label="Close search" onClick={() => setSearchOpen(false)}><X size={19} /></button>
    </form>}

    {page === 'Home' && <HomePage
      newest={newest}
      bestsellers={bestsellers}
      trending={trending}
      loading={productsLoading}
      error={productsError}
      search={search}
      onSearch={setSearch}
      onShop={openShop}
      onProduct={product => { setSelectedProduct(product); setPage('Product'); window.scrollTo(0, 0); }}
      wishlist={wishlist}
      onWishlistToggle={toggleWishlist}
    />}
    {page === 'Shop' && <ShopPage
      products={filteredProducts}
      loading={productsLoading}
      error={productsError}
      filter={filter}
      search={search}
      sort={sort}
      onFilter={setFilter}
      onSearch={setSearch}
      onSort={setSort}
      onProduct={product => { setSelectedProduct(product); setPage('Product'); window.scrollTo(0, 0); }}
      wishlist={wishlist}
      onWishlistToggle={toggleWishlist}
    />}
    {page === 'Product' && selectedProduct && <ProductPage
      product={selectedProduct}
      onBack={() => navigate('Shop')}
      onAdd={addToBag}
      onBuyNow={buyNow}
      onProduct={product => { setSelectedProduct(product); window.scrollTo(0, 0); }}
      related={products.filter(product => product.id !== selectedProduct.id && (product.category === selectedProduct.category || product.category === 'UNISEX')).slice(0, 4)}
      wishlist={wishlist}
      onWishlistToggle={toggleWishlist}
    />}
    {page === 'Wishlist' && <WishlistPage
      products={products.filter(product => wishlist.includes(product.id))}
      wishlist={wishlist}
      onWishlistToggle={toggleWishlist}
      onProduct={product => { setSelectedProduct(product); setPage('Product'); window.scrollTo(0, 0); }}
      onShop={() => openShop()}
    />}
    {page === 'Bag' && <BagPage cart={cart} subtotal={subtotal} onQuantity={updateQuantity} onShop={() => openShop()} onCheckout={() => navigate('Checkout')} />}
    {page === 'Checkout' && <CheckoutPage
      cart={cart}
      subtotal={subtotal}
      onSuccess={() => { setCart([]); navigate('Home'); setNotice('Payment verified. Thank you for your Vimora order.'); }}
    />}
    {page === 'Our Story' && <StoryPage onShop={() => openShop()} />}
    {page === 'Account' && <main className="account-page content-width">
      <span className="eyebrow">YOUR Vimora</span><h1>ACCOUNT ACCESS</h1>
      <p>Customer accounts are not enabled on this store yet. Your shopping bag is saved on this device.</p>
      <button className="button button-dark" onClick={() => navigate('Bag')}>VIEW YOUR BAG <ArrowRight size={16} /></button>
    </main>}
    {policyPages[page] && <PolicyPage title={page} sections={policyPages[page]} />}
    {page === 'Admin' && <AdminPage />}

    <Footer onNavigate={navigate} email={newsletterEmail} setEmail={setNewsletterEmail} onSubscribe={subscribe} message={newsletterMessage} />
    {notice && <div className="toast" role="status"><Check size={17} />{notice}</div>}
  </>;
}

function HomePage({ newest, bestsellers, trending, loading, error, search, onSearch, onShop, onProduct, wishlist, onWishlistToggle }) {
  return <main>
    <section className="home-search content-width">
      <form className="home-search-form" onSubmit={event => { event.preventDefault(); onShop(); }}>
        <Search size={20} aria-hidden="true" />
        <input aria-label="Search the Vimora collection" placeholder="Search for products, categories and more" value={search} onChange={event => onSearch(event.target.value)} />
        <button type="submit">SEARCH <ArrowRight size={16} /></button>
      </form>
    </section>

    <section className="category-bubbles content-width" aria-label="Browse collections">
      {[['WOMEN', 'https://images.unsplash.com/photo-1518611012118-696072aa579a?auto=format&fit=crop&w=320&q=85', 'WOMEN'], ['MEN', 'https://images.unsplash.com/photo-1517836357463-d25dfeac3438?auto=format&fit=crop&w=320&q=85', 'MEN'], ['UNISEX', 'https://images.unsplash.com/photo-1534438327276-14e5300c3a48?auto=format&fit=crop&w=320&q=85', 'UNISEX'], ['NEW IN', 'https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?auto=format&fit=crop&w=320&q=85', 'NEW IN']].map(([label, image, category]) =>
        <button className="category-bubble" key={label} onClick={() => category === 'NEW IN' ? onShop('ALL', 'newest') : onShop(category)}>
          <span className="category-bubble-image"><img src={image} alt="" loading="lazy" /></span><span>{label}</span>
        </button>
      )}
    </section>

    <section className="hero">
      <img className="hero-image" src="https://images.unsplash.com/photo-1539109136881-3be0616acf4b?auto=format&fit=crop&w=2200&q=88" alt="Model wearing a refined contemporary fashion look" loading="eager" />
      <div className="hero-overlay" />
      <div className="hero-copy">
        <span className="eyebrow eyebrow-light">THE NEW SEASON · Vimora</span>
        <h1>MADE TO<br /><i>MOVE YOU.</i></h1>
        <p>Elevated essentials. Effortless movement. Your next favourite starts here.</p>
        <div className="hero-buttons">
          <button className="button button-light" onClick={() => onShop()}>SHOP NOW <ArrowUpRight size={16} /></button>
          <button className="button button-outline-light" onClick={() => onShop('WOMEN')}>EXPLORE WOMEN <ArrowUpRight size={16} /></button>
        </div>
      </div>
      <a className="hero-scroll" href="#collections" onClick={event => { event.preventDefault(); document.getElementById('collections')?.scrollIntoView({ behavior: 'smooth' }); }}>SCROLL TO EXPLORE <ArrowDown size={15} /></a>
      <span className="hero-index">01 — 03 <span> / </span> MADE FOR MOVEMENT</span>
    </section>

    <ProductShelf
      eyebrow={trending.length ? 'MOVING RIGHT NOW' : 'FRESH FROM THE COLLECTION'}
      title={trending.length ? 'TRENDING NOW' : 'LATEST DROPS'}
      products={trending.length ? trending : newest}
      loading={loading}
      error={error}
      onProduct={onProduct}
      onViewAll={() => onShop('ALL', trending.length ? 'trending' : 'newest')}
      empty="New pieces will appear here as they are added to the collection."
      wishlist={wishlist}
      onWishlistToggle={onWishlistToggle}
    />

    <section className="collection-section shop-by-category reveal" id="collections">
      <div className="section-title-row"><div><span className="eyebrow">CURATED FOR YOUR EVERYDAY</span><h2>SHOP BY CATEGORY</h2></div><button className="text-button" onClick={() => onShop()}>SHOP ALL <ArrowUpRight size={16} /></button></div>
      <div className="collection-grid">
        <button className="collection-card collection-men" onClick={() => onShop('WOMEN')}>
          <img src="https://images.unsplash.com/photo-1483985988355-763728e1935b?auto=format&fit=crop&w=1200&q=85" alt="Contemporary women's fashion collection" loading="lazy" />
          <span className="collection-shade" /><span className="collection-copy"><small>01 — THE EDIT</small><strong>WOMEN’S<br />COLLECTION</strong><span>SHOP WOMEN <ArrowUpRight size={17} /></span></span>
        </button>
        <button className="collection-card collection-women" onClick={() => onShop('MEN')}>
          <img src="https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?auto=format&fit=crop&w=1200&q=85" alt="Modern everyday fashion collection" loading="lazy" />
          <span className="collection-shade" /><span className="collection-copy"><small>02 — THE EDIT</small><strong>MEN’S<br />COLLECTION</strong><span>SHOP MEN <ArrowUpRight size={17} /></span></span>
        </button>
      </div>
    </section>

    {bestsellers.length > 0 && <ProductShelf
      eyebrow="MOST ORDERED BY OUR COMMUNITY"
      title="BEST SELLERS"
      products={bestsellers}
      loading={loading}
      error={error}
      onProduct={onProduct}
      onViewAll={() => onShop('ALL', 'bestsellers')}
      empty="Explore the collection."
      wishlist={wishlist}
      onWishlistToggle={onWishlistToggle}
    />}

    <section className="manifesto reveal">
      <span className="eyebrow eyebrow-light">Vimora / THE WAY WE MOVE</span>
      <h2>NO SHORTCUTS.<br /><i>NO STANDING STILL.</i></h2>
      <p>Progress is built one move at a time. Show up for yours.</p>
      <button className="button button-light" onClick={() => onShop()}>SHOP THE COLLECTION <ArrowUpRight size={16} /></button>
    </section>

    <section className="fabric-section reveal">
      <div className="fabric-image">
        <img src="https://images.unsplash.com/photo-1518611012118-696072aa579a?auto=format&fit=crop&w=1400&q=85" alt="Training in motion" loading="lazy" />
      </div>
      <div className="fabric-copy">
        <span className="eyebrow">MADE FOR THE MOMENT YOU’RE IN</span>
        <h2>Performance<br /><i>meets purpose.</i></h2>
        <p>Every piece starts with how you move. Clean lines, considered fits and versatile essentials designed to work hard in your routine and feel right beyond it.</p>
        <div className="fabric-points"><span><ShieldCheck size={18} /> CONSIDERED DESIGN</span><span><Truck size={18} /> MADE TO MOVE WITH YOU</span></div>
        <button className="text-button" onClick={() => onShop()}>DISCOVER Vimora <ArrowUpRight size={16} /></button>
      </div>
    </section>

    <section className="brand-note content-width reveal">
      <span className="eyebrow">THE Vimora STANDARD</span>
      <h2>Movement belongs<br />to <i>everyone.</i></h2>
      <p>We create activewear for training, recovery and everything in between. No noise. No unnecessary. Just the pieces that make showing up feel like you.</p>
      <button className="button button-dark" onClick={() => onShop()}>EXPLORE THE COLLECTION <ArrowUpRight size={16} /></button>
    </section>

    <section className="home-bottom-promo reveal">
      <span className="eyebrow eyebrow-light">YOUR NEXT MOVE STARTS HERE</span>
      <h2>READY WHEN<br /><i>YOU ARE.</i></h2>
      <button className="button button-light" onClick={() => onShop()}>SHOP Vimora <ArrowUpRight size={16} /></button>
    </section>
  </main>;
}

function ProductShelf({ eyebrow, title, products, loading, error, onProduct, onViewAll, empty, wishlist, onWishlistToggle }) {
  return <section className="product-shelf content-width reveal">
    <div className="section-title-row"><div><span className="eyebrow">{eyebrow}</span><h2>{title}</h2></div><button className="text-button" onClick={onViewAll}>VIEW ALL <ArrowUpRight size={16} /></button></div>
    {loading ? <ProductSkeletons /> : error ? <div className="inline-error" role="alert">{error}</div> : products.length ?
      <div className="product-grid">{products.map(product => <ProductCard key={product.id} product={product} onClick={() => onProduct(product)} isWishlisted={wishlist.includes(product.id)} onWishlistToggle={onWishlistToggle} />)}</div> :
      <p className="empty-note">{empty}</p>}
  </section>;
}

function ShopPage({ products, loading, error, filter, search, sort, onFilter, onSearch, onSort, onProduct, wishlist, onWishlistToggle }) {
  return <main className="shop-page content-width">
    <div className="shop-heading"><div><span className="eyebrow">THE Vimora COLLECTION</span><h1>{filter === 'ALL' ? 'SHOP ALL' : `SHOP ${filter}`}</h1></div><span className="product-count">{loading ? 'LOADING…' : `${products.length} PRODUCTS`}</span></div>
    <div className="shop-toolbar">
      <div className="filter-list" aria-label="Filter products by category">{categories.map(category => <button key={category} className={filter === category ? 'active' : ''} onClick={() => onFilter(category)}>{category}</button>)}</div>
      <div className="shop-controls">
        <label className="shop-search"><Search size={16} /><input placeholder="Search products" value={search} onChange={event => onSearch(event.target.value)} /></label>
        <label className="sort-select"><span>SORT</span><select value={sort} onChange={event => onSort(event.target.value)} aria-label="Sort products">
          <option value="featured">Featured</option><option value="newest">Newest</option><option value="trending">Trending</option><option value="bestsellers">Best sellers</option><option value="price-low">Price: low to high</option><option value="price-high">Price: high to low</option>
        </select><ChevronDown size={14} /></label>
      </div>
    </div>
    {loading ? <ProductSkeletons count={8} /> : error ? <div className="load-error" role="alert"><h2>We couldn’t load the collection.</h2><p>{error}</p><p>Please try again shortly.</p></div> : products.length ?
      <div className="product-grid shop-grid">{products.map(product => <ProductCard key={product.id} product={product} onClick={() => onProduct(product)} isWishlisted={wishlist.includes(product.id)} onWishlistToggle={onWishlistToggle} />)}</div> :
      <div className="empty-state"><Search size={25} /><h2>No pieces found</h2><p>Try a different search or category.</p><button className="button button-dark" onClick={() => { onFilter('ALL'); onSearch(''); }}>CLEAR FILTERS</button></div>}
  </main>;
}

function WishlistPage({ products, wishlist, onWishlistToggle, onProduct, onShop }) {
  return <main className="wishlist-page content-width">
    <span className="eyebrow">YOUR SAVED EDIT</span>
    <h1>WISHLIST <span>({products.length})</span></h1>
    {products.length ? <div className="product-grid wishlist-grid">{products.map(product =>
      <ProductCard key={product.id} product={product} onClick={() => onProduct(product)} isWishlisted={wishlist.includes(product.id)} onWishlistToggle={onWishlistToggle} />
    )}</div> : <div className="empty-state wishlist-empty"><Heart size={30} /><h2>Your wishlist is waiting.</h2><p>Save the pieces you love and find them here later.</p><button className="button button-dark" onClick={onShop}>EXPLORE THE COLLECTION <ArrowRight size={16} /></button></div>}
  </main>;
}

function ProductCard({ product, onClick, isWishlisted, onWishlistToggle }) {
  const age = product.createdAt ? Date.now() - new Date(product.createdAt).getTime() : Infinity;
  const label = product.featured ? 'FEATURED' : product.soldCount > 0 ? 'BEST SELLER' : product.recentSoldCount > 0 ? 'TRENDING' : age >= 0 && age < 30 * 24 * 60 * 60 * 1000 ? 'NEW ARRIVAL' : '';
  return <article className="product-card">
    <div className="product-card-media">
      <button className="product-image-button" onClick={onClick} aria-label={`View ${product.name}`}>
        <div className="product-image">{product.image ? <img src={product.image} alt={product.name} loading="lazy" /> : <span className="image-placeholder">IMAGE COMING SOON</span>}
          {label && <span className="product-badge">{label}</span>}
          {product.image && product.images.length > 1 && <img className="product-image-alt" src={product.images[1]} alt="" loading="lazy" />}
          <span className="quick-view">QUICK VIEW <ArrowUpRight size={15} /></span>
        </div>
      </button>
      <button className={`wishlist-toggle${isWishlisted ? ' is-active' : ''}`} onClick={() => onWishlistToggle(product)} aria-label={isWishlisted ? `Remove ${product.name} from wishlist` : `Add ${product.name} to wishlist`} aria-pressed={isWishlisted}>
        <Heart size={18} fill={isWishlisted ? 'currentColor' : 'none'} />
      </button>
    </div>
    <div className="product-meta"><div><button className="product-name" onClick={onClick}>{product.name}</button><span>{product.category}</span><span className="product-size-list">{product.sizes.length ? `SIZES ${product.sizes.join(' · ')}` : 'SIZES UNAVAILABLE'}</span></div><div className="product-price"><strong>{money(product.price)}</strong>{product.discountPercentage > 0 && <><del>{money(product.originalPrice)}</del><span>{product.discountPercentage}% OFF</span></>}</div></div>
  </article>;
}

function ProductSkeletons({ count = 4 }) {
  return <div className="product-grid skeleton-grid" aria-label="Loading products">{Array.from({ length: count }, (_, index) => <div className="skeleton-card" key={index}><div className="skeleton-image" /><div className="skeleton-line" /><div className="skeleton-line skeleton-short" /></div>)}</div>;
}

function ProductPage({ product, onBack, onAdd, onBuyNow, related, onProduct, wishlist, onWishlistToggle }) {
  const [selectedSize, setSelectedSize] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [activeImage, setActiveImage] = useState(0);
  const [sizeGuideOpen, setSizeGuideOpen] = useState(false);
  const sizeGuideTriggerRef = useRef(null);
  const sizeGuideCloseRef = useRef(null);
  const images = product.images;
  useEffect(() => {
    setSelectedSize('');
    setQuantity(1);
    setActiveImage(0);
    setSizeGuideOpen(false);
  }, [product.id]);
  useEffect(() => {
    if (!sizeGuideOpen) return undefined;
    function closeOnEscape(event) {
      if (event.key === 'Escape') setSizeGuideOpen(false);
    }
    sizeGuideCloseRef.current?.focus();
    window.addEventListener('keydown', closeOnEscape);
    return () => {
      window.removeEventListener('keydown', closeOnEscape);
      sizeGuideTriggerRef.current?.focus();
    };
  }, [sizeGuideOpen]);
  return <main className="product-detail content-width">
    <button className="back-link" onClick={onBack}><ArrowLeft size={16} /> BACK TO SHOP</button>
    <div className="product-detail-layout">
      <div className="product-gallery">
        <div className="gallery-main">{images.length ? <img src={images[activeImage]} alt={product.name} /> : <div className="gallery-placeholder" role="img" aria-label="Product image not available">PRODUCT IMAGE<br />COMING SOON</div>}</div>
        {images.length > 1 && <div className="gallery-thumbs">{images.map((src, index) => <button key={`${src}-${index}`} className={activeImage === index ? 'active' : ''} onClick={() => setActiveImage(index)} aria-label={`View image ${index + 1}`}><img src={src} alt="" /></button>)}</div>}
      </div>
      <div className="product-detail-info">
        <span className="eyebrow">{product.category} / Vimora</span>
        <h1>{product.name}</h1>
        <div className="detail-price"><strong>{money(product.price)}</strong>{product.discountPercentage > 0 && <><del>{money(product.originalPrice)}</del><span>{product.discountPercentage}% OFF</span></>}</div>
        <p className="detail-description">{product.description || 'Designed for movement and everyday versatility.'}</p>
        <div className="detail-rule" />
        <div className="size-heading"><span>SELECT SIZE</span>{product.sizes.length > 0 && <button ref={sizeGuideTriggerRef} className="size-guide-trigger" onClick={() => setSizeGuideOpen(true)}>SIZE GUIDE <ArrowUpRight size={12} /></button>}</div>
        <div className="size-options">{product.sizes.map(size => <button key={size} className={selectedSize === size ? 'selected' : ''} aria-pressed={selectedSize === size} onClick={() => setSelectedSize(size)}>{size}</button>)}</div>
        {!product.sizes.length && <p className="inline-error">Size options are not currently available for this item.</p>}
        <div className="quantity-row"><span>QUANTITY</span><div className="quantity-control"><button aria-label="Decrease quantity" onClick={() => setQuantity(value => Math.max(1, value - 1))}><Minus size={14} /></button><span>{quantity}</span><button aria-label="Increase quantity" onClick={() => setQuantity(value => value + 1)}><Plus size={14} /></button></div></div>
        <div className="product-purchase-actions">
          <button className="button button-dark add-to-bag" disabled={!product.sizes.length} onClick={() => onAdd(product, selectedSize, quantity)}>ADD TO BAG <ShoppingBag size={17} /></button>
          <button className="button button-outline add-to-bag" disabled={!product.sizes.length} onClick={() => onBuyNow(product, selectedSize, quantity)}>BUY NOW <ArrowRight size={16} /></button>
        </div>
        <div className="delivery-notes"><p><Truck size={17} /><span>Complimentary shipping on orders above ₹2,999.</span></p><p><ShieldCheck size={17} /><span>Secure payment through Razorpay checkout.</span></p></div>
        <details className="product-accordion" open><summary>PRODUCT DETAILS <Plus size={15} /></summary><p>{product.description || 'A versatile Vimora essential made for movement.'}</p><p>Category: {product.category}</p><p>Available sizes: {product.sizes.length ? product.sizes.join(', ') : 'Not listed'}</p></details>
        <details className="product-accordion"><summary>FABRIC & CARE <Plus size={15} /></summary><p>See the garment label for fibre composition and care instructions.</p></details>
        <details className="product-accordion"><summary>DELIVERY & RETURNS <Plus size={15} /></summary><p>Shipping charges and delivery estimates are confirmed at checkout. For eligibility and return instructions, contact customer support before sending an item back.</p></details>
      </div>
    </div>
    {sizeGuideOpen && <div className="size-guide-backdrop" onClick={event => { if (event.target === event.currentTarget) setSizeGuideOpen(false); }}>
      <section className="size-guide-modal" role="dialog" aria-modal="true" aria-labelledby="size-guide-title">
        <button ref={sizeGuideCloseRef} className="size-guide-close" onClick={() => setSizeGuideOpen(false)} aria-label="Close size guide"><X size={19} /></button>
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
      </section>
    </div>}
    {related.length > 0 && <section className="related-products"><div className="section-title-row"><div><span className="eyebrow">COMPLETE YOUR ROTATION</span><h2>YOU MAY ALSO LIKE</h2></div></div><div className="product-grid">{related.map(item => <ProductCard key={item.id} product={item} onClick={() => onProduct(item)} isWishlisted={wishlist.includes(item.id)} onWishlistToggle={onWishlistToggle} />)}</div></section>}
  </main>;
}

function BagPage({ cart, subtotal, onQuantity, onShop, onCheckout }) {
  return <main className="bag-page content-width">
    <span className="eyebrow">YOUR SELECTION</span><h1>SHOPPING BAG <span>({cart.reduce((sum, item) => sum + item.qty, 0)})</span></h1>
    {!cart.length ? <div className="empty-state bag-empty"><ShoppingBag size={31} /><h2>Your bag is taking a breather.</h2><p>Find the pieces that move with you.</p><button className="button button-dark" onClick={onShop}>DISCOVER THE COLLECTION <ArrowRight size={16} /></button></div> :
      <div className="bag-layout"><div className="bag-items">{cart.map(item => <article className="bag-item" key={`${item.id}-${item.size}`}>
        <img src={item.image} alt={item.name} />
        <div className="bag-item-info"><button className="bag-item-name" onClick={onShop}>{item.name}</button><span>{item.category} · SIZE {item.size}</span><strong>{money(item.price)}</strong>
          <div className="quantity-control"><button aria-label={`Decrease ${item.name} quantity`} onClick={() => onQuantity(item.id, item.size, -1)}><Minus size={14} /></button><span>{item.qty}</span><button aria-label={`Increase ${item.name} quantity`} onClick={() => onQuantity(item.id, item.size, 1)}><Plus size={14} /></button></div>
          <button className="remove-item" onClick={() => onQuantity(item.id, item.size, -item.qty)}>REMOVE</button>
        </div><strong className="bag-line-total">{money(item.price * item.qty)}</strong>
      </article>)}</div>
      <aside className="order-summary"><h2>ORDER SUMMARY</h2><div><span>Subtotal</span><strong>{money(subtotal)}</strong></div><div><span>Shipping</span><strong>{subtotal >= 2999 ? 'COMPLIMENTARY' : 'CALCULATED AT CHECKOUT'}</strong></div><div className="summary-total"><span>Estimated total</span><strong>{money(subtotal)}</strong></div><button className="button button-dark full-button" onClick={onCheckout}>CONTINUE TO CHECKOUT <ArrowRight size={16} /></button><p>Taxes and delivery details are confirmed at checkout.</p><div className="secure-note"><ShieldCheck size={17} /> SECURE CHECKOUT</div></aside></div>}
  </main>;
}

function CheckoutPage({ cart, subtotal, onSuccess }) {
  const [form, setForm] = useState({ name: '', email: '', phone: '', address: '', city: '', state: '', pincode: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmedAmount, setConfirmedAmount] = useState(null);
  const [confirmedItems, setConfirmedItems] = useState(null);
  function update(event) { setForm(current => ({ ...current, [event.target.name]: event.target.value })); }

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
    setBusy(true);
    setError('');
    try {
      if (!cart.length) throw new Error('Your shopping bag is empty.');
      if (!window.Razorpay) {
        await new Promise((resolve, reject) => {
          const script = document.createElement('script');
          script.src = 'https://checkout.razorpay.com/v1/checkout.js';
          script.onload = resolve;
          script.onerror = () => reject(new Error('Could not load Razorpay Checkout.'));
          document.body.appendChild(script);
        });
      }
      const response = await fetch('/api/checkout/create-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: cart.map(item => ({ productId: item.id, size: item.size, qty: item.qty })), customer: form })
      });
      const order = await response.json();
      if (!response.ok) throw new Error(order.message || 'Unable to create your order.');
      setConfirmedAmount(order.amountRupees);
      setConfirmedItems(order.items);
      const checkout = new window.Razorpay({
        key: order.keyId,
        amount: order.amount,
        currency: order.currency,
        name: 'Vimora',
        description: 'Premium activewear order',
        order_id: order.orderId,
        prefill: { name: form.name, email: form.email, contact: form.phone },
        theme: { color: '#171916' },
        modal: {
          ondismiss: async () => {
            try {
              await updatePaymentStatus(order, 'cancelled');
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
            onSuccess();
          } catch (verificationError) {
            setError(verificationError.message || 'Could not verify payment.');
          }
        }
      });
      checkout.on('payment.failed', async result => {
        try {
          await updatePaymentStatus(order, 'failed');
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

  if (!cart.length) return <main className="empty-state checkout-empty content-width"><h1>YOUR BAG IS EMPTY</h1><p>Add something to your bag before checkout.</p><a className="button button-dark" href="/" onClick={event => { event.preventDefault(); window.scrollTo(0, 0); }}>BACK TO Vimora</a></main>;
  return <main className="checkout-page content-width">
    <span className="eyebrow">Vimora / SECURE CHECKOUT</span><h1>DELIVERY DETAILS</h1>
    <div className="bag-layout"><form className="checkout-form" onSubmit={pay}>
      <h2>Where should we send your order?</h2>
      <div className="checkout-fields">{[['name', 'Full name'], ['email', 'Email address'], ['phone', 'Mobile number'], ['pincode', 'PIN code'], ['address', 'Address'], ['city', 'City'], ['state', 'State']].map(([name, label]) => <label key={name} className={name === 'address' ? 'wide' : ''}>{label}<input name={name} autoComplete={name === 'name' ? 'name' : name === 'email' ? 'email' : name === 'phone' ? 'tel' : name} value={form[name]} onChange={update} required type={name === 'email' ? 'email' : 'text'} /></label>)}</div>
      {error && <p className="checkout-error" role="alert">{error}</p>}
      <button className="button button-dark full-button" disabled={busy}>{busy ? 'PLEASE WAIT…' : 'PAY SECURELY WITH RAZORPAY'} <ArrowRight size={16} /></button>
      <p className="fine-print">Your payment is processed securely by Razorpay. Never share your OTP or UPI PIN.</p>
    </form><aside className="order-summary"><h2>ORDER SUMMARY</h2>{(confirmedItems || cart).map(item => <div key={`${item.productId || item.id}-${item.size}`}><span>{item.name} · {item.size} × {item.qty}</span><strong>{money(item.price * item.qty)}</strong></div>)}<div className="summary-total"><span>Total</span><strong>{money(confirmedAmount ?? subtotal)}</strong></div></aside></div>
  </main>;
}

function StoryPage({ onShop }) {
  return <main className="story-page">
    <section className="story-hero"><img src="https://images.unsplash.com/photo-1534438327276-14e5300c3a48?auto=format&fit=crop&w=1800&q=85" alt="Training space ready for a new challenge" /><div className="story-overlay" /><div className="story-copy"><span className="eyebrow eyebrow-light">OUR PHILOSOPHY</span><h1>BUILT FOR<br /><i>THE EVERYDAY ATHLETE.</i></h1><p>Movement belongs to everyone. We create considered activewear for training, recovery and everything in between. No noise. No unnecessary. Just pieces designed to help you feel ready.</p><button className="button button-light" onClick={onShop}>EXPLORE Vimora <ArrowUpRight size={16} /></button></div></section>
    <section className="story-note content-width"><span className="eyebrow">THE WAY WE MOVE</span><h2>Show up.<br /><i>Move forward.</i></h2><p>There is no single definition of progress. It is the first rep, the long walk, the stretch between plans. Vimora is made for all of it.</p></section>
  </main>;
}

function PolicyPage({ title, sections }) {
  return <main className="policy-page content-width"><span className="eyebrow">Vimora / CUSTOMER CARE</span><h1>{title.toUpperCase()}</h1><article>{sections.map(([heading, body]) => <section key={heading}><h2>{heading}</h2><p>{body}</p></section>)}</article></main>;
}

function Footer({ onNavigate, email, setEmail, onSubscribe, message }) {
  return <footer className="site-footer">
    <section className="newsletter">
      <div><span className="eyebrow eyebrow-light">THE Vimora EDIT</span><h2>Move with us.</h2><p>New releases, considered essentials and a little momentum for your inbox.</p></div>
      <form className="newsletter-form" onSubmit={onSubscribe}><label className="sr-only" htmlFor="newsletter-email">Email address</label><input id="newsletter-email" type="email" placeholder="Your email address" value={email} onChange={event => setEmail(event.target.value)} required /><button type="submit" aria-label="Subscribe to newsletter"><ArrowRight size={19} /></button><span className="newsletter-consent">By subscribing, you agree to receive Vimora updates. Unsubscribe anytime.</span>{message && <span className="newsletter-message" role="status">{message}</span>}</form>
    </section>
    <div className="footer-main">
      <div className="footer-brand"><button className="wordmark footer-wordmark" onClick={() => onNavigate('Home')}>Vimora<span>®</span></button><p>MOVE WITH PURPOSE.</p><a href="https://instagram.com" target="_blank" rel="noreferrer" aria-label="Vimora on Instagram"><Instagram size={18} /></a></div>
      <FooterColumn title="EXPLORE" links={['Shop all', 'Men', 'Women', 'New arrivals', 'Best sellers', 'About Us']} onNavigate={onNavigate} />
      <FooterColumn title="CUSTOMER CARE" links={['Contact Us', 'FAQs', 'Shipping & Delivery', 'Returns & Refunds', 'Exchange Policy', 'Cancellation Policy']} onNavigate={onNavigate} />
      <FooterColumn title="INFORMATION" links={['Privacy Policy', 'Terms & Conditions', 'Account', 'Admin']} onNavigate={onNavigate} />
    </div>
    <div className="footer-bottom"><span>© {new Date().getFullYear()} Vimora. ALL RIGHTS RESERVED.</span><span>INDIA · INR ₹</span><span>DESIGNED TO MOVE.</span></div>
  </footer>;
}

function FooterColumn({ title, links, onNavigate }) {
  function handleClick(link) {
    const map = { 'Shop all': ['Shop', 'ALL'], Men: ['Shop', 'MEN'], Women: ['Shop', 'WOMEN'], 'New arrivals': ['Shop', 'ALL', 'newest'], 'Best sellers': ['Shop', 'ALL', 'bestsellers'] };
    const destination = map[link] || [link];
    onNavigate(...destination);
  }
  return <div className="footer-column"><strong>{title}</strong>{links.map(link => <button key={link} onClick={() => handleClick(link)}>{link}</button>)}</div>;
}

function LegacyAdminPage() {
  const [token, setToken] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [tab, setTab] = useState('Overview');
  const [products, setProducts] = useState([]);
  const [orders, setOrders] = useState([]);
  const [dashboard, setDashboard] = useState(null);
  const [chartRange, setChartRange] = useState('daily');
  const [draft, setDraft] = useState({ name: '', slug: '', price: '', category: 'UNISEX', stock: '10', image: '', sizes: 'S,M,L,XL' });

  async function login(event) {
    event.preventDefault();
    try {
      const response = await fetch('/api/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Administrator sign-in failed.');
      setToken(data.token);
      setMessage('Signed in successfully.');
    } catch (error) { setMessage(error.message || 'Administrator sign-in failed.'); }
  }

  async function load(currentTab = tab) {
    if (!token) return;
    try {
      const response = await fetch(currentTab === 'Orders' ? '/api/admin/orders' : '/api/admin/products', { headers: { Authorization: `Bearer ${token}` } });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Could not load admin data.');
      if (currentTab === 'Orders') setOrders(data);
      else setProducts(data);
    } catch (error) { setMessage(error.message || 'Could not load admin data.'); }
  }

  useEffect(() => { if (token && tab !== 'Overview') load(tab); }, [token, tab]);

  useEffect(() => {
    if (!token || tab !== 'Overview') return undefined;
    let active = true;
    fetch('/api/admin/dashboard', { headers: { Authorization: `Bearer ${token}` } })
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || 'Could not load dashboard analytics.');
        return data;
      })
      .then(data => { if (active) setDashboard(data); })
      .catch(error => { if (active) setMessage(error.message || 'Could not load dashboard analytics.'); });
    return () => { active = false; };
  }, [token, tab]);

  const salesSeries = dashboard?.sales?.[chartRange] || [];
  const maxSales = Math.max(...salesSeries.map(item => Number(item.sales) || 0), 1);
  const dashboardStats = dashboard?.stats || {};

  async function addProduct(event) {
    event.preventDefault();
    try {
      const response = await fetch('/api/admin/products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ name: draft.name, slug: draft.slug, price: Number(draft.price), category: draft.category, stock: Number(draft.stock), images: draft.image ? [draft.image] : [], sizes: draft.sizes.split(',').map(size => size.trim()).filter(Boolean), active: true })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Could not add product.');
      setMessage('Product added.');
      setDraft({ name: '', slug: '', price: '', category: 'UNISEX', stock: '10', image: '', sizes: 'S,M,L,XL' });
      load('Products');
    } catch (error) { setMessage(error.message || 'Could not add product.'); }
  }

  async function removeProduct(id) {
    if (!window.confirm('Delete this product?')) return;
    try {
      const response = await fetch(`/api/admin/products/${id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Could not delete product.');
      load('Products');
    } catch (error) { setMessage(error.message || 'Could not delete product.'); }
  }

  return <main className="admin-page content-width"><span className="eyebrow">Vimora / CONTROL CENTRE</span><h1>ADMIN DASHBOARD</h1>
    {!token ? <form className="admin-login" onSubmit={login}><h2>Administrator sign in</h2><label>Email<input type="email" value={email} onChange={event => setEmail(event.target.value)} required /></label><label>Password<input type="password" value={password} onChange={event => setPassword(event.target.value)} required /></label><button className="button button-dark full-button">SIGN IN <ArrowRight size={16} /></button><p className="fine-print">Use the private credentials configured in server/.env. Never share the administrator password.</p>{message && <p role="status">{message}</p>}</form> :
      <><div className="admin-tabs">{['Overview', 'Products', 'Orders'].map(item => <button className={tab === item ? 'active' : ''} key={item} onClick={() => setTab(item)}>{item}</button>)}<button onClick={() => { setToken(''); setMessage('Signed out.'); }}>SIGN OUT</button></div>{message && <p className="admin-message" role="status">{message}</p>}
        {tab === 'Overview' && <div className="admin-overview">
          <div className="admin-overview-heading"><div><span className="eyebrow">STORE PERFORMANCE</span><h2>Dashboard overview</h2><p>Based on verified payment records and current catalogue data.</p></div><button className="button button-dark" onClick={() => setTab('Products')}>ADD / MANAGE PRODUCTS <Plus size={15} /></button></div>
          <div className="admin-stat-grid">{[
            ['Products', dashboardStats.totalProducts],
            ['Registered customers', dashboardStats.totalCustomers],
            ['Orders', dashboardStats.totalOrders],
            ['Paid orders', dashboardStats.totalSales],
            ['Collected revenue', dashboardStats.totalRevenue == null ? null : money(dashboardStats.totalRevenue)],
            ['Pending payments', dashboardStats.pendingOrders],
            ['Delivered orders', dashboardStats.deliveredOrders],
            ['Cancelled orders', dashboardStats.cancelledOrders],
            ['Low-stock products', dashboardStats.lowStockProducts]
          ].map(([label, value]) => <article className="admin-stat-card" key={label}><span>{label}</span><strong>{value == null ? 'N/A' : value}</strong></article>)}</div>
          <p className="admin-data-note">Customer registration, fulfilment statuses, refunds, product costs and expenses are not yet tracked, so related metrics are shown as N/A. Collected revenue is not profit.</p>
          <section className="admin-chart-panel"><div className="admin-section-heading"><div><h3>Paid sales</h3><p>Successful payments only · INR</p></div><div className="admin-chart-tabs">{[['daily', 'Daily'], ['weekly', 'Weekly'], ['monthly', 'Monthly']].map(([value, label]) => <button className={chartRange === value ? 'active' : ''} key={value} onClick={() => setChartRange(value)}>{label}</button>)}</div></div>
            {salesSeries.length ? <div className="admin-chart">{salesSeries.map(item => <div className="admin-chart-column" key={item._id}><span className="admin-chart-value">{money(item.sales)}</span><div className="admin-chart-track"><span style={{ height: `${Math.max((Number(item.sales) / maxSales) * 100, 3)}%` }} /></div><small>{item._id}</small></div>)}</div> : <p className="admin-empty-note">No verified sales in this period.</p>}
          </section>
          <div className="admin-dashboard-grid">
            <section className="admin-dashboard-panel"><div className="admin-section-heading"><div><h3>Recent orders</h3><p>Latest checkout activity</p></div><button onClick={() => setTab('Orders')}>VIEW ALL</button></div>{dashboard?.recentOrders?.length ? dashboard.recentOrders.map(order => <div className="admin-row" key={order._id}><span><strong>#{String(order._id).slice(-7)} · {order.customer?.name || 'Guest'}</strong><small>{order.customer?.email} · {new Date(order.createdAt).toLocaleDateString()}</small></span><span><strong>{money(order.amount)}</strong><small>Payment: {order.paymentStatus || 'unknown'}</small></span></div>) : <p className="admin-empty-note">No orders found.</p>}</section>
            <section className="admin-dashboard-panel"><div className="admin-section-heading"><div><h3>Best-selling products</h3><p>Paid quantities sold</p></div></div>{dashboard?.bestSelling?.length ? dashboard.bestSelling.map(product => <div className="admin-row" key={product._id}><span><strong>{product.name}</strong><small>{product.quantity} units sold</small></span><strong>{money(product.revenue)}</strong></div>) : <p className="admin-empty-note">No paid product sales found.</p>}</section>
            <section className="admin-dashboard-panel"><div className="admin-section-heading"><div><h3>Low-stock alert</h3><p>Active products with 5 or fewer units</p></div><button onClick={() => setTab('Products')}>MANAGE</button></div>{dashboard?.lowStock?.length ? dashboard.lowStock.map(product => <div className="admin-row" key={product._id}><span><strong>{product.name}</strong><small>{product.category} · {product.slug}</small></span><strong>{product.stock} left</strong></div>) : <p className="admin-empty-note">No low-stock products.</p>}</section>
          </div>
        </div>}
        {tab === 'Products' && <div className="admin-content"><form className="admin-product-form" onSubmit={addProduct}><h2>Add a product</h2>{[['name', 'Product name'], ['slug', 'Unique slug'], ['price', 'Price in INR'], ['stock', 'Stock quantity'], ['image', 'Image URL'], ['sizes', 'Sizes (comma separated)']].map(([key, label]) => <label key={key}>{label}<input required={['name', 'slug', 'price'].includes(key)} value={draft[key]} onChange={event => setDraft(current => ({ ...current, [key]: event.target.value }))} /></label>)}<label>Category<select value={draft.category} onChange={event => setDraft(current => ({ ...current, category: event.target.value }))}><option>UNISEX</option><option>MEN</option><option>WOMEN</option></select></label><button className="button button-dark">ADD PRODUCT <Plus size={15} /></button></form><div className="admin-list"><h2>Catalogue ({products.length})</h2>{products.map(product => <div className="admin-row" key={product._id}><span><strong>{product.name}</strong><small>{product.slug} · {money(product.price)} · stock {product.stock}</small></span><button onClick={() => removeProduct(product._id)}>DELETE</button></div>)}</div></div>}
        {tab === 'Orders' && <div className="admin-list"><h2>Recent orders ({orders.length})</h2>{orders.length ? orders.map(order => {
          const paymentStatus = order.paymentStatus || (order.status === 'paid' ? 'paid' : 'pending');
          return <div className="admin-row" key={order._id}><span><strong>#{String(order._id).slice(-7)} · {order.customer?.name}</strong><small>{order.customer?.phone} · {order.customer?.city} · {new Date(order.createdAt).toLocaleString()}</small></span><span><strong>{money(order.amount)}</strong><small>Order: {order.status} · Payment: {paymentStatus}</small>{order.paymentId && <small>Payment ID: {order.paymentId}</small>}</span></div>;
        }) : <p>No orders found yet.</p>}</div>}
      </>}
  </main>;
}

function csvCell(value) {
  const text = String(value ?? '');
  return `"${text.replace(/"/g, '""')}"`;
}

function parseCsvRows(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (quoted && character === '"' && text[index + 1] === '"') {
      cell += '"';
      index += 1;
    } else if (character === '"') {
      quoted = !quoted;
    } else if (!quoted && character === ',') {
      row.push(cell);
      cell = '';
    } else if (!quoted && (character === '\n' || character === '\r')) {
      if (character === '\r' && text[index + 1] === '\n') index += 1;
      row.push(cell);
      if (row.some(value => value.trim())) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += character;
    }
  }
  if (quoted) throw new Error('The CSV file contains an unclosed quoted field.');
  row.push(cell);
  if (row.some(value => value.trim())) rows.push(row);
  return rows;
}

function AdminPage() {
  const [token, setToken] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [tab, setTab] = useState('Overview');
  const [products, setProducts] = useState([]);
  const [orders, setOrders] = useState([]);
  const [dashboard, setDashboard] = useState(null);
  const [chartRange, setChartRange] = useState('daily');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sort, setSort] = useState('newest');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [draft, setDraft] = useState(null);
  const [editingId, setEditingId] = useState('');
  const [adjustingId, setAdjustingId] = useState('');
  const [adjustment, setAdjustment] = useState('');
  const [adjustmentReason, setAdjustmentReason] = useState('');
  const [history, setHistory] = useState({});
  const pageSize = 10;

  async function api(path, options = {}) {
    const response = await fetch(path, {
      ...options,
      headers: {
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...options.headers
      }
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || 'The admin request failed.');
    return data;
  }

  async function login(event) {
    event.preventDefault();
    try {
      const response = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Administrator sign-in failed.');
      setToken(data.token);
      setMessage('Signed in successfully.');
    } catch (error) {
      setMessage(error.message || 'Administrator sign-in failed.');
    }
  }

  useEffect(() => {
    if (!token || tab !== 'Products') return undefined;
    let active = true;
    const params = new URLSearchParams({
      page: String(page),
      pageSize: String(pageSize),
      sort
    });
    if (query.trim()) params.set('q', query.trim());
    if (statusFilter !== 'all') params.set('status', statusFilter);
    api(`/api/admin/products?${params}`)
      .then(data => {
        if (active) {
          setProducts(data.products);
          setTotal(data.total);
        }
      })
      .catch(error => { if (active) setMessage(error.message); });
    return () => { active = false; };
  }, [token, tab, page, query, statusFilter, sort]);

  useEffect(() => {
    if (!token) return undefined;
    let active = true;
    const load = tab === 'Orders'
      ? api('/api/admin/orders').then(data => { if (active) setOrders(data); })
      : tab === 'Overview'
        ? api('/api/admin/dashboard').then(data => { if (active) setDashboard(data); })
        : Promise.resolve();
    load.catch(error => { if (active) setMessage(error.message); });
    return () => { active = false; };
  }, [token, tab]);

  function newDraft() {
    setEditingId('');
    setDraft({ name: '', slug: '', sku: '', description: '', price: '', originalPrice: '', category: 'UNISEX', subcategory: '', stock: '0', images: '', sizes: 'S,M,L,XL', status: 'active', featured: false });
  }

  function editProduct(product) {
    setEditingId(product._id);
    setDraft({
      name: product.name || '',
      slug: product.slug || '',
      sku: product.sku || '',
      description: product.description || '',
      price: String(product.price ?? ''),
      originalPrice: String(product.originalPrice ?? ''),
      category: product.category || 'UNISEX',
      subcategory: product.subcategory || '',
      stock: String(product.stock ?? 0),
      images: (product.images || []).join('\n'),
      sizes: (product.sizes || []).join(','),
      status: product.active === false ? 'draft' : 'active',
      featured: Boolean(product.featured)
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function saveProduct(event) {
    event.preventDefault();
    try {
      const payload = {
        ...draft,
        price: Number(draft.price),
        originalPrice: draft.originalPrice === '' ? Number(draft.price) : Number(draft.originalPrice),
        stock: Number(draft.stock),
        images: draft.images.split(/\r?\n/).map(image => image.trim()).filter(Boolean),
        sizes: draft.sizes.split(',').map(size => size.trim().toUpperCase()).filter(Boolean)
      };
      const data = await api(editingId ? `/api/admin/products/${editingId}` : '/api/admin/products', {
        method: editingId ? 'PATCH' : 'POST',
        body: JSON.stringify(payload)
      });
      setMessage(editingId ? 'Product changes saved.' : 'Product created.');
      setDraft(null);
      setEditingId('');
      setPage(1);
      if (tab !== 'Products') setTab('Products');
      else {
        const params = new URLSearchParams({ page: '1', pageSize: String(pageSize), sort });
        if (query.trim()) params.set('q', query.trim());
        if (statusFilter !== 'all') params.set('status', statusFilter);
        const result = await api(`/api/admin/products?${params}`);
        setProducts(result.products);
        setTotal(result.total);
      }
      if (!data?._id) throw new Error('Product save returned an invalid response.');
    } catch (error) {
      setMessage(error.message || 'Could not save product.');
    }
  }

  async function removeProduct(product) {
    if (!window.confirm(`Delete “${product.name}”? Products referenced by orders cannot be deleted.`)) return;
    try {
      await api(`/api/admin/products/${product._id}`, { method: 'DELETE' });
      setMessage('Product deleted.');
      setProducts(current => current.filter(row => row._id !== product._id));
      setTotal(current => Math.max(0, current - 1));
    } catch (error) {
      setMessage(error.message || 'Could not delete product.');
    }
  }

  async function adjustStock(event, productId) {
    event.preventDefault();
    try {
      const change = Number(adjustment);
      if (!Number.isSafeInteger(change) || change === 0) throw new Error('Enter a non-zero whole-number adjustment.');
      await api(`/api/admin/products/${productId}/stock`, {
        method: 'POST',
        body: JSON.stringify({ change, reason: adjustmentReason })
      });
      setMessage('Stock adjustment recorded.');
      setAdjustingId('');
      setAdjustment('');
      setAdjustmentReason('');
      const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize), sort });
      if (query.trim()) params.set('q', query.trim());
      if (statusFilter !== 'all') params.set('status', statusFilter);
      const data = await api(`/api/admin/products?${params}`);
      setProducts(data.products);
      setTotal(data.total);
    } catch (error) {
      setMessage(error.message || 'Could not adjust stock.');
    }
  }

  async function toggleHistory(productId) {
    if (history[productId]) {
      setHistory(current => ({ ...current, [productId]: null }));
      return;
    }
    try {
      const rows = await api(`/api/admin/products/${productId}/inventory-history`);
      setHistory(current => ({ ...current, [productId]: rows }));
    } catch (error) {
      setMessage(error.message || 'Could not load inventory history.');
    }
  }

  async function exportCsv() {
    try {
      const params = new URLSearchParams({ sort });
      if (query.trim()) params.set('q', query.trim());
      if (statusFilter !== 'all') params.set('status', statusFilter);
      const rows = await api(`/api/admin/products?${params}`);
      const fields = ['name', 'slug', 'sku', 'description', 'price', 'originalPrice', 'category', 'subcategory', 'stock', 'images', 'sizes', 'status', 'featured'];
      const csv = [fields.join(','), ...rows.map(product => fields.map(field => csvCell(
        field === 'images' ? (product.images || []).join('|') :
          field === 'sizes' ? (product.sizes || []).join('|') :
            field === 'status' ? (product.active === false ? 'draft' : 'active') : product[field]
      )).join(','))].join('\r\n');
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'Vimora-products.csv';
      link.click();
      URL.revokeObjectURL(url);
      setMessage('Product CSV exported.');
    } catch (error) {
      setMessage(error.message || 'Could not export products.');
    }
  }

  async function importCsv(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      if (file.size > 2 * 1024 * 1024) throw new Error('CSV files must be 2 MB or smaller.');
      const rows = parseCsvRows(await file.text());
      const headers = rows.shift()?.map(value => value.trim().toLowerCase()) || [];
      const required = ['name', 'slug', 'price'];
      if (!required.every(field => headers.includes(field))) throw new Error('CSV must include name, slug and price columns.');
      const imported = rows.map(row => Object.fromEntries(headers.map((header, index) => [header, row[index] || ''])))
        .map(row => ({
          ...row,
          price: Number(row.price),
          originalPrice: row.originalprice ? Number(row.originalprice) : Number(row.price),
          stock: row.stock ? Number(row.stock) : 0,
          images: row.images ? row.images.split('|').map(value => value.trim()).filter(Boolean) : [],
          sizes: row.sizes ? row.sizes.split('|').map(value => value.trim().toUpperCase()).filter(Boolean) : [],
          status: row.status === 'draft' ? 'draft' : 'active',
          featured: ['true', '1', 'yes'].includes(String(row.featured).toLowerCase())
        }));
      const result = await api('/api/admin/products/import', { method: 'POST', body: JSON.stringify({ products: imported }) });
      setMessage(`CSV import complete: ${result.created} created, ${result.skipped} existing products left unchanged.`);
      setPage(1);
      setQuery('');
      const params = new URLSearchParams({ page: '1', pageSize: String(pageSize), sort });
      if (statusFilter !== 'all') params.set('status', statusFilter);
      const refreshed = await api(`/api/admin/products?${params}`);
      setProducts(refreshed.products);
      setTotal(refreshed.total);
    } catch (error) {
      setMessage(error.message || 'Could not import the product CSV.');
    }
  }

  const dashboardStats = dashboard?.stats || {};
  const salesSeries = dashboard?.sales?.[chartRange] || [];
  const maxSales = Math.max(...salesSeries.map(item => Number(item.sales) || 0), 1);
  const imagePreview = draft?.images.split(/\r?\n/).map(image => image.trim()).filter(Boolean) || [];

  return <main className="admin-page content-width">
    <span className="eyebrow">Vimora / CONTROL CENTRE</span><h1>ADMIN DASHBOARD</h1>
    {!token ? <form className="admin-login" onSubmit={login}>
      <h2>Administrator sign in</h2>
      <label>Email<input type="email" autoComplete="username" value={email} onChange={event => setEmail(event.target.value)} required /></label>
      <label>Password<input type="password" autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} required /></label>
      <button className="button button-dark full-button">SIGN IN <ArrowRight size={16} /></button>
      <p className="fine-print">Use the private credentials configured in server/.env. Never share the administrator password.</p>
      {message && <p role="status">{message}</p>}
    </form> : <>
      <div className="admin-tabs">{['Overview', 'Products', 'Orders'].map(item => <button className={tab === item ? 'active' : ''} key={item} onClick={() => setTab(item)}>{item}</button>)}<button onClick={() => { setToken(''); setMessage('Signed out.'); }}>SIGN OUT</button></div>
      {message && <p className="admin-message" role="status">{message}</p>}
      {tab === 'Overview' && <section className="admin-overview">
        <div className="admin-overview-heading"><div><span className="eyebrow">STORE PERFORMANCE</span><h2>Dashboard overview</h2><p>Verified payment and catalogue data.</p></div><button className="button button-dark" onClick={() => { newDraft(); setTab('Products'); }}>ADD PRODUCT <Plus size={15} /></button></div>
        <div className="admin-stat-grid">{[
          ['Products', dashboardStats.totalProducts], ['Registered customers', dashboardStats.totalCustomers],
          ['Orders', dashboardStats.totalOrders], ['Paid orders', dashboardStats.totalSales],
          ['Collected revenue', dashboardStats.totalRevenue == null ? null : money(dashboardStats.totalRevenue)],
          ['Pending payments', dashboardStats.pendingOrders], ['Low-stock products', dashboardStats.lowStockProducts]
        ].map(([label, value]) => <article className="admin-stat-card" key={label}><span>{label}</span><strong>{value == null ? 'N/A' : value}</strong></article>)}</div>
        <p className="admin-data-note">Customer accounts, fulfilment statuses, refunds, product costs and expenses are not tracked. Collected revenue is not profit.</p>
        <section className="admin-chart-panel"><div className="admin-section-heading"><div><h3>Paid sales</h3><p>Successful payments only · INR</p></div><div className="admin-chart-tabs">{[['daily', 'Daily'], ['weekly', 'Weekly'], ['monthly', 'Monthly']].map(([value, label]) => <button className={chartRange === value ? 'active' : ''} key={value} onClick={() => setChartRange(value)}>{label}</button>)}</div></div>
          {salesSeries.length ? <div className="admin-chart">{salesSeries.map(item => <div className="admin-chart-column" key={item._id}><span className="admin-chart-value">{money(item.sales)}</span><div className="admin-chart-track"><span style={{ height: `${Math.max((Number(item.sales) / maxSales) * 100, 3)}%` }} /></div><small>{item._id}</small></div>)}</div> : <p className="admin-empty-note">No verified sales in this period.</p>}
        </section>
      </section>}
      {tab === 'Products' && <section className="admin-products">
        <div className="admin-products-toolbar">
          <label>Search products<input value={query} onChange={event => { setPage(1); setQuery(event.target.value); }} placeholder="Name, SKU, category or slug" /></label>
          <label>Status<select value={statusFilter} onChange={event => { setPage(1); setStatusFilter(event.target.value); }}><option value="all">All statuses</option><option value="active">Active</option><option value="draft">Draft</option></select></label>
          <label>Sort<select value={sort} onChange={event => { setPage(1); setSort(event.target.value); }}><option value="newest">Newest</option><option value="oldest">Oldest</option><option value="name-asc">Name</option><option value="price-asc">Price: low to high</option><option value="price-desc">Price: high to low</option><option value="stock-asc">Stock: low to high</option><option value="stock-desc">Stock: high to low</option></select></label>
          <button className="button button-outline" onClick={exportCsv}>EXPORT CSV</button>
          <label className="button button-outline admin-import-button">IMPORT CSV<input type="file" accept=".csv,text/csv" onChange={importCsv} /></label>
          <button className="button button-dark" onClick={newDraft}>ADD PRODUCT <Plus size={15} /></button>
        </div>
        {draft && <form className="admin-product-form admin-product-form-wide" onSubmit={saveProduct}>
          <div className="admin-form-heading"><h2>{editingId ? 'Edit product' : 'Create product'}</h2><button type="button" className="text-button" onClick={() => { setDraft(null); setEditingId(''); }}>CANCEL <X size={14} /></button></div>
          <div className="admin-product-fields">
            {[['name', 'Product name'], ['slug', 'Product URL slug'], ['sku', 'SKU'], ['category', 'Category'], ['subcategory', 'Subcategory'], ['price', 'Selling price (INR)'], ['originalPrice', 'Original price / MRP (INR)'], ['stock', 'Total stock']].map(([key, label]) => <label key={key}>{label}<input required={['name', 'slug', 'category', 'price'].includes(key)} type={['price', 'originalPrice', 'stock'].includes(key) ? 'number' : 'text'} min={['price', 'originalPrice'].includes(key) ? '0.01' : key === 'stock' ? '0' : undefined} step={['price', 'originalPrice'].includes(key) ? '0.01' : key === 'stock' ? '1' : undefined} value={draft[key]} onChange={event => setDraft(current => ({ ...current, [key]: event.target.value }))} /></label>)}
            <label>Description<textarea value={draft.description} onChange={event => setDraft(current => ({ ...current, description: event.target.value }))} rows="3" /></label>
            <label>Image URLs (one per line)<textarea value={draft.images} onChange={event => setDraft(current => ({ ...current, images: event.target.value }))} rows="3" placeholder="https://..." /></label>
            <label>Sizes (comma separated)<input value={draft.sizes} onChange={event => setDraft(current => ({ ...current, sizes: event.target.value }))} placeholder="XS,S,M,L,XL,XXL" /></label>
            <label>Status<select value={draft.status} onChange={event => setDraft(current => ({ ...current, status: event.target.value }))}><option value="active">Active</option><option value="draft">Draft</option></select></label>
            <label className="admin-check-field"><input type="checkbox" checked={draft.featured} onChange={event => setDraft(current => ({ ...current, featured: event.target.checked }))} /> Featured product</label>
          </div>
          {draft.price && draft.originalPrice && Number(draft.originalPrice) >= Number(draft.price) && <p className="admin-discount-preview">{Math.round((1 - Number(draft.price) / Number(draft.originalPrice)) * 100)}% discount · selling price {money(draft.price)}</p>}
          {imagePreview.length > 0 && <div className="admin-image-previews">{imagePreview.map((image, index) => <img key={`${image}-${index}`} src={image} alt={`Product preview ${index + 1}`} onError={event => { event.currentTarget.hidden = true; }} />)}</div>}
          <button className="button button-dark">{editingId ? 'SAVE CHANGES' : 'CREATE PRODUCT'} <Check size={15} /></button>
        </form>}
        <div className="admin-list"><h2>Catalogue ({total})</h2>
          {products.map(product => <div className="admin-product-entry" key={product._id}>
            <div className="admin-row">
              <span><strong>{product.name} {product.featured && <small className="admin-featured-label">FEATURED</small>}</strong><small>{product.sku || 'No SKU'} · {product.category}{product.subcategory ? ` / ${product.subcategory}` : ''} · {money(product.price)}{product.originalPrice > product.price ? ` · ${Math.round((1 - product.price / product.originalPrice) * 100)}% off` : ''}</small><small>{product.active === false ? 'Draft' : 'Active'} · stock {product.stock} · sizes {(product.sizes || []).join(', ')}</small></span>
              <div className="admin-product-actions"><button onClick={() => editProduct(product)}>EDIT</button><button onClick={() => { setAdjustingId(adjustingId === product._id ? '' : product._id); setAdjustment(''); }}>ADJUST STOCK</button><button onClick={() => toggleHistory(product._id)}>HISTORY</button><button onClick={() => removeProduct(product)}>DELETE</button></div>
            </div>
            {adjustingId === product._id && <form className="admin-stock-adjustment" onSubmit={event => adjustStock(event, product._id)}><label>Change (+ / −)<input type="number" step="1" value={adjustment} onChange={event => setAdjustment(event.target.value)} required /></label><label>Reason<input value={adjustmentReason} onChange={event => setAdjustmentReason(event.target.value)} maxLength="240" required /></label><button className="button button-dark">RECORD ADJUSTMENT</button></form>}
            {history[product._id] && <div className="admin-history"><strong>Inventory history</strong>{history[product._id].length ? history[product._id].map(entry => <small key={entry._id}>{new Date(entry.createdAt).toLocaleString()} · {entry.change > 0 ? '+' : ''}{entry.change} ({entry.previousStock} → {entry.newStock}) · {entry.reason} · {entry.adminEmail}</small>) : <small>No stock adjustments recorded.</small>}</div>}
          </div>)}
          {!products.length && <p className="admin-empty-note">No products match these filters.</p>}
          <div className="admin-pagination"><span>Page {page} of {Math.max(1, Math.ceil(total / pageSize))}</span><button disabled={page <= 1} onClick={() => setPage(current => current - 1)}>PREVIOUS</button><button disabled={page >= Math.ceil(total / pageSize)} onClick={() => setPage(current => current + 1)}>NEXT</button></div>
        </div>
      </section>}
      {tab === 'Orders' && <div className="admin-list"><h2>Recent orders ({orders.length})</h2>{orders.length ? orders.map(order => <div className="admin-row" key={order._id}><span><strong>#{String(order._id).slice(-7)} · {order.customer?.name || 'Guest'}</strong><small>{order.customer?.email} · {order.customer?.phone} · {order.customer?.city} · {new Date(order.createdAt).toLocaleString()}</small></span><span><strong>{money(order.amount)}</strong><small>Order: {order.status} · Payment: {order.paymentStatus || 'unknown'}</small>{order.paymentId && <small>Payment ID: {order.paymentId}</small>}</span></div>) : <p className="admin-empty-note">No orders found.</p>}</div>}
    </>}
  </main>;
}

createRoot(document.getElementById('root')).render(<App />);
