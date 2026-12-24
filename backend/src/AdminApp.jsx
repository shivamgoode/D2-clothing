import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDownToLine, ArrowLeft, ArrowUpRight, BookOpen, Boxes, Check, ChevronDown,
  CircleAlert, ClipboardList, ImagePlus, LayoutDashboard, LoaderCircle,
  LogOut, PackagePlus, Pencil, Plus, Search, Shirt, Trash2, Truck, X,
} from "lucide-react";
import { api } from "./api.js";
import ProductInventory, { createInventory } from "./ProductInventory.jsx";
import StoryEditor from "./StoryEditor.jsx";
import { shopCategories } from "../../frontend/src/lib/catalog.js";

const STATUSES = ["pending", "confirmed", "packed", "shipped", "delivered", "cancelled"];
const productCategories = Object.values(shopCategories);
const money = (value = 0) => `₹${Number(value).toLocaleString("en-IN")}`;

function getAdminError(error) {
  return error instanceof Error ? error.message : "Something went wrong. Please try again.";
}

export default function AdminApp() {
  const [token, setToken] = useState(() => sessionStorage.getItem("d2-admin-token") || "");
  const [email, setEmail] = useState(() => sessionStorage.getItem("d2-admin-email") || "");
  const [password, setPassword] = useState("");
  const [section, setSection] = useState("overview");
  const [dashboard, setDashboard] = useState(null);
  const [products, setProducts] = useState([]);
  const [orders, setOrders] = useState([]);
  const [orderPage, setOrderPage] = useState(1);
  const [orderPages, setOrderPages] = useState(1);
  const [statusFilter, setStatusFilter] = useState("all");
  const [orderSearch, setOrderSearch] = useState("");
  const latestOrderQuery = useRef(null);
  const [search, setSearch] = useState("");
  const [editorProduct, setEditorProduct] = useState(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");

  const reload = async (authToken = token, page = orderPage, status = statusFilter, query = orderSearch) => {
    const request = { authToken, page, status, query };
    latestOrderQuery.current = request;
    const [stats, productData, orderData] = await Promise.all([
      api("/admin/dashboard", { token: authToken }),
      api("/admin/products", { token: authToken }),
      api(`/admin/orders?limit=30&page=${page}&status=${encodeURIComponent(status)}&search=${encodeURIComponent(query)}`, { token: authToken }),
    ]);
    if (request !== latestOrderQuery.current) return;
    request.page = orderData.page;
    setDashboard(stats);
    setProducts(productData.products);
    setOrders(orderData.orders);
    setOrderPage(orderData.page);
    setOrderPages(orderData.pages);
  };

  useEffect(() => {
    localStorage.removeItem("arusa-admin-token");
    localStorage.removeItem("arusa-admin-email");
    if (!token) return;
    reload(token).catch((requestError) => {
      setError(getAdminError(requestError));
      if (requestError.status === 401) logout();
    });
    // Reload when the active admin session changes.
  }, [token]);

  const filteredProducts = useMemo(() => products.filter((product) => `${product.name} ${product.category} ${product.slug}`.toLowerCase().includes(search.toLowerCase())), [products, search]);
  const filterOrders = (nextStatus, query = orderSearch) => {
    setStatusFilter(nextStatus);
    setOrderSearch(query);
    reload(token, 1, nextStatus, query).catch((requestError) => setError(getAdminError(requestError)));
  };

  function logout() {
    latestOrderQuery.current = null;
    sessionStorage.removeItem("d2-admin-token");
    localStorage.removeItem("arusa-admin-token");
    sessionStorage.removeItem("d2-admin-email");
    localStorage.removeItem("arusa-admin-email");
    setToken("");
    setDashboard(null);
    setProducts([]);
    setOrders([]);
  }

  async function handleLogin(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await api("/admin/auth/login", { method: "POST", body: JSON.stringify({ email, password }) });
      sessionStorage.setItem("d2-admin-token", result.token);
      sessionStorage.setItem("d2-admin-email", result.email);
      setPassword("");
      setToken(result.token);
    } catch (loginError) {
      setError(getAdminError(loginError));
    } finally {
      setBusy(false);
    }
  }

  async function saveProduct(payload) {
    setBusy(true);
    setError("");
    try {
      const path = editorProduct?.id ? `/admin/products/${editorProduct.id}` : "/admin/products";
      const { product } = await api(path, { token, method: editorProduct?.id ? "PUT" : "POST", body: JSON.stringify(payload) });
      setEditorProduct(undefined);
      setToast(product.published ? "Product saved and visible in the storefront catalog." : "Product saved as a draft.");
      await reload();
    } catch (saveError) {
      setError(getAdminError(saveError));
      throw saveError;
    } finally {
      setBusy(false);
    }
  }

  async function deleteProduct(product) {
    if (!window.confirm(`Remove “${product.name}” from the catalog? It will be hidden from the storefront.`)) return;
    try {
      await api(`/admin/products/${product.id}`, { token, method: "DELETE" });
      setToast("Product archived and removed from the storefront.");
      await reload();
    } catch (deleteError) {
      setError(getAdminError(deleteError));
    }
  }

  async function updateOrder(order, updates) {
    try {
      const result = await api(`/admin/orders/${order._id}`, { token, method: "PATCH", body: JSON.stringify(updates) });
      setOrders((current) => current.map((item) => item._id === order._id ? { ...result.order, customerId: item.customerId } : item));
      setToast(`Order ${order.orderNumber} updated.`);
      const next = await api("/admin/dashboard", { token });
      setDashboard(next);
    } catch (orderError) {
      setError(getAdminError(orderError));
    }
  }

  async function deleteOrder(order) {
    setError("");
    try {
      await api(`/admin/orders/${order._id}`, { token, method: "DELETE" });
      const view = latestOrderQuery.current;
      if (view?.authToken !== token) return;
      setOrders((current) => current.filter((item) => item._id !== order._id));
      setToast(`Order ${order.orderNumber} deleted from the admin list.`);
      await reload(token, view.page, view.status, view.query);
    } catch (deleteError) {
      if (latestOrderQuery.current?.authToken === token) setError(getAdminError(deleteError));
    }
  }

  async function reviewCancellation(order, decision, note) {
    try {
      const result = await api(`/admin/orders/${order._id}/cancellation-request`, {
        token,
        method: "PATCH",
        body: JSON.stringify({ decision, note }),
      });
      setOrders((current) => current.map((item) => item._id === order._id ? result.order : item));
      setToast(decision === "approve" ? result.order.paymentStatus === "refunded" ? `Order ${order.orderNumber} cancelled, refunded, and restocked.` : `Order ${order.orderNumber} cancelled and stock restored.` : `Cancellation request for ${order.orderNumber} declined.`);
    } catch (reviewError) {
      setError(getAdminError(reviewError));
      throw reviewError;
    }
  }

  if (!token) return <LoginPage email={email} setEmail={setEmail} password={password} setPassword={setPassword} onSubmit={handleLogin} error={error} busy={busy} />;

  return (
    <div className="admin-shell">
      <aside className="admin-sidebar">
        <a className="admin-brand" href="#overview"><span>D2</span><div>D2<small>STORE ADMIN</small></div></a>
        <p className="sidebar-caption">WORKSPACE</p>
        <nav className="admin-nav">
          <button className={section === "overview" ? "selected" : ""} onClick={() => setSection("overview")}><LayoutDashboard size={17} /> Overview</button>
          <button className={section === "products" ? "selected" : ""} onClick={() => setSection("products")}><Shirt size={17} /> Products <span>{products.length}</span></button>
          <button className={section === "orders" ? "selected" : ""} onClick={() => setSection("orders")}><ClipboardList size={17} /> Orders <span>{dashboard?.pendingOrders || 0}</span></button>
          <button className={section === "story" ? "selected" : ""} onClick={() => setSection("story")}><BookOpen size={17} /> Our story</button>
        </nav>
        <div className="admin-sidebar-bottom"><span className="admin-avatar">{email[0]?.toUpperCase() || "A"}</span><div><strong>{email}</strong><small>Store administrator</small></div><button onClick={logout} aria-label="Sign out"><LogOut size={16} /></button></div>
      </aside>

      <main className="admin-main">
        <header className="admin-topbar"><div><span className="admin-status-dot" /> Store management</div><div className="admin-topbar-actions"><a href="/" target="_blank" rel="noreferrer">View storefront <ArrowUpRight size={15} /></a><button onClick={logout} aria-label="Sign out"><LogOut size={15} /> Sign out</button></div></header>
        {error && <div className="admin-alert" role="alert"><CircleAlert size={17} />{error}<button onClick={() => setError("")} aria-label="Dismiss"><X size={15} /></button></div>}
        {toast && <div className="admin-toast" role="status"><Check size={15} />{toast}<button onClick={() => setToast("")}><X size={14} /></button></div>}

        {section === "overview" && <Overview dashboard={dashboard} products={products} orders={orders} setSection={setSection} onCreate={() => { setSection("products"); setEditorProduct(null); }} />}
        {section === "products" && <ProductManager products={filteredProducts} search={search} setSearch={setSearch} onCreate={() => setEditorProduct(null)} onEdit={setEditorProduct} onDelete={deleteProduct} />}
        {section === "story" && <StoryEditor token={token} />}
        {section === "orders" && <OrderManager orders={orders} statusFilter={statusFilter} onFilter={filterOrders} query={orderSearch} page={orderPage} pages={orderPages} onPageChange={(nextPage) => reload(token, nextPage).catch((requestError) => setError(getAdminError(requestError)))} onUpdate={updateOrder} onReviewCancellation={reviewCancellation} onDelete={deleteOrder} />}
      </main>

      {editorProduct !== undefined && <ProductEditor product={editorProduct || null} token={token} busy={busy} onClose={() => setEditorProduct(undefined)} onSave={saveProduct} />}
    </div>
  );
}

