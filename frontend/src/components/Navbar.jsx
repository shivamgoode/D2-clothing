import { useState } from "react";
import { Menu, Search, ShoppingBag, UserRound, X } from "lucide-react";
import { shopCategories } from "../lib/catalog.js";

const links = [
  ...Object.entries(shopCategories).map(([slug, label]) => [label, `/collections/${slug}`]),
  ["Our story", "/#story"],
];

export default function Navbar({ cartCount, customer }) {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <header className="d2-header">
      <nav className="d2-nav" aria-label="Main navigation">
        <a className="d2-wordmark" href="/" aria-label="D2 home">
          <img src="/images/d2-logo.png" width={60} height={90} alt="" />
        </a>
        <button
          className="d2-menu"
          type="button"
          onClick={() => setMenuOpen(!menuOpen)}
          aria-expanded={menuOpen}
          aria-controls="main-navigation"
          aria-label="Toggle navigation"
        >
          {menuOpen ? <X size={21} /> : <Menu size={21} />}
        </button>
        <div
          className={`d2-links${menuOpen ? " open" : ""}`}
          id="main-navigation"
        >
          {links.map(([label, href]) => (
            <a key={href} href={href} onClick={() => setMenuOpen(false)}>
              {label}
            </a>
          ))}
        </div>
        <div className="d2-actions">
          <a href="/#catalog-search" aria-label="Search clothing">
            <Search size={20} />
          </a>
          <a href="/account" aria-label={customer ? "Your account" : "Sign in"}>
            <UserRound size={20} />
          </a>
          <a href="/checkout" aria-label={`Shopping bag, ${cartCount} items`}>
            <ShoppingBag size={20} />
            <span aria-hidden="true">{cartCount}</span>
          </a>
        </div>
      </nav>
    </header>
  );
}
