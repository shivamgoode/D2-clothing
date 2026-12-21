import mongoose from "mongoose";
import Product from "../models/Product.js";
import { formatProduct } from "../utils/product.js";

export const publishedProducts = { published: true, archived: { $ne: true } };
const searchableFields = ["name", "category", "tag", "description", "details.material", "colors.name", "variants.sku"];
const sortOrders = {
  featured: { featured: -1, createdAt: -1, _id: -1 },
  newest: { createdAt: -1, _id: -1 },
  "price-asc": { price: 1, _id: 1 },
  "price-desc": { price: -1, _id: -1 },
};

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export async function findCatalog({ category, query, sort, size, inStock, page = 1, limit = 24 } = {}) {
  const filter = { ...publishedProducts };
  if (category) filter.category = category;
  if (query) filter.$and = query.split(/\s+/u).slice(0, 8).map((token) => {
    const expression = { $regex: escapeRegex(token), $options: "i" };
    return { $or: searchableFields.map((field) => ({ [field]: expression })) };
  });
  if (size || inStock) filter.variants = { $elemMatch: { ...(size && { size }), ...(inStock && { stock: { $gt: 0 } }) } };

  const [products, total, sizes] = await Promise.all([
    Product.find(filter).sort(sortOrders[sort] || sortOrders.featured).skip((page - 1) * limit).limit(limit).lean(),
    Product.countDocuments(filter),
    Product.distinct("variants.size", category ? { ...publishedProducts, category } : publishedProducts),
  ]);
  return { products: products.map((product) => formatProduct(product, { publicView: true })), page, pages: Math.ceil(total / limit), total, sizes: sizes.sort() };
}

export async function findPublishedProduct(identifier) {
  const product = await Product.findOne({ ...publishedProducts, slug: identifier }).lean()
    || (mongoose.isObjectIdOrHexString(identifier) ? await Product.findOne({ ...publishedProducts, _id: identifier }).lean() : null);
  return product ? formatProduct(product, { publicView: true }) : null;
}
