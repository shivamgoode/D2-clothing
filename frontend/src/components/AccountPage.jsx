import { useEffect, useState } from "react";
import { ArrowLeft, ArrowUpRight, CircleAlert, LogOut, PackageCheck, UserRound } from "lucide-react";
import { loadCustomerOrders, loginCustomer, requestOrderCancellation, signupCustomer } from "../api/storeApi";

const money = (amount) => `₹${Number(amount).toLocaleString("en-IN")}`;

export default function AccountPage({ customer, onAuthenticated, onSignOut, onTrackOrder, onBack, continueCheckout = false }) {
  const [mode, setMode] = useState("signup");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [orders, setOrders] = useState([]);
  const [ordersLoading, setOrdersLoading] = useState(Boolean(customer));
  const [ordersError, setOrdersError] = useState("");

  useEffect(() => {
    if (!customer) return;
    setOrdersLoading(true);
    loadCustomerOrders().then(setOrders).catch((requestError) => setOrdersError(requestError.message)).finally(() => setOrdersLoading(false));
  }, [customer?.id]);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const form = new FormData(event.currentTarget);
    const values = Object.fromEntries(form.entries());
    try {
      const result = mode === "signup" ? await signupCustomer(values) : await loginCustomer({ email: values.email, password: values.password });
      onAuthenticated(result);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  async function submitCancellation(orderNumber, reason) {
    const cancellationRequest = await requestOrderCancellation(orderNumber, reason);
    setOrders((current) => current.map((order) => order.orderNumber === orderNumber ? { ...order, cancellationRequest } : order));
  }

  if (customer) {
    return <section className="account-page"><div className="container account-container">
      <button className="back-to-shop" onClick={onBack}><ArrowLeft size={16} /> Continue shopping</button>
      <div className="account-welcome"><span className="account-avatar"><UserRound size={22} /></span><div><p className="eyebrow">YOUR D2 ACCOUNT</p><h1>Hello, {customer.firstName}.</h1><p>Your account is ready. Sign in at checkout to keep orders connected to your customer ID.</p></div><button className="account-signout" onClick={onSignOut}><LogOut size={15} /> Sign out</button></div>
      <div className="account-details"><div><small>Customer ID</small><strong>{customer.id}</strong></div><div><small>Email</small><strong>{customer.email}</strong></div><div><small>Phone</small><strong>{customer.phone}</strong></div></div>
      <div className="account-orders"><div className="account-orders-heading"><div><p className="eyebrow">ORDER HISTORY</p><h2>Your orders</h2></div>{continueCheckout && <button className="button button-dark" onClick={onBack}>Continue to checkout <ArrowUpRight size={15} /></button>}</div>
        {ordersError && <p className="account-error"><CircleAlert size={15} />{ordersError}</p>}
        {ordersLoading && <p className="account-empty">Loading your orders…</p>}
        {!ordersLoading && !ordersError && orders.length === 0 && <p className="account-empty">Your orders will appear here after checkout.</p>}
        {!ordersLoading && orders.map((order) => <CustomerOrderRow key={order.orderNumber} order={order} onTrack={() => onTrackOrder(order.orderNumber)} onRequestCancellation={submitCancellation} />)}
      </div>
    </div></section>;
  }

  return <section className="account-page"><div className="container account-auth-container">
    <button className="back-to-shop" onClick={onBack}><ArrowLeft size={16} /> Back to the collection</button>
    <div className="account-auth-card"><span className="account-auth-icon"><UserRound size={20} /></span><p className="eyebrow">D2 MEMBERSHIP</p><h1>{mode === "signup" ? "Create your account." : "Welcome back."}</h1><p className="account-auth-intro">{continueCheckout ? "Sign in or create an account to continue securely to checkout." : "Join D2 to keep your details and orders together."}</p>
      <div className="account-auth-tabs"><button className={mode === "signup" ? "active" : ""} onClick={() => { setMode("signup"); setError(""); }}>Create account</button><button className={mode === "login" ? "active" : ""} onClick={() => { setMode("login"); setError(""); }}>Sign in</button></div>
      <form className="account-auth-form" onSubmit={submit}>
        {mode === "signup" && <div className="form-two-col"><label>First name<input name="firstName" autoComplete="given-name" required /></label><label>Last name<input name="lastName" autoComplete="family-name" required /></label></div>}
        <label>Email address<input type="email" name="email" autoComplete="email" required /></label>
        {mode === "signup" && <label>Phone number<input type="tel" name="phone" autoComplete="tel" placeholder="+91" required /></label>}
        <label>Password<input type="password" name="password" autoComplete={mode === "signup" ? "new-password" : "current-password"} minLength={mode === "signup" ? 8 : undefined} required />{mode === "signup" && <small>Use at least 8 characters.</small>}</label>
        {error && <p className="account-error"><CircleAlert size={15} />{error}</p>}
        <button className="button button-dark account-submit" type="submit" disabled={busy}>{busy ? "Please wait…" : mode === "signup" ? "Create account" : "Sign in"} {!busy && <ArrowUpRight size={16} />}</button>
      </form>
      <small className="account-privacy">Your account gets a unique customer ID. We use it to associate your purchases with you.</small>
    </div>
  </div></section>;
}

function CustomerOrderRow({ order, onTrack, onRequestCancellation }) {
  const [requesting, setRequesting] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const cancellation = order.cancellationRequest || {};
  const canRequest = ["pending", "confirmed", "packed"].includes(order.status)
    && !["pending", "approved"].includes(cancellation.status);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await onRequestCancellation(order.orderNumber, reason);
      setReason("");
      setRequesting(false);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  return <article className="account-order-entry">
    <div className="account-order-row"><div className="account-order-icon"><PackageCheck size={17} /></div><div className="account-order-main"><strong>{order.orderNumber}</strong><small>{new Date(order.createdAt).toLocaleDateString()} · {order.items.length} {order.items.length === 1 ? "item" : "items"} · {order.paymentMethod === "stripe_upi" ? "UPI QR" : order.paymentMethod === "stripe" ? "Stripe" : "Cash on delivery"} ({order.paymentStatus})</small></div><span className={`order-status status-${order.status}`}>{order.status}</span><strong>{money(order.total)}</strong><button className="account-track" onClick={onTrack}>Track <ArrowUpRight size={14} /></button>{canRequest && <button className="account-cancel-request" onClick={() => { setRequesting((value) => !value); setError(""); }}>{requesting ? "Close" : "Request cancellation"}</button>}</div>
    {cancellation.status === "pending" && <div className="account-cancellation-status"><strong>Cancellation requested</strong><span>Requested {cancellation.requestedAt ? new Date(cancellation.requestedAt).toLocaleDateString() : ""}. We’ll update this order after review.</span><small>Reason: {cancellation.reason}</small></div>}
    {cancellation.status === "approved" && <div className="account-cancellation-status approved"><strong>Cancellation approved</strong><span>This order has been cancelled.</span>{cancellation.adminNote && <small>{cancellation.adminNote}</small>}</div>}
    {cancellation.status === "rejected" && <div className="account-cancellation-status rejected"><strong>Cancellation request declined</strong>{cancellation.adminNote && <small>{cancellation.adminNote}</small>}</div>}
    {requesting && <form className="account-cancel-form" onSubmit={submit}><label>Why would you like to cancel?<textarea value={reason} onChange={(event) => setReason(event.target.value)} minLength={3} maxLength={500} required rows={3} /></label>{error && <p className="account-error">{error}</p>}<button className="button button-dark" disabled={busy}>{busy ? "Sending request…" : "Send cancellation request"}</button></form>}
  </article>;
}