function LoginPage({ email, setEmail, password, setPassword, onSubmit, error, busy }) {
  return <main className="login-page"><div className="login-aside"><a className="admin-brand" href="/"><span>D2</span><div>D2<small>STORE ADMIN</small></div></a><div className="login-message"><p>THE BACK OFFICE</p><h1>Good clothes.<br /><em>Good business.</em></h1><span>Manage your products, stock and customer orders in one place.</span></div><small className="login-legal">D2 · STORE MANAGEMENT</small></div><form className="login-card" onSubmit={onSubmit}><span className="login-icon"><Boxes size={19} /></span><p className="eyebrow">WELCOME BACK</p><h2>Admin sign in</h2><p>Sign in to manage your D2 store.</p>{error && <div className="form-error">{error}</div>}<label>Email address<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="username" required /></label><label>Password<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" required /></label><button className="admin-primary login-submit" disabled={busy}>{busy ? <LoaderCircle className="spin" size={17} /> : null} Sign in securely <ArrowUpRight size={16} /></button><small>Admin access is controlled by the store owner.</small></form></main>;
}

function Overview({ dashboard, products, orders, setSection, onCreate }) {
  return <section className="admin-content"><div className="admin-page-heading"><div><p className="eyebrow">STORE AT A GLANCE</p><h1>Overview</h1><p>Welcome back. Here’s what’s happening with D2.</p></div><button className="admin-primary" onClick={onCreate}><Plus size={16} /> Add product</button></div><div className="stat-grid"><StatCard label="Active products" value={dashboard?.products ?? products.length} icon={Shirt} /><StatCard label="All orders" value={dashboard?.orders ?? orders.length} icon={ClipboardList} /><StatCard label="Needs attention" value={dashboard?.pendingOrders ?? 0} icon={Truck} /><StatCard label="Order value" value={money(dashboard?.revenue ?? 0)} icon={ArrowDownToLine} /></div><div className="overview-panels"><section className="admin-panel"><div className="panel-heading"><div><h2>Recent orders</h2><p>Most recently placed customer orders</p></div><button className="admin-text-button" onClick={() => setSection("orders")}>View all <ArrowUpRight size={14} /></button></div><OrderTable orders={orders.slice(0, 5)} compact /></section><section className="admin-panel overview-products"><div className="panel-heading"><div><h2>Products</h2><p>Recently updated items</p></div><button className="admin-text-button" onClick={() => setSection("products")}>Manage <ArrowUpRight size={14} /></button></div>{products.slice(0, 5).map((product) => <div className="mini-product" key={product.id}><img src={product.image} alt="" /><div><strong>{product.name}</strong><small>{product.category}</small></div><b>{money(product.price)}</b></div>)}{!products.length && <EmptyState message="No products yet. Add the first item to your catalog." />}</section></div></section>;
}

