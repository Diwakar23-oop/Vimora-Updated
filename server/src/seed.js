import 'dotenv/config';
import mongoose from 'mongoose';
import Product from './seed-model.js';

const products = [
  { slug: 'v01', name: 'Sculpt Seamless Leggings', sku: 'VEE-LEG-001', category: 'WOMEN', subcategory: 'Leggings', price: 2499, originalPrice: 2999, description: 'Sculpting, squat-proof leggings with a seamless high-rise waistband for strength sessions and everyday movement.', image: 'https://images.unsplash.com/photo-1506629905607-d9a5f8f3d7a5?auto=format&fit=crop&w=900&q=85', sizes: ['XS', 'S', 'M', 'L', 'XL'], stock: 30, featured: true },
  { slug: 'v02', name: 'Core Training Tee', sku: 'VEE-TEE-002', category: 'MEN', subcategory: 'T-Shirts', price: 1499, originalPrice: 1799, description: 'A lightweight training tee with a soft hand feel and an easy athletic fit for warm-ups and daily wear.', image: 'https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=900&q=85', sizes: ['S', 'M', 'L', 'XL', 'XXL'], stock: 30, featured: true },
  { slug: 'v03', name: 'Velocity Sports Bra', sku: 'VEE-BRA-003', category: 'WOMEN', subcategory: 'Sports Bras', price: 1799, originalPrice: 2199, description: 'A supportive racerback sports bra designed for confident movement through studio classes and training days.', image: 'https://images.unsplash.com/photo-1579758629938-03607ccdbaba?auto=format&fit=crop&w=900&q=85', sizes: ['XS', 'S', 'M', 'L'], stock: 20 },
  { slug: 'v04', name: 'Essential Training Shorts', sku: 'VEE-SHT-004', category: 'MEN', subcategory: 'Shorts', price: 1699, originalPrice: 1999, description: 'Versatile training shorts with a comfortable elastic waist and room to move through every rep.', image: 'https://images.unsplash.com/photo-1517836357463-d25dfeac3438?auto=format&fit=crop&w=900&q=85', sizes: ['S', 'M', 'L', 'XL'], stock: 24, featured: true },
  { slug: 'v05', name: 'Everyday Performance Hoodie', sku: 'VEE-HOO-005', category: 'UNISEX', subcategory: 'Hoodies', price: 3299, originalPrice: 3799, description: 'A soft, mid-weight layer made for cool-downs, commute days and everything in between.', image: 'https://images.unsplash.com/photo-1556821840-3a63f95609a7?auto=format&fit=crop&w=900&q=85', sizes: ['S', 'M', 'L', 'XL'], stock: 15 },
  { slug: 'v06', name: 'Motion Racerback Tank', sku: 'VEE-TNK-006', category: 'WOMEN', subcategory: 'Tops', price: 1299, originalPrice: 1599, description: 'A breathable racerback tank with a light, easy fit for training and layering.', image: 'https://images.unsplash.com/photo-1503342217505-b0a15ec3261c?auto=format&fit=crop&w=900&q=85', sizes: ['XS', 'S', 'M', 'L', 'XL'], stock: 25 },
  { slug: 'v07', name: 'Form Relaxed Joggers', sku: 'VEE-JOG-007', category: 'UNISEX', subcategory: 'Joggers', price: 2799, originalPrice: 3299, description: 'Relaxed-fit joggers with a clean tapered shape for rest days, travel and warm-ups.', image: 'https://images.unsplash.com/photo-1552902865-b72c031ac5ea?auto=format&fit=crop&w=900&q=85', sizes: ['S', 'M', 'L', 'XL'], stock: 18 },
  { slug: 'v08', name: 'Power Training Tee', sku: 'VEE-TEE-008', category: 'MEN', subcategory: 'T-Shirts', price: 1599, originalPrice: 1899, description: 'An everyday performance tee with a clean silhouette and comfortable stretch for active days.', image: 'https://images.unsplash.com/photo-1581655353564-df123a1eb820?auto=format&fit=crop&w=900&q=85', sizes: ['S', 'M', 'L', 'XL', 'XXL'], stock: 28 },
  { slug: 'tempo-running-shorts', name: 'Tempo Running Shorts', sku: 'VEE-SHT-009', category: 'WOMEN', subcategory: 'Shorts', price: 1899, originalPrice: 2299, description: 'Lightweight running shorts with a smooth waistband and a comfortable inner layer for road and treadmill sessions.', image: 'https://images.unsplash.com/photo-1506629905607-d9a5f8f3d7a5?auto=format&fit=crop&w=900&q=85', sizes: ['XS', 'S', 'M', 'L', 'XL'], stock: 22, featured: true },
  { slug: 'studio-flare-leggings', name: 'Studio Flare Leggings', sku: 'VEE-LEG-010', category: 'WOMEN', subcategory: 'Leggings', price: 2699, originalPrice: 3199, description: 'High-rise studio leggings with a soft stretch feel and a subtle flare for yoga, mobility and everyday wear.', image: 'https://images.unsplash.com/photo-1552902865-b72c031ac5ea?auto=format&fit=crop&w=900&q=85', sizes: ['XS', 'S', 'M', 'L', 'XL'], stock: 16 },
  { slug: 'cloud-knit-zip-jacket', name: 'Cloud Knit Zip Jacket', sku: 'VEE-JKT-011', category: 'UNISEX', subcategory: 'Jackets', price: 3899, originalPrice: 4499, description: 'A versatile full-zip layer with a soft knit feel for pre-training warmth and post-session comfort.', image: 'https://images.unsplash.com/photo-1556821840-3a63f95609a7?auto=format&fit=crop&w=900&q=85', sizes: ['S', 'M', 'L', 'XL', 'XXL'], stock: 12, featured: true },
  { slug: 'all-day-training-tights', name: 'All-Day Training Tights', sku: 'VEE-TIG-012', category: 'MEN', subcategory: 'Tights', price: 2199, originalPrice: 2599, description: 'Supportive, flexible training tights designed to layer comfortably under shorts or wear on their own.', image: 'https://images.unsplash.com/photo-1517836357463-d25dfeac3438?auto=format&fit=crop&w=900&q=85', sizes: ['S', 'M', 'L', 'XL', 'XXL'], stock: 14 },
  { slug: 'studio-support-crop', name: 'Studio Support Crop', sku: 'VEE-BRA-013', category: 'WOMEN', subcategory: 'Sports Bras', price: 1999, originalPrice: 2399, description: 'A medium-support crop with a smooth finish and a secure fit for studio training and low-impact movement.', image: 'https://images.unsplash.com/photo-1579758629938-03607ccdbaba?auto=format&fit=crop&w=900&q=85', sizes: ['XS', 'S', 'M', 'L'], stock: 19 },
  { slug: 'everyday-cotton-tank', name: 'Everyday Cotton Tank', sku: 'VEE-TNK-014', category: 'MEN', subcategory: 'Tops', price: 1199, originalPrice: 1499, description: 'A soft, easy-wearing tank for gym sessions, outdoor training and relaxed weekends.', image: 'https://images.unsplash.com/photo-1503342217505-b0a15ec3261c?auto=format&fit=crop&w=900&q=85', sizes: ['S', 'M', 'L', 'XL', 'XXL'], stock: 26 },
  { slug: 'recovery-fleece-pant', name: 'Recovery Fleece Pant', sku: 'VEE-PNT-015', category: 'UNISEX', subcategory: 'Joggers', price: 2999, originalPrice: 3499, description: 'A cosy brushed-fleece pant with a relaxed profile for recovery days and post-training comfort.', image: 'https://images.unsplash.com/photo-1552902865-b72c031ac5ea?auto=format&fit=crop&w=900&q=85', sizes: ['S', 'M', 'L', 'XL', 'XXL'], stock: 13, featured: true }
];

await mongoose.connect(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/Vimora');
let inserted = 0;
let enriched = 0;
for (const row of products) {
  const existing = await Product.findOne({ slug: row.slug });
  if (!existing) {
    await Product.create({ ...row, description: row.description, images: [row.image], active: true });
    inserted += 1;
    continue;
  }
  const missingFields = {};
  for (const field of ['sku', 'originalPrice', 'subcategory']) {
    if (existing[field] == null || existing[field] === '') missingFields[field] = row[field];
  }
  if (existing.featured == null) missingFields.featured = Boolean(row.featured);
  if (Object.keys(missingFields).length) {
    await Product.updateOne({ _id: existing._id }, { $set: missingFields });
    enriched += 1;
  }
}
console.log(`Sample catalogue seed complete: ${inserted} inserted, ${enriched} existing products enriched; no products were deleted.`);
await mongoose.disconnect();
