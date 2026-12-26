import { useEffect, useState } from "react";
import { ArrowUpRight, Check } from "lucide-react";
import Navbar from "./components/Navbar.jsx";
import Home from "./components/Home.jsx";
import Catalog from "./components/Catalog.jsx";
import ProductDetail from "./components/ProductDetail.jsx";
import CheckoutPage from "./components/CheckoutPage.jsx";
import TrackOrderPage from "./components/TrackOrderPage.jsx";
import AccountPage from "./components/AccountPage.jsx";
import Footer from "./components/Footer.jsx";
import Bag from "./components/Bag.jsx";
import { catalogOptions, isCatalogPath, productUrl } from "./lib/catalog.js";
import { getMetadata } from "./lib/seo.js";
import { observeScrollMotion } from "./lib/motion.js";
import { loadCurrentCustomer, loadProduct, loadProducts, loadStoreConfig, loadStory, setCustomerToken } from "./api/storeApi.js";

const cartKey = "arusa-cart";
const tokenKey = "dk-customer-token";
const expressCheckoutKey = "d2-express-checkout";
const cartItemKey = ({ product, size, color }) => JSON.stringify([product.id, size, color]);

function readStorage(storage, key, fallback) {
  try { return JSON.parse(storage.getItem(key)) ?? fallback; }
  catch { return fallback; }
}

function readCart() {
  const saved = readStorage(window.localStorage, cartKey, []);
  return Array.isArray(saved) ? saved.filter((item) => item?.product?.id && typeof item.size === "string" && typeof item.color === "string" && Number.isInteger(item.quantity) && item.quantity > 0) : [];
}

function mergeBag(items, selection) {
  const match = items.find((item) => cartItemKey(item) === cartItemKey(selection));
  const stock = selection.product.variants.find((variant) => variant.size === selection.size && variant.color === selection.color)?.stock || 0;
  const quantity = Math.min(20, stock, (match?.quantity || 0) + selection.quantity);
  if (!quantity || quantity <= (match?.quantity || 0)) return items;
  const next = { ...selection, quantity };
  return match ? items.map((item) => item === match ? next : item) : [...items, next];
}

function safelyDecode(value) {
  try { return decodeURIComponent(value); }
  catch { return value; }
}