function StatCard({ label, value, icon: Icon }) {
  return <article className="stat-card"><div className="stat-card-icon"><Icon size={18} /></div><span>{label}</span><strong>{value}</strong><small>Current store data</small></article>;
}

function ProductManager({ products, search, setSearch, onCreate, onEdit, onDelete }) {
  return <section className="admin-content"><div className="admin-page-heading"><div><p className="eyebrow">CATALOG</p><h1>Products</h1><p>Add new pieces, update inventory and control what customers can see.</p></div><button className="admin-primary" onClick={onCreate}><Plus size={16} /> Add product</button></div><div className="table-toolbar"><label className="admin-search"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search products" /></label><span>{products.length} products</span></div><div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Product</th><th>Category</th><th>Price</th><th>Stock</th><th>Visibility</th><th>Actions</th></tr></thead><tbody>{products.map((product) => <tr key={product.id}><td><div className="table-product"><img src={product.image} alt="" /><div><strong>{product.name}</strong><small>{product.tag || product.slug}</small></div></div></td><td>{product.category}</td><td>{money(product.price)}</td><td>{product.variants.reduce((sum, variant) => sum + variant.stock, 0)}</td><td><span className={product.published ? "visibility visible" : "visibility draft"}>{product.published ? "Published" : "Draft"}</span></td><td><div className="row-actions"><button onClick={() => onEdit(product)} aria-label={`Edit ${product.name}`}><Pencil size={15} /></button><button className="delete-action" onClick={() => onDelete(product)} aria-label={`Delete ${product.name}`}><Trash2 size={15} /></button></div></td></tr>)}</tbody></table>{!products.length && <EmptyState message="No products found. Add a product to start your catalog." />}</div></section>;
}

