import { shopCategories } from "../lib/catalog.js";

export default function Footer({ supportEmail, privacyPolicy, shippingReturns }) {
  return (
    <footer className="d2-footer">
      <div className="container d2-footer-inner">
        <div>
          <a className="d2-wordmark" href="/" aria-label="D2 home">
            <img src="/images/d2-logo.png" width={60} height={90} alt="" />
          </a>
          <p>Everyday clothing, worn your way.</p>
        </div>
        <div>
          <h2>Shop</h2>
          <a href="/shop">All clothing</a>
          {Object.entries(shopCategories).map(([slug, label]) => <a key={slug} href={`/collections/${slug}`}>{label}</a>)}
        </div>
        <div>
          <h2>Help</h2>
          <a href="/#help">Frequently asked questions</a>
          <a href="/account">Your account</a>
          <a href="/track">Track an order</a>
          {shippingReturns && <a href={shippingReturns}>Shipping &amp; returns</a>}
          {privacyPolicy && <a href={privacyPolicy}>Privacy policy</a>}
          {supportEmail && <a href={`mailto:${supportEmail}`}>Contact D2</a>}
        </div>
      </div>
      <div className="container d2-footer-base"><small>© D2</small><a href="#main-content">Back to top ↑</a></div>
    </footer>
  );
}
