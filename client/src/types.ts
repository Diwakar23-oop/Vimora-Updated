export interface Identity {
  id: string;
  name: string;
  email: string;
  verifiedAt: string | null;
  roles: string[];
  permissions: string[];
}

export interface Shared extends Record<string, unknown> {
  auth: Identity | null;
  errors: Record<string, string>;
  flash: string | null;
}

export interface Product {
  id: string;
  _id: string;
  slug: string;
  name: string;
  category: string;
  description?: string;
  subcategory?: string;
  sku?: string;
  price: number;
  originalPrice?: number;
  images: string[];
  sizes: string[];
  stock: number;
  active: boolean;
  featured: boolean;
  soldCount?: number;
  recentSoldCount?: number;
  createdAt: string;
}

export type CartItem = Product & { image: string; size: string; qty: number };

export interface SaleOrder {
  id: string;
  _id: string;
  amount: number | string;
  status: string;
  paymentStatus: string | null;
  paymentId?: string | null;
  stockReview?: boolean;
  fulfilmentStatus?: string;
  trackingReference?: string | null;
  courier?: string | null;
  couponCode?: string | null;
  discountPaise?: number;
  estimatedDelivery?: string | null;
  events?: { stage: string; createdAt: string }[];
  requests?: { kind: string; reason: string; state: string; createdAt: string }[];
  createdAt: string;
  customer?: { name?: string; email?: string; phone?: string; address?: string; city?: string; state?: string; pincode?: string };
  items?: { id?: string; name: string; size: string; qty: number; price?: number; product?: { slug: string; images: string[]; active?: boolean; deletedAt?: string | null } | null }[];
}

export interface Settings {
  registrationEnabled: boolean;
  verificationRequired: boolean;
  announcement?: string | null;
  supportEmail?: string | null;
}

export interface SessionRow {
  id: string;
  createdAt: string;
  expiresAt: string;
  current: boolean;
  user?: { email: string };
}

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayOptions) => RazorpayCheckout;
  }
}

interface RazorpayOptions {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  prefill: { name: string; email: string; contact: string };
  theme: { color: string };
  modal: { ondismiss: () => Promise<void> };
  handler: (result: { razorpay_payment_id: string; razorpay_order_id: string; razorpay_signature: string }) => Promise<void>;
}

interface RazorpayCheckout {
  open(): void;
  on(event: 'payment.failed', handler: (result: { error?: { description?: string } }) => Promise<void>): void;
}