function OrderManager({ orders, statusFilter, onFilter, query, page, pages, onPageChange, onUpdate, onReviewCancellation, onDelete }) {
  return <section className="admin-content">
    <div className="admin-page-heading"><div><p className="eyebrow">FULFILMENT</p><h1>Orders</h1><p>Review customer orders, update fulfilment and add tracking references.</p></div><div className="order-filter-wrap"><label htmlFor="order-status-filter">Show</label><select id="order-status-filter" value={statusFilter} onChange={(event) => onFilter(event.target.value)}><option value="all">All statuses</option><option value="cancellation-request">Cancellation requests</option>{STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}</select></div></div>
    <form className="table-toolbar" onSubmit={(event) => {
      event.preventDefault();
      onFilter(statusFilter, String(new FormData(event.currentTarget).get("query") || "").trim());
    }}><label className="admin-search"><Search size={16} /><input name="query" defaultValue={query} aria-label="Order number or customer email" placeholder="Order number or customer email" maxLength={100} /></label><button className="admin-secondary">Search orders</button></form>
    <div className="orders-list">{orders.map((order) => <OrderCard key={order._id} order={order} onUpdate={onUpdate} onReviewCancellation={onReviewCancellation} onDelete={onDelete} />)}{!orders.length && <EmptyState message="No orders match this status yet." />}</div>
    {pages > 1 && <div className="orders-pagination"><button className="admin-secondary" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>Previous</button><span>Page {page} of {pages}</span><button className="admin-secondary" disabled={page >= pages} onClick={() => onPageChange(page + 1)}>Next</button></div>}
  </section>;
}

function OrderTable({ orders, compact = false }) {
  if (!orders.length) return <EmptyState message="New orders will appear here." />;
  return <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Order</th><th>Customer</th><th>Total</th><th>Status</th></tr></thead><tbody>{orders.map((order) => <tr key={order._id}><td><strong>{order.orderNumber}</strong><small className="table-date">{new Date(order.createdAt).toLocaleDateString()}</small></td><td>{order.customer.firstName} {order.customer.lastName}<small>{order.customerId?.customerId || "Legacy order"}</small></td><td>{money(order.total)}</td><td><OrderStatus status={order.status} /></td></tr>)}</tbody></table></div>;
}

