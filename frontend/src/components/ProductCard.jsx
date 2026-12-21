import { ArrowUpRight, Plus } from "lucide-react";
import { productUrl } from "../lib/catalog.js";

const formatPrice = (price) => `₹${price.toLocaleString("en-IN")}`;

export default function ProductCard({ product, onAddToBag }) {
  const href = productUrl(product);
  const variant = product.variants.find((item) => item.stock > 0);

  return (
    <article className="product-card">
      <a className="product-image" href={href} aria-label={`View ${product.name}`}>
        <img src={product.image} alt={product.name} width="400" height="500" loading="lazy" />
        {product.tag && <span className="product-tag">{product.tag}</span>}
        <span className="product-view"><ArrowUpRight size={17} /></span>
      </a>
      <div className="product-content">
        <div className="product-meta"><span>{product.category}</span><span>{product.colors.length === 1 ? product.colors[0].name : `${product.colors.length} colours`}</span></div>
        <div className="product-title-row"><h3><a href={href}>{product.name}</a></h3><div><strong>{formatPrice(product.price)}</strong>{product.compareAtPrice > product.price && <del>{formatPrice(product.compareAtPrice)}</del>}</div></div>
        <button className="product-add" type="button" onClick={() => onAddToBag({ product, size: variant.size, color: variant.color, quantity: 1 })} disabled={!variant}><Plus size={15} /> {variant ? `Quick add · ${variant.size}` : "Sold out"}</button>
      </div>
    </article>
  );
}
