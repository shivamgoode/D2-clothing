import { ArrowRight, Minus, Plus, ShoppingBag, Trash2 } from "lucide-react";

const money = (value) => value.toLocaleString("en-IN", { style: "currency", currency: "INR" });

export default function Bag({ items, onQuantity, onRemove }) {
  return (
    <section className="container d2-bag">
      <h1>Your bag</h1>
      {!items.length ? <div className="d2-bag-empty"><ShoppingBag size={32} /><p>Your bag is empty.</p><a href="/shop" className="button d2-primary">Explore D2 <ArrowRight size={16} /></a></div> : (
        <>
          <ul className="d2-bag-list">
            {items.map((item) => {
              const { product, color, size, quantity } = item;
              const stock = product.variants.find((variant) => variant.color === color && variant.size === size)?.stock ?? 0;
              return <li key={JSON.stringify([product.id, color, size])}>
                <img src={product.image} alt="" width="88" height="105" />
                <div><strong>{product.name}</strong><p>{color} / {size}</p>
                  {stock < quantity && <p className="d2-stock-note">{stock ? `Only ${stock} left` : "Currently unavailable"}</p>}
                  <div className="quantity-control">
                    <button type="button" onClick={() => onQuantity(item, quantity - 1)} disabled={quantity <= 1} aria-label={`Reduce quantity of ${product.name}`}><Minus size={14} /></button>
                    <span key={quantity}>{quantity}</span>
                    <button type="button" onClick={() => onQuantity(item, quantity + 1)} disabled={quantity >= Math.min(20, stock)} aria-label={`Increase quantity of ${product.name}`}><Plus size={14} /></button>
                  </div>
                </div>
                <div className="d2-bag-price"><strong>{money(product.price * quantity)}</strong><button type="button" onClick={() => onRemove(item)} aria-label={`Remove ${product.name} from your bag`}><Trash2 size={17} /></button></div>
              </li>;
            })}
          </ul>
          <div className="d2-bag-total"><p>Subtotal <strong>{money(items.reduce((sum, item) => sum + item.product.price * item.quantity, 0))}</strong></p><small>Shipping is calculated at checkout.</small><a href="/checkout?step=delivery" className="button d2-primary">Continue to checkout <ArrowRight size={16} /></a></div>
        </>
      )}
    </section>
  );
}
