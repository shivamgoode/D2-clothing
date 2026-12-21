import { useEffect, useState } from "react";
import { ArrowLeft, ArrowUpRight, CircleAlert, PackageCheck, Search, Truck } from "lucide-react";
import { lookupOrder } from "../api/storeApi";

const stages = ["pending", "confirmed", "packed", "shipped", "delivered"];

export default function TrackOrderPage({ orderNumber = "", onBack }) {
  const [number, setNumber] = useState(orderNumber);
  const [order, setOrder] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (orderNumber) trackOrder(orderNumber);
  }, []);

  async function trackOrder(orderId = number) {
    setBusy(true);
    setError("");
    try {
      const result = await lookupOrder(orderId);
      setOrder(result);
    } catch (lookupError) {
      setOrder(null);
      setError(lookupError.message);
    } finally {
      setBusy(false);
    }
  }

  const currentStage = stages.indexOf(order?.status);

  return <section className="track-order-page"><div className="container track-order-container"><button className="back-to-shop" onClick={onBack}><ArrowLeft size={16} /> Back to D2</button><div className="track-heading"><span><PackageCheck size={21} /></span><p className="eyebrow">ORDER UPDATES</p><h1>Track your order.</h1><p>Enter an order number from your D2 account.</p></div><form className="track-form" onSubmit={(event) => { event.preventDefault(); trackOrder(); }}><label>Order number<input value={number} onChange={(event) => setNumber(event.target.value)} placeholder="D2-…" required /></label><button className="button button-dark" disabled={busy}>{busy ? "Looking up…" : "Track order"} {!busy && <Search size={15} />}</button></form>{error && <p className="track-error"><CircleAlert size={15} />{error}</p>}{order && <article className="tracked-order"><div className="tracked-order-top"><div><small>ORDER</small><strong>{order.orderNumber}</strong></div><span className={`order-status status-${order.status}`}>{order.status}</span></div><div className="tracking-progress">{stages.map((stage, index) => <div className={`tracking-stage ${currentStage >= index ? "complete" : ""}`} key={stage}><span>{index + 1}</span><small>{stage}</small></div>)}</div>{order.status === "cancelled" && <p className="tracking-number-note">This order was cancelled. Please contact D2 if you need help.</p>}{order.trackingNumber && <p className="tracking-number-note"><Truck size={15} /> Carrier reference: <strong>{order.trackingNumber}</strong></p>}<div className="tracked-order-items">{order.items.map((item, index) => <div key={`${item.productId}-${index}`}><span>{item.name} · {item.color} / {item.size} × {item.quantity}</span><strong>₹{(item.unitPrice * item.quantity).toLocaleString("en-IN")}</strong></div>)}</div><div className="tracked-order-total"><span>Order total</span><strong>₹{order.total.toLocaleString("en-IN")}</strong></div></article>}</div></section>;
}
