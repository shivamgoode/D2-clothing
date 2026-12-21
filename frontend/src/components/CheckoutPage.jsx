import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowUpRight, Check, CircleAlert, LockKeyhole, QrCode, ShoppingBag, Trash2 } from "lucide-react";
import { cancelStripeOrderPayment, createStoreOrder, loadStripeOrderPayment } from "../api/storeApi";

async function hashCheckout(payload) {
  const bytes = await window.crypto.subtle.digest("SHA-256", new TextEncoder().encode(payload));
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

const money = (amount) => `₹${amount.toLocaleString("en-IN")}`;

export default function CheckoutPage({ customer, items, shippingFee = 0, stripeEnabled = false, stripeUpiEnabled = false, expressCheckout = false, onRemoveItem, onBack, onContinueShopping, onCompleteOrder, onOrderPlaced }) {
  const [order, setOrder] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("cod");
  const returnHandled = useRef(false);
  const activeRequest = useRef(false);
  const checkoutKey = "d2-checkout-request";
  const subtotal = items.reduce((sum, item) => sum + item.product.price * item.quantity, 0);
  const total = subtotal + shippingFee;
  const paymentReturn = new URLSearchParams(window.location.search).has("payment");
  const hasUnavailableItems = items.some(({ product, size, color, quantity }) => {
    const stock = product.variants.find((variant) => variant.size === size && variant.color === color)?.stock || 0;
    return quantity > stock;
  });
  const isStripePayment = paymentMethod === "stripe" || paymentMethod === "stripe_upi";
  const selectedPaymentEnabled = paymentMethod === "stripe" ? stripeEnabled : paymentMethod === "stripe_upi" ? stripeUpiEnabled : true;

  useEffect(() => {
    if (returnHandled.current) return;
    const params = new URLSearchParams(window.location.search);
    const paymentState = params.get("payment");
    const orderId = params.get("order_id");
    if (!paymentState || !orderId) return;
    returnHandled.current = true;
    setBusy(true);

    const finish = (paymentOrder) => {
      let saved;
      try { saved = JSON.parse(window.sessionStorage.getItem(`d2-payment-${orderId}`)); } catch { saved = null; }
      if (paymentOrder.paymentStatus === "paid") {
        setOrder({ ...paymentOrder, customer });
        if (saved) onCompleteOrder(saved.items, saved.express);
        window.sessionStorage.removeItem(`d2-payment-${orderId}`);
        window.sessionStorage.removeItem(checkoutKey);
      } else {
        if (paymentOrder.paymentStatus === "failed") {
          window.sessionStorage.removeItem(checkoutKey);
          window.sessionStorage.removeItem(`d2-payment-${orderId}`);
          window.location.replace(saved?.express ? "/checkout?step=buy-now" : "/checkout?step=delivery");
          return;
        }
        setError("Payment confirmation is pending. Check your order in your account before trying again.");
      }
    };

    const checkPayment = paymentState === "success"
      ? loadStripeOrderPayment(orderId)
      : cancelStripeOrderPayment(orderId);
    checkPayment.then(finish).catch((paymentError) => setError(paymentError.message)).finally(() => setBusy(false));
  }, [customer, onCompleteOrder]);

  async function submitOrder(event) {
    event.preventDefault();
    if (activeRequest.current || paymentReturn || hasUnavailableItems) return;
    activeRequest.current = true;
    setBusy(true);
    setError("");
    const form = new FormData(event.currentTarget);
    const orderPayload = {
      paymentMethod,
      expectedTotal: Number(total.toFixed(2)),
      shippingAddress: {
        address: form.get("address"),
        apartment: form.get("apartment"),
        city: form.get("city"),
        state: form.get("state"),
        postalCode: form.get("postalCode"),
        country: "India",
      },
      items: items.map((item) => ({ productId: item.product.id, size: item.size, color: item.color, quantity: item.quantity })),
    };
    try {
      const signature = JSON.stringify(orderPayload);
      const previous = window.sessionStorage.getItem(checkoutKey);
      const previousKey = previous?.slice(0, 36);
      const cachedSignature = previous?.slice(37);
      const digest = await hashCheckout(signature);
      const key = cachedSignature === digest ? previousKey : window.crypto.randomUUID();
      window.sessionStorage.setItem(checkoutKey, `${key}:${digest}`);
      const result = await createStoreOrder(orderPayload, key);
      if (isStripePayment && result.order.paymentStatus !== "paid") {
        if (!result.checkoutUrl) throw new Error("Online checkout is temporarily unavailable. Please try again.");
        window.sessionStorage.setItem(`d2-payment-${result.order.id}`, JSON.stringify({ items, express: expressCheckout }));
        window.location.assign(result.checkoutUrl);
        return;
      }
      setOrder({ ...result.order, customer });
      window.sessionStorage.removeItem(checkoutKey);
      onCompleteOrder(items, expressCheckout);
    } catch (submitError) {
      if ([400, 409].includes(submitError.status)) window.sessionStorage.removeItem(checkoutKey);
      setError(submitError.message);
    } finally {
      activeRequest.current = false;
      setBusy(false);
    }
  }

  return (
    <section className="checkout-page">
      <div className="container checkout-container">
        <button className="back-to-shop" onClick={onBack}><ArrowLeft size={16} /> Back to your bag</button>
        <div className="checkout-heading"><p className="eyebrow">D2 CHECKOUT</p><h1>Almost yours.</h1><p>Review your pieces and add your delivery details.</p></div>

        {order ? (
          <div className="order-confirmation"><span><Check size={22} /></span><p className="eyebrow">{["stripe", "stripe_upi"].includes(order.paymentMethod) ? "PAYMENT RECEIVED" : "ORDER RECEIVED"}</p><h2>Thank you, {order.customer.firstName}.</h2><p>{["stripe", "stripe_upi"].includes(order.paymentMethod) ? "Your Stripe payment is confirmed for order " : "Your cash on delivery order "}<strong>{order.orderNumber}</strong>{["stripe", "stripe_upi"].includes(order.paymentMethod) ? ". We’ll prepare it for fulfilment." : " is confirmed. Pay when it arrives."}</p><div className="confirmation-summary"><span>{order.paymentMethod === "stripe_upi" ? "Paid by UPI" : order.paymentMethod === "stripe" ? "Paid online" : "Pay on delivery"}</span><strong>{money(order.total)}</strong></div><button className="button button-dark" onClick={() => onOrderPlaced(order.orderNumber, order.customer.email)}>Track this order <ArrowUpRight size={16} /></button><button className="confirmation-continue" onClick={onContinueShopping}>Continue shopping</button></div>
        ) : !items.length ? (
          <div className="empty-checkout"><ShoppingBag size={25} /><h2>Your bag is empty</h2><p>Find a piece you love and it will show up here.</p><button className="button button-dark" onClick={onContinueShopping}>Continue shopping <ArrowUpRight size={16} /></button></div>
        ) : (
          <div className="checkout-grid">
            <form className="checkout-form" onSubmit={submitOrder}>
              {error && <p className="checkout-error"><CircleAlert size={15} /> {error}</p>}
              <section className="checkout-form-section"><h2>Contact</h2><div className="checkout-customer-summary"><strong>{customer.firstName} {customer.lastName}</strong><span>{customer.email}</span><span>{customer.phone}</span></div></section>
              <section className="checkout-form-section"><h2>Delivery address</h2><label>Address<input name="address" autoComplete="street-address" placeholder="House number and street" required /></label><label>Apartment, suite, etc. <span>(optional)</span><input name="apartment" autoComplete="address-line2" /></label><div className="form-two-col"><label>City<input name="city" autoComplete="address-level2" required /></label><label>PIN code<input name="postalCode" inputMode="numeric" autoComplete="postal-code" pattern="[1-9][0-9]{5}" maxLength={6} required /></label></div><label>State<input name="state" autoComplete="address-level1" required /></label></section>
              <section className="checkout-payment-section"><h2>Payment method</h2>
                <label className={`payment-method-choice ${paymentMethod === "cod" ? "selected" : ""}`}><input type="radio" name="paymentMethod" value="cod" checked={paymentMethod === "cod"} onChange={() => setPaymentMethod("cod")} /><span><strong>Cash on delivery</strong><small>Pay in cash when your order arrives.</small></span></label>
                <label className={`payment-method-choice ${paymentMethod === "stripe" ? "selected" : ""} ${!stripeEnabled ? "unavailable" : ""}`}><input type="radio" name="paymentMethod" value="stripe" checked={paymentMethod === "stripe"} onChange={() => setPaymentMethod("stripe")} disabled={!stripeEnabled} /><span><strong>Pay online with Stripe</strong><small>{stripeEnabled ? "Secure checkout with your card." : "Online payment is not configured yet."}</small></span><LockKeyhole size={16} /></label>
                <label className={`payment-method-choice ${paymentMethod === "stripe_upi" ? "selected" : ""} ${!stripeUpiEnabled ? "unavailable" : ""}`}><input type="radio" name="paymentMethod" value="stripe_upi" checked={paymentMethod === "stripe_upi"} onChange={() => setPaymentMethod("stripe_upi")} disabled={!stripeUpiEnabled} /><span><strong>Scan QR and pay with UPI</strong><small>{stripeUpiEnabled ? "Stripe shows a UPI QR code on desktop, or opens your UPI app on mobile." : "UPI QR isn't enabled for this Stripe account. Choose card or cash on delivery."}</small></span><QrCode size={17} /></label>
              </section>
              {hasUnavailableItems && !paymentReturn && <p role="alert">One or more pieces are unavailable in the requested quantity. Update your bag to continue.</p>}
              <button className="button button-dark checkout-submit" type="submit" disabled={busy || !selectedPaymentEnabled || paymentReturn || hasUnavailableItems}>{busy ? "Please wait…" : paymentMethod === "stripe_upi" ? "Continue to UPI QR payment" : paymentMethod === "stripe" ? "Continue to secure payment" : "Place cash on delivery order"} {!busy && <ArrowUpRight size={16} />}</button>
              <p className="checkout-security"><LockKeyhole size={14} /> Your details are sent securely to D2 for order fulfilment.</p>
            </form>

            <aside className="order-summary"><h2>Your order <span>{items.reduce((sum, item) => sum + item.quantity, 0)} items</span></h2><div className="order-lines">{items.map((item) => <article className="order-line" key={`${item.product.id}-${item.color}-${item.size}`}><div className="order-line-image"><img src={item.product.image} alt="" /><span>{item.quantity}</span></div><div className="order-line-copy"><strong>{item.product.name}</strong><span>{item.color} · {item.size}</span><button className="order-line-remove" type="button" onClick={() => onRemoveItem?.(item)} aria-label={`Remove ${item.product.name}, ${item.color}, size ${item.size} from bag`}><Trash2 size={12} /> Remove</button></div><b>{money(item.product.price * item.quantity)}</b></article>)}</div><div className="order-total-row"><span>Subtotal</span><strong>{money(subtotal)}</strong></div><div className="order-total-row"><span>Shipping</span><span>{shippingFee ? money(shippingFee) : "Free"}</span></div><div className="order-grand-total"><span>Total</span><strong>{money(total)}</strong></div><p>Orders ship within India.</p><button className="checkout-return" onClick={onContinueShopping}><Check size={14} /> Keep exploring D2</button></aside>
          </div>
        )}
      </div>
    </section>
  );
}
