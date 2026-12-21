export const shopCategories = {
  jackets: "Jackets",
  pants: "Pants",
  caps: "Caps",
  perfume: "Perfume",
};

export const categories = {
  ...shopCategories,
  women: "Women",
  men: "Men",
  unisex: "Unisex",
  accessories: "Accessories",
};

export const sorts = {
  featured: "Featured",
  newest: "Newest",
  "price-asc": "Price low to high",
  "price-desc": "Price high to low",
};

export function catalogOptions(path, searchParams) {
  const categorySlug = path.match(/^\/collections\/([a-z]+)$/)?.[1];
  const sort = searchParams.get("sort");
  const page = Number(searchParams.get("page"));
  return {
    category: Object.hasOwn(categories, categorySlug) ? categories[categorySlug] : "",
    query: (searchParams.get("q") || "").trim().slice(0, 100),
    sort: Object.hasOwn(sorts, sort) ? sort : "featured",
    size: (searchParams.get("size") || "").trim().slice(0, 30),
    inStock: searchParams.get("available") === "1",
    page: Number.isInteger(page) && page > 0 ? Math.min(page, 10000) : 1,
  };
}

export function isCatalogPath(path) {
  return path === "/shop" || (path.startsWith("/collections/") && Object.hasOwn(categories, path.slice(13)));
}

export function catalogUrl(path, options = {}) {
  const params = new URLSearchParams();
  if (options.query) params.set("q", options.query);
  if (options.sort && options.sort !== "featured") params.set("sort", options.sort);
  if (options.size) params.set("size", options.size);
  if (options.inStock) params.set("available", "1");
  if (options.page > 1) params.set("page", options.page);
  return params.size ? `${path}?${params}` : path;
}

export const productUrl = (product) => `/product/${encodeURIComponent(product.slug || product.id)}`;
