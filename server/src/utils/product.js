export function productSlug(name) {
  const base = String(name).normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return base || `item-${Date.now()}`;
}

export function formatProduct(product, { publicView = false } = {}) {
  const item = product.toObject ? product.toObject() : product;
  const images = (item.images || []).map((image) => image.url);
  return {
    id: String(item._id),
    name: item.name,
    slug: item.slug,
    category: item.category,
    price: item.price,
    compareAtPrice: item.compareAtPrice,
    tag: item.tag,
    description: item.description,
    fit: item.details?.fit || "",
    material: item.details?.material || "",
    care: item.details?.care || "",
    image: images[0] || "",
    gallery: images,
    ...(!publicView && { imageAssets: item.images || [], revision: item.__v || 0 }),
    colors: item.colors || [],
    sizes: [...new Set((item.variants || []).map((variant) => variant.size))],
    variants: item.variants || [],
    featured: Boolean(item.featured),
    published: Boolean(item.published),
    archived: Boolean(item.archived),
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}
