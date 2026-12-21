import mongoose from "mongoose";
import { categories } from "../../../frontend/src/lib/catalog.js";

const imageSchema = new mongoose.Schema({
  url: { type: String, required: true },
  publicId: { type: String, required: true },
}, { _id: false });

const colorSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  hex: { type: String, default: "#b9ae9c", match: /^#[0-9a-fA-F]{6}$/ },
}, { _id: false });

const variantSchema = new mongoose.Schema({
  size: { type: String, required: true, trim: true },
  color: { type: String, required: true, trim: true },
  sku: { type: String, trim: true, default: "" },
  stock: { type: Number, min: 0, default: 0 },
}, { _id: false });

const productSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  slug: { type: String, required: true, unique: true, index: true },
  category: { type: String, required: true, enum: Object.values(categories) },
  price: { type: Number, required: true, min: 0 },
  compareAtPrice: { type: Number, min: 0, default: null },
  tag: { type: String, trim: true, default: "" },
  description: { type: String, required: true, maxlength: 2000 },
  details: {
    material: { type: String, trim: true, default: "" },
    fit: { type: String, trim: true, default: "" },
    care: { type: String, trim: true, default: "" },
  },
  images: { type: [imageSchema], validate: [(images) => images.length > 0, "Add at least one product image"] },
  colors: { type: [colorSchema], default: [] },
  variants: { type: [variantSchema], default: [] },
  published: { type: Boolean, default: false, index: true },
  featured: { type: Boolean, default: false },
  archived: { type: Boolean, default: false, index: true },
}, { timestamps: true, optimisticConcurrency: true });

productSchema.index({ published: 1, featured: -1, createdAt: -1, _id: -1 });
productSchema.index({ published: 1, category: 1, featured: -1, createdAt: -1, _id: -1 });

export default mongoose.model("Product", productSchema);