export default function App({ initial = {} }) {
  const location = initial.location || (window.location.pathname + window.location.search);
  const [rawPath, search = ""] = location.split("?");
  const path = rawPath.replace(/\/$/, "") || "/";
  const params = new URLSearchParams(search);
  const [, productId] = path.match(/^\/product(?:-app)?\/([^/]+)$/) || [];
  const [catalog, setCatalog] = useState(initial.catalog);
  const [product, setProduct] = useState(initial.product);
  const [config, setConfig] = useState(initial.config);
  const [story, setStory] = useState(initial.story);
  const [catalogError, setCatalogError] = useState("");
  const [notFound, setNotFound] = useState(Boolean(initial.notFound));
  const [cartItems, setCartItems] = useState([]);
  const [expressItem, setExpressItem] = useState(null);
  const [hydrated, setHydrated] = useState(false);
  const [bagRefreshed, setBagRefreshed] = useState(false);
  const [customer, setCustomer] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [bagMessage, setBagMessage] = useState("");
  const isExpressCheckout = params.get("step") === "buy-now";
  const shouldRefreshBag = path === "/checkout" && !params.has("payment");

  useEffect(observeScrollMotion, []);

  useEffect(() => {
    setCartItems(readCart());
    setExpressItem(readStorage(window.sessionStorage, expressCheckoutKey, null));
    setHydrated(true);
    const token = window.localStorage.getItem(tokenKey);
    if (!token) { setAuthLoading(false); return; }
    setCustomerToken(token);
    loadCurrentCustomer().then(setCustomer).catch((error) => {
      if (error.status === 401) {
        window.localStorage.removeItem(tokenKey);
        setCustomerToken("");
      }
    }).finally(() => setAuthLoading(false));
  }, []);

  useEffect(() => {
    if (hydrated) window.localStorage.setItem(cartKey, JSON.stringify(cartItems));
  }, [cartItems, hydrated]);

  useEffect(() => {
    if (!shouldRefreshBag) return;
    const controller = new AbortController();
    const express = readStorage(window.sessionStorage, expressCheckoutKey, null);
    const ids = [...new Set([...readCart().map(({ product }) => product.id), express?.product?.id].filter(Boolean))];
    Promise.allSettled(ids.map((id) => loadProduct(id, controller.signal))).then((results) => {
      if (controller.signal.aborted) return;
      const products = new Map(results.map((result, index) => [ids[index], result.status === "fulfilled" ? result.value : result.reason.status === 404 ? null : undefined]));
      const update = (item) => {
        const product = products.get(item.product.id);
        if (product === null) return { ...item, product: { ...item.product, variants: [] } };
        return product ? { ...item, product } : item;
      };
      setCartItems((items) => items.map(update));
      setExpressItem((item) => item ? update(item) : null);
      setBagRefreshed(true);
    });
    return () => controller.abort();
  }, [shouldRefreshBag]);

  useEffect(() => {
    if (!bagMessage) return undefined;
    const timer = window.setTimeout(() => setBagMessage(""), 3200);
    return () => window.clearTimeout(timer);
  }, [bagMessage]);

  useEffect(() => {
    if (initial.location) return;
    const controller = new AbortController();
    const failed = (error) => {
      if (controller.signal.aborted) return;
      setCatalogError(error.message);
    };
    if (productId) loadProduct(safelyDecode(productId), controller.signal).then(setProduct).catch((error) => {
      if (controller.signal.aborted) return;
      if (error.status === 404) setNotFound(true);
      else failed(error);
    });
    if (path === "/" || isCatalogPath(path)) {
      const options = catalogOptions(path, new URLSearchParams(search));
      loadProducts({ ...options, limit: path === "/" ? 4 : 24 }, controller.signal).then(setCatalog).catch(failed);
    }
    if (path === "/") loadStory(controller.signal).then(setStory).catch(() => {});
    loadStoreConfig(controller.signal).then(setConfig).catch(() => {});
    return () => controller.abort();
  }, [initial.location, path, productId, search]);

  useEffect(() => {
    if (initial.location) return;
    if ((productId && !product && !notFound) || (isCatalogPath(path) && !catalog)) return;
    const metadata = getMetadata(location, {
      catalog, product, notFound, origin: config?.seoOrigin || window.location.origin,
    });
    document.title = metadata.title;
    for (const name of ["description", "robots"]) {
      const meta = document.head.querySelector(`meta[name="${name}"]`) || document.createElement("meta");
      meta.name = name;
      meta.content = metadata[name];
      if (!meta.isConnected) document.head.append(meta);
    }
    if (config?.seoOrigin) {
      const link = document.head.querySelector('link[rel="canonical"]') || document.createElement("link");
      link.rel = "canonical";
      link.href = metadata.canonical;
      if (!link.isConnected) document.head.append(link);
    }
  }, [initial.location, location, path, productId, catalog, product, notFound, config?.seoOrigin]);

  function addToBag(selection) {
    const next = mergeBag(cartItems, selection);
    setCartItems(next);
    setBagMessage(next === cartItems ? "You’ve reached the available quantity." : `${selection.product.name} added to your bag.`);
  }

  function buyNow(selection) {
    window.sessionStorage.setItem(expressCheckoutKey, JSON.stringify(selection));
    window.location.assign("/checkout?step=buy-now");
  }

  function completeOrder(purchased, express = false) {
    if (express) {
      window.sessionStorage.removeItem(expressCheckoutKey);
      setExpressItem(null);
      return;
    }
    const countByItem = new Map(purchased.map((item) => [cartItemKey(item), item.quantity]));
    setCartItems((items) => items.flatMap((item) => {
      const remaining = item.quantity - (countByItem.get(cartItemKey(item)) || 0);
      return remaining > 0 ? [{ ...item, quantity: remaining }] : [];
    }));
  }

  function authenticate(session) {
    window.localStorage.setItem(tokenKey, session.token);
    setCustomerToken(session.token);
    setCustomer(session.customer);
  }

  function signOut() {
    window.localStorage.removeItem(tokenKey);
    setCustomerToken("");
    setCustomer(null);
  }

  const backToShop = () => window.location.assign("/shop");
  const openTracking = (number) => window.location.assign(`/track/${encodeURIComponent(number)}`);
  const cartCount = cartItems.reduce((sum, item) => sum + item.quantity, 0);
  const account = (props) => authLoading ? <RouteState>Checking your account…</RouteState> : <AccountPage customer={customer} onAuthenticated={authenticate} onSignOut={signOut} onTrackOrder={openTracking} onBack={backToShop} {...props} />;

  let page;
  if (notFound) page = <MissingPage />;
  else if (path === "/") page = <Home catalog={catalog} error={catalogError} onAddToBag={addToBag} supportEmail={config?.supportEmail} story={story} />;
  else if (isCatalogPath(path)) page = <Catalog location={location} catalog={catalog} error={catalogError} onAddToBag={addToBag} />;
  else if (productId) page = product ? <ProductDetail product={product} onBack={backToShop} onAddToBag={addToBag} onBuyNow={buyNow} /> : <RouteState>{catalogError || "Loading this D2 piece…"}</RouteState>;
  else if (path === "/account") page = account({});
  else if (path === "/checkout") {
    if (!hydrated || (shouldRefreshBag && !bagRefreshed)) page = <RouteState>Loading your bag…</RouteState>;
    else if (!params.has("step") && !params.has("payment")) page = <Bag items={cartItems} onRemove={(selection) => setCartItems((items) => items.filter((item) => cartItemKey(item) !== cartItemKey(selection)))} onQuantity={(selection, quantity) => setCartItems((items) => items.map((item) => cartItemKey(item) === cartItemKey(selection) ? { ...item, quantity } : item))} />;
    else if (!customer || authLoading) page = account({ continueCheckout: true });
    else if (!config) page = <RouteState>Checkout is temporarily unavailable. <a href="/checkout">Return to your bag</a></RouteState>;
    else page = <CheckoutPage customer={customer} items={isExpressCheckout ? [expressItem].filter(Boolean) : cartItems} shippingFee={config.shippingFee} stripeEnabled={config.payments.stripe} stripeUpiEnabled={config.payments.stripeUpi} expressCheckout={isExpressCheckout} onRemoveItem={(selection) => {
      if (isExpressCheckout) {
        window.sessionStorage.removeItem(expressCheckoutKey);
        setExpressItem(null);
      } else setCartItems((items) => items.filter((item) => cartItemKey(item) !== cartItemKey(selection)));
    }} onBack={() => window.location.assign(isExpressCheckout && expressItem ? productUrl(expressItem.product) : "/checkout")} onContinueShopping={backToShop} onCompleteOrder={completeOrder} onOrderPlaced={openTracking} />;
  } else if (/^\/track(?:\/[^/]+)?$/.test(path)) page = !customer || authLoading ? account({}) : <TrackOrderPage orderNumber={safelyDecode(path.split("/")[2] || "")} onBack={backToShop} />;
  else page = <MissingPage />;

  return (
    <>
      <a href="#main-content" className="skip-link">Skip to content</a>
      <Navbar cartCount={cartCount} customer={customer} overHero={path === "/" && !notFound} />
      <main id="main-content">{page}</main>
      <Footer supportEmail={config?.supportEmail} privacyPolicy={config?.privacyPolicy} shippingReturns={config?.shippingReturns} />
      {bagMessage && <div className="bag-toast" role="status"><Check size={17} />{bagMessage} <a href="/checkout">View bag ({cartCount})</a></div>}
    </>
  );
}

function RouteState({ children }) {
  return <section className="catalog-route-state"><p role="status">{children}</p></section>;
}

function MissingPage() {
  return <section className="not-found-page"><div><h1>We couldn’t find that page.</h1><a className="button d2-primary" href="/shop">Back to the collection <ArrowUpRight size={16} /></a></div></section>;
}