function OrderCard({ order, onUpdate, onReviewCancellation, onDelete }) {
  const [trackingNumber, setTrackingNumber] = useState(order.trackingNumber || "");
  const [shipping, setShipping] = useState(order.shipping || 0);
  const [cancellationNote, setCancellationNote] = useState("");
  const [reviewingCancellation, setReviewingCancellation] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const cancellation = order.cancellationRequest || {};
  const onlinePayment = ["stripe", "stripe_upi"].includes(order.paymentMethod);
  const allowShippingEdit = !onlinePayment && order.paymentStatus === "pending" && ["pending", "confirmed", "packed"].includes(order.status);
  const nextStatus = STATUSES[STATUSES.indexOf(order.status) + 1];
  const canCancel = !onlinePayment && ["pending", "confirmed", "packed"].includes(order.status);
  const canDelete = ["delivered", "cancelled"].includes(order.status) && cancellation.status !== "pending" && !order.stripeRefundPending;

  async function remove() {
    if (!window.confirm(`Delete order ${order.orderNumber} from the admin list? The order will stay in the customer's history.`)) return;
    setDeleting(true);
    try {
      await onDelete(order);
    } finally {
      setDeleting(false);
    }
  }

  async function review(decision) {
    setReviewingCancellation(true);
    try {
      await onReviewCancellation(order, decision, cancellationNote);
      setCancellationNote("");
    } catch {
      // The order manager displays the API error in its alert.
    } finally {
      setReviewingCancellation(false);
    }
  }

  return <article className="order-admin-card">
    <div className="order-admin-head">
      <div className="order-admin-ident"><span className="order-icon"><ClipboardList size={17} /></span><div><strong>{order.orderNumber}</strong><small>{new Date(order.createdAt).toLocaleString()}</small></div></div>
      <div className="order-customer"><strong>{order.customer.firstName} {order.customer.lastName}</strong><small>{order.customerId?.customerId ? `${order.customerId.customerId} · ` : ""}{order.customer.email} · {order.customer.phone}</small></div>
      <strong className="order-admin-total">{money(order.total)}</strong><OrderStatus status={order.status} />
      <button className="expand-order" onClick={() => setExpanded((value) => !value)} aria-label="Toggle order details" aria-expanded={expanded}><ChevronDown className={expanded ? "accordion-open" : ""} size={17} /></button>
    </div>
    {expanded && <div className="order-admin-detail">
      <div className="order-admin-items">{order.items.map((item, index) => <div className="order-admin-item" key={`${item.productId}-${index}`}><img src={item.image} alt="" /><div><strong>{item.name}</strong><small>{item.color} · {item.size} · Qty {item.quantity}</small></div><b>{money(item.unitPrice * item.quantity)}</b></div>)}</div>
      <p className="order-payment-method">Payment method: <strong>{order.paymentMethod === "stripe_upi" ? "Stripe UPI QR" : order.paymentMethod === "stripe" ? "Stripe online" : order.paymentMethod === "cod" ? "Cash on delivery" : "Manual"}</strong> · {order.paymentStatus}{["stripe", "stripe_upi"].includes(order.paymentMethod) && <small>Stripe updates this payment status automatically.</small>}</p>
      <div className="order-admin-address"><strong>Ship to</strong><span>{order.shippingAddress.address}{order.shippingAddress.apartment ? `, ${order.shippingAddress.apartment}` : ""}</span><span>{order.shippingAddress.city}, {order.shippingAddress.state} {order.shippingAddress.postalCode}</span></div>
      {cancellation.status === "pending" && <section className="cancellation-review"><div><strong>Customer requested cancellation</strong><p>{cancellation.reason}</p><small>Requested {cancellation.requestedAt ? new Date(cancellation.requestedAt).toLocaleString() : ""}</small></div><label>Decision note (optional)<textarea value={cancellationNote} onChange={(event) => setCancellationNote(event.target.value)} rows={2} maxLength={500} /></label><div className="cancellation-review-actions"><button className="admin-secondary" disabled={reviewingCancellation || order.stripeRefundPending} onClick={() => review("reject")}>Decline request</button><button className="admin-danger" disabled={reviewingCancellation} onClick={() => review("approve")}>{reviewingCancellation ? "Processing…" : "Approve cancellation"}</button></div></section>}
      {cancellation.status === "rejected" && <p className="cancellation-review-outcome">Cancellation request declined{cancellation.adminNote ? `: ${cancellation.adminNote}` : ""}</p>}
      {cancellation.status === "approved" && <p className="cancellation-review-outcome approved">Cancellation approved · stock restored</p>}
      <div className="order-admin-controls"><label>Status<select value={order.status} disabled={order.stripeRefundPending || (onlinePayment && order.paymentStatus !== "paid") || order.status === "cancelled"} onChange={(event) => onUpdate(order, { status: event.target.value, trackingNumber })}>
        <option value={order.status}>{order.status}</option>
        {nextStatus && nextStatus !== "cancelled" && <option value={nextStatus}>{nextStatus}</option>}
        {canCancel && <option value="cancelled">cancelled</option>}
      </select></label><label>Payment<select value={order.paymentStatus} disabled={["stripe", "stripe_upi"].includes(order.paymentMethod)} onChange={(event) => onUpdate(order, { paymentStatus: event.target.value })}><option value="pending">Pending</option><option value="paid">Paid</option><option value="refunded">Refunded</option><option value="failed">Failed</option></select></label><label>Shipping (₹)<input type="number" min="0" step="0.01" disabled={!allowShippingEdit} value={shipping} onChange={(event) => setShipping(event.target.value)} /></label><label className="tracking-field">Tracking number<input value={trackingNumber} onChange={(event) => setTrackingNumber(event.target.value)} placeholder="Add carrier reference" /></label><button className="admin-secondary" onClick={() => onUpdate(order, { trackingNumber, ...(allowShippingEdit && { shipping: Number(shipping) }) })}>Save updates</button></div>
      <div className="order-delete-controls">
        {!canDelete && <small>Available for delivered or cancelled orders once any cancellation request or refund is resolved.</small>}
        <button className="admin-secondary" disabled={!canDelete || deleting} onClick={remove}><Trash2 size={15} /> {deleting ? "Deleting…" : "Delete order"}</button>
      </div>
    </div>}
  </article>;
}

