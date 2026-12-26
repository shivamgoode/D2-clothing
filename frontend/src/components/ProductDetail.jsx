import { useState } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  ChevronDown,
  Minus,
  Plus,
  Ruler,
  ShieldCheck,
  ShoppingBag,
  Truck,
} from "lucide-react";

const priceLabel = (price) => `₹${price.toLocaleString("en-IN")}`;

export default function ProductDetail({ product, onBack, onAddToBag, onBuyNow }) {
  const [activeImage, setActiveImage] = useState(0);
  const [selectedColor, setSelectedColor] = useState(() => product.colors.find((color) => product.variants.some((variant) => variant.color === color.name && variant.stock > 0)) || product.colors[0]);
  const [selectedSize, setSelectedSize] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [notice, setNotice] = useState("");
  const [openDetails, setOpenDetails] = useState("Product details");

  const effectiveSize = product.sizes.length === 1 ? product.sizes[0] : selectedSize;
  const selectedVariant = product.variants.find((variant) => variant.size === effectiveSize && variant.color === selectedColor?.name);
  const selectionIsValid = Boolean(effectiveSize && selectedVariant && selectedVariant.stock > 0);
  const selection = {
    product,
    color: selectedColor?.name,
    size: effectiveSize,
    quantity,
  };

  const handleAddToBag = () => {
    if (!effectiveSize) {
      setNotice("Choose a size to continue.");
      return;
    }
    if (!selectionIsValid || quantity > selectedVariant.stock) {
      setNotice("That size and colour is currently out of stock.");
      return;
    }
    setNotice("");
    onAddToBag(selection);
  };

  const handleBuyNow = () => {
    if (!effectiveSize) {
      setNotice("Choose a size to continue.");
      return;
    }
    if (!selectionIsValid || quantity > selectedVariant.stock) {
      setNotice("That size and colour is currently out of stock.");
      return;
    }
    setNotice("");
    onBuyNow(selection);
  };

  return (
    <section className="product-detail-page">
      <div className="container">
        <button className="back-to-shop" onClick={onBack}><ArrowLeft size={16} /> Back to the collection</button>
        <div className="product-detail-grid">
          <div className="product-gallery">
            <div className="product-main-image">{product.gallery[activeImage] && <img key={activeImage} src={product.gallery[activeImage]} alt={`${product.name} — view ${activeImage + 1}`} />}<span className="product-detail-tag">{product.tag}</span></div>
            <div className="product-thumbnails" aria-label="Product images">
              {product.gallery.map((image, index) => <button key={image} className={activeImage === index ? "product-thumbnail active" : "product-thumbnail"} onClick={() => setActiveImage(index)} aria-label={`View product image ${index + 1}`} aria-pressed={activeImage === index}><img src={image} alt="" /></button>)}
            </div>
          </div>

          <div className="product-detail-copy">
            <div className="product-breadcrumb"><button onClick={onBack}>Shop</button><span>/</span><span>{product.category}</span></div>
            <p className="eyebrow">{product.category} · {product.tag}</p>
            <h1>{product.name}</h1>
            <p className="product-detail-price">{priceLabel(product.price)} <span>INR</span>{product.compareAtPrice > product.price && <del>{priceLabel(product.compareAtPrice)}</del>}</p>
            <p className="product-detail-description">{product.description}</p>

            <div className="variant-block">
              <div className="variant-label"><strong>Colour</strong><span>{selectedColor?.name}</span></div>
              <div className="color-options">
                {product.colors.map((color) => {
                  const hasStock = product.variants.some((variant) => variant.color === color.name && variant.stock > 0);
                  return <button key={color.name} className={selectedColor?.name === color.name ? "color-option selected" : "color-option"} style={{ "--swatch": color.hex }} onClick={() => { setSelectedColor(color); setSelectedSize(""); setQuantity(1); setNotice(""); }} aria-label={`Select ${color.name}${hasStock ? "" : " (sold out)"}`} aria-pressed={selectedColor?.name === color.name} disabled={!hasStock}><span /></button>;
                })}
              </div>
            </div>

            <div className="variant-block">
              <div className="variant-label"><strong>Size</strong><button className="size-guide-button" onClick={() => setOpenDetails(openDetails === "Size guide" ? "" : "Size guide")}><Ruler size={14} /> Size guide</button></div>
              <div className="size-options">
                {product.sizes.map((size) => {
                  const variant = product.variants.find((item) => item.size === size && item.color === selectedColor?.name);
                  const unavailable = !variant || variant.stock < 1;
                  return <button key={size} className={`${selectedSize === size ? "size-option selected" : "size-option"}${unavailable ? " unavailable" : ""}`} onClick={() => { setSelectedSize(size); setQuantity(1); setNotice(""); }} aria-pressed={selectedSize === size} disabled={unavailable}>{size}</button>;
                })}
              </div>
              {openDetails === "Size guide" && <p className="size-guide-note">For the best fit, compare your usual measurements with the garment measurements. Between sizes? Choose the larger size for a more relaxed fit.</p>}
            </div>

            <div className="variant-label quantity-label"><strong>Quantity</strong><div className="quantity-control"><button onClick={() => setQuantity((value) => Math.max(1, value - 1))} aria-label="Reduce quantity"><Minus size={14} /></button><span key={quantity}>{quantity}</span><button onClick={() => setQuantity((value) => Math.min(Math.min(selectedVariant?.stock || 20, 20), value + 1))} disabled={Boolean(selectedVariant && quantity >= Math.min(selectedVariant.stock, 20))} aria-label="Increase quantity"><Plus size={14} /></button></div></div>
            {notice && <p className="product-notice" role="alert">{notice}</p>}
            <div className="product-purchase-actions">
              <button className="button button-lime add-detail-to-bag" onClick={handleAddToBag} disabled={!selectionIsValid}><ShoppingBag size={17} /> Add to bag</button>
              <button className="button button-dark buy-now-button" onClick={handleBuyNow} disabled={!selectionIsValid}>Buy now <ArrowUpRight size={16} /></button>
            </div>
            <div className="product-service-notes"><span><Truck size={16} /> Shipping shown at checkout</span><span><ShieldCheck size={16} /> Order updates available</span></div>

            <div className="product-accordions">
              {[["Product details", `${product.description} ${product.fit}.`], ["Fabric & care", `${product.material}. Follow the garment care label. Wash with similar colours and reshape while damp.`], ["Delivery & returns", "Delivery options and estimated timings are shown during checkout. Contact us if you need help with an order."]].map(([title, content]) => (
                <article className="product-accordion" key={title}>
                  <button onClick={() => setOpenDetails(openDetails === title ? "" : title)} aria-expanded={openDetails === title}>
                    <strong>{title}</strong><ChevronDown size={16} className={openDetails === title ? "accordion-open" : ""} />
                  </button>
                  <div className="disclosure" aria-hidden={openDetails !== title}>
                    <div><p>{content}</p></div>
                  </div>
                </article>
              ))}
            </div>
            <p className="product-assurance"><Check size={14} /> An everyday piece, ready to make your own.</p>
          </div>
        </div>
      </div>
    </section>
  );
}
