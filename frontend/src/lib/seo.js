import { catalogOptions, isCatalogPath, productUrl } from "./catalog.js";

export const campaignImage = "/images/d2-streetwear.jpg";
const baseDescription = "Explore D2 clothing and accessories. Shop relaxed silhouettes, everyday layers and versatile wardrobe pieces.";
const schemaContext = "https://schema.org";

export function getMetadata(location, { product, catalog, notFound, origin }) {
  const url = new URL(location, origin);
  const path = url.pathname;
  const options = catalogOptions(path, url.searchParams);
  let title = "D2 Clothing | Everyday layers and wardrobe essentials";
  let description = baseDescription;
  let image = new URL(campaignImage, origin).href;
  let canonical = new URL(path, origin).href;
  let schema;
  const catalogPage = isCatalogPath(path);
  const indexable = !notFound && (path === "/" || product || (
    catalogPage && catalog?.total > 0 && !options.query && !options.size && !options.inStock && options.sort === "featured"
  ));

  if (product) {
    canonical = new URL(productUrl(product), origin).href;
    title = `${product.name} | D2 Clothing`;
    description = (product.description || "").replace(/\s+/g, " ").trim().slice(0, 160) || baseDescription;
    const absoluteImageUrl = (url) => url.startsWith("/") ? new URL(url, origin).href : url;
    image = product.image ? absoluteImageUrl(product.image) : image;
    schema = {
      "@context": schemaContext,
      "@type": "Product",
      name: product.name,
      description: product.description || description,
      image: product.gallery?.map(absoluteImageUrl),
      category: product.category,
      sku: product.variants.length === 1 ? product.variants[0].sku || undefined : undefined,
      brand: { "@type": "Brand", name: "D2" },
      offers: {
        "@type": "Offer",
        url: canonical,
        priceCurrency: "INR",
        price: product.price,
        itemCondition: `${schemaContext}/NewCondition`,
        availability: `${schemaContext}/${product.variants.some(({ stock }) => stock > 0) ? "InStock" : "OutOfStock"}`,
      },
    };
  } else if (catalogPage) {
    title = `${options.query ? "Search" : options.category ? `${options.category} collection` : "Shop all clothing"}${options.page > 1 ? ` · Page ${options.page}` : ""} | D2`;
    description = options.category ? `Explore the ${options.category.toLowerCase()} collection at D2. Discover considered everyday pieces and find your fit.` : baseDescription;
    if (options.page > 1) canonical += `?page=${options.page}`;
  } else if (path === "/") {
    schema = { "@context": schemaContext, "@type": "OnlineStore", name: "D2", url: canonical, description, image };
  } else {
    const label = notFound ? "Page not found" : path === "/account" ? "Your account" : path === "/checkout" ? "Checkout" : "Track an order";
    title = `${label} | D2`;
  }

  return { title, description, image, canonical, schema, type: product ? "product" : "website", robots: indexable ? "index, follow" : "noindex, follow" };
}