function OrderStatus({ status }) { return <span className={`order-status status-${status}`}>{status}</span>; }
function EmptyState({ message }) { return <div className="empty-admin-state"><Boxes size={20} /><p>{message}</p></div>; }

function ProductEditor({ product, token, busy, onClose, onSave }) {
  const originalImageIds = new Set(product?.imageAssets?.map((image) => image.publicId) || []);
  const [values, setValues] = useState(() => ({
    name: product?.name || "", category: product?.category || "", price: product?.price ?? "", compareAtPrice: product?.compareAtPrice || "", tag: product?.tag || "", description: product?.description || "", material: product?.material || "", fit: product?.fit || "", care: product?.care || "", published: product ? Boolean(product.published) : true, featured: product?.featured || false,
  }));
  const [images, setImages] = useState(product?.imageAssets || []);
  const [inventory, setInventory] = useState(() => createInventory(product));
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const saveLabel = !values.published ? "Save draft" : product?.published ? "Save changes" : "Publish product";
  const existingCategory = product?.category;
  const categoryOptions = existingCategory && !productCategories.includes(existingCategory)
    ? [...productCategories, existingCategory]
    : productCategories;

  const set = (key) => (event) => setValues((current) => ({ ...current, [key]: event.target.type === "checkbox" ? event.target.checked : event.target.value }));

  async function handleUpload(event) {
    const files = [...event.target.files];
    if (!files.length) return;
    setUploading(true);
    setError("");
    try {
      const body = new FormData();
      files.forEach((file) => body.append("images", file));
      const result = await api("/admin/uploads", { token, method: "POST", body });
      setImages((current) => [...current, ...result.images]);
    } catch (uploadError) {
      setError(getAdminError(uploadError));
    } finally {
      setUploading(false);
      event.target.value = "";
    }
  }

  async function handleClose() {
    const newlyUploaded = images.filter((image) => !originalImageIds.has(image.publicId));
    await Promise.all(newlyUploaded.map((image) => api("/admin/uploads", { token, method: "DELETE", body: JSON.stringify({ publicId: image.publicId }) }).catch(() => null)));
    onClose();
  }

  async function removeImage(image) {
    if (!originalImageIds.has(image.publicId)) {
      try {
        await api("/admin/uploads", { token, method: "DELETE", body: JSON.stringify({ publicId: image.publicId }) });
      } catch (removeError) {
        setError(getAdminError(removeError));
        return;
      }
    }
    setImages((current) => current.filter((item) => item.publicId !== image.publicId));
  }

  async function handleSave(event) {
    event.preventDefault();
    if (busy || uploading) return;
    setError("");
    const colors = inventory.colours.map(({ name, hex }) => ({ name: name.trim(), hex: hex.trim() }));
    const colourNames = new Map(inventory.colours.map(({ id, name }) => [id, name.trim()]));
    const variants = inventory.rows.map(({ size, colourId, stock, sku }) => ({
      size: size.trim(),
      color: colourNames.get(colourId) || "",
      stock: stock === "" ? NaN : Number(stock),
      sku: sku.trim(),
    }));
    if (!images.length || images.some((image) => !image.url || !image.publicId)) {
      setError("Upload at least one product image and wait for it to finish uploading.");
      return;
    }
    if (!colors.length || colors.some((color) => !color.name)) {
      setError("Add at least one colour and give it a name.");
      return;
    }
    if (new Set(colors.map(({ name }) => name)).size !== colors.length) {
      setError("Give each colour a unique name.");
      return;
    }
    if (!variants.length || variants.some((variant) => !variant.size || !variant.color || !Number.isSafeInteger(variant.stock) || variant.stock < 0)) {
      setError("Add a valid size, colour and non-negative stock value for at least one variant.");
      return;
    }
    if (new Set(variants.map(({ size, color }) => JSON.stringify([size, color]))).size !== variants.length) {
      setError("Use one stock row per size and colour combination.");
      return;
    }
    if (values.compareAtPrice !== "" && Number(values.compareAtPrice) <= Number(values.price)) {
      setError("Compare at price must be higher than the selling price, or left blank.");
      return;
    }
    try {
      await onSave({ ...values, revision: product?.revision, price: Number(values.price), compareAtPrice: values.compareAtPrice === "" ? null : Number(values.compareAtPrice), details: { material: values.material, fit: values.fit, care: values.care }, colors, variants, images });
    } catch (saveError) {
      setError(getAdminError(saveError));
    }
  }

  return <div className="editor-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy && !uploading) handleClose(); }}><form className="product-editor" onSubmit={handleSave}><header className="editor-header"><div><p className="eyebrow">CATALOG EDITOR</p><h2>{product ? "Edit product" : "Add a product"}</h2></div><button type="button" className="icon-button" onClick={handleClose} aria-label="Close editor" disabled={busy || uploading}><X size={18} /></button></header>{error && <div className="form-error">{error}</div>}<div className="editor-scroll">
    <div className="editor-two-col">
      <label>Product name<input value={values.name} onChange={set("name")} required /></label>
      <label>
        Category
        <select value={values.category} onChange={set("category")} required>
          <option value="" disabled>Select a category</option>
          {categoryOptions.map((category) => <option key={category} value={category}>{category}</option>)}
        </select>
      </label>
    </div><div className="editor-two-col"><label>Price (INR)<input type="number" min="0" step="0.01" value={values.price} onChange={set("price")} required /></label><label>Compare at price<input type="number" min="0" step="0.01" value={values.compareAtPrice} onChange={set("compareAtPrice")} /></label></div><label>Tag<input value={values.tag} onChange={set("tag")} placeholder="New arrival, Bestseller…" /></label><label>Description<textarea rows="3" value={values.description} onChange={set("description")} required /></label><div className="editor-three-col"><label>Material<input value={values.material} onChange={set("material")} /></label><label>Fit<input value={values.fit} onChange={set("fit")} /></label><label>Care<input value={values.care} onChange={set("care")} /></label></div>
    <div className="editor-checks">
      <label><input type="checkbox" checked={values.published} onChange={set("published")} /> Publish on storefront</label>
      <label><input type="checkbox" checked={values.featured} onChange={set("featured")} /> Feature in collection</label>
    </div>
    <ProductInventory inventory={inventory} setInventory={setInventory} disabled={busy || uploading} />
    <div className="upload-heading"><div><strong>Product images</strong><small>JPG, PNG or WebP · up to 8 MB each</small></div><label className="upload-button"><ImagePlus size={16} />{uploading ? "Uploading…" : "Upload images"}<input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={handleUpload} disabled={uploading} /></label></div><div className="editor-images">{images.map((image, index) => <div key={image.publicId} className="editor-image"><img src={image.url} alt={`Product image ${index + 1}`} /><button type="button" onClick={() => removeImage(image)} aria-label="Remove image"><X size={14} /></button><span>{index === 0 ? "Cover" : `Image ${index + 1}`}</span></div>)}</div></div>
    <footer className="editor-footer">
      <button type="button" className="admin-secondary" onClick={handleClose} disabled={busy || uploading}>Cancel</button>
      <button className="admin-primary" disabled={busy || uploading}>{busy ? "Saving…" : <><Check size={16} /> {saveLabel}</>}</button>
    </footer>
  </form></div>;
}
