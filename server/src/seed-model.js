import mongoose from 'mongoose';

const ProductSchema = new mongoose.Schema({
  name: { type: String, required: true },
  slug: { type: String, unique: true },
  sku: { type: String, unique: true, sparse: true },
  description: String,
  price: Number,
  originalPrice: Number,
  category: String,
  subcategory: String,
  images: [String],
  sizes: [String],
  stock: { type: Number, default: 0 },
  active: { type: Boolean, default: true },
  featured: { type: Boolean, default: false }
}, { timestamps: true });

export default mongoose.models.Product || mongoose.model('Product', ProductSchema);
