import { useState } from "react";
import { Menu, Search, ShoppingBag, UserRound, X } from "lucide-react";
import { shopCategories } from "../lib/catalog.js";

const links = [
  ...Object.entries(shopCategories).map(([slug, label]) => [label, `/collections/${slug}`]),
  ["Our story", "/#story"],
];

export default function Navbar({ cartCount, customer, overHero }) {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <header className={`d2-header${overHero ? " d2-header--hero" : ""}`}>
      <nav className="d2-nav" aria-label="Main navigation">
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
        <a className="d2-nav-brand" href="/" aria-label="D2 home">
          <span className="d2-nav-brand-mark">D<span className="d2-nav-brand-accent">2</span></span>
          <span className="d2-nav-brand-name">Clothing</span>
        </a>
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
          <form className="d2-nav-search" role="search" action="/shop" aria-label="Search clothing">
            <input type="search" name="q" aria-label="Search clothing" placeholder="Search clothes…" maxLength={30} />
            <button type="submit" aria-label="Search">
              <Search size={19} />
            </button>
          </form>
          <a className="d2-search-shortcut" href="/shop#catalog-search" aria-label="Search clothing">
            <Search size={21} />
          </a>
          <a href="/account" aria-label={customer ? "Your account" : "Sign in"}>
            <UserRound size={22} />
          </a>
          <a className="d2-nav-bag" href="/checkout" aria-label={`Shopping bag, ${cartCount} items`}>
            <ShoppingBag size={22} />
            <span key={cartCount} aria-hidden="true" className="d2-nav-count">{cartCount}</span>
          </a>
        </div>
      </nav>
    </header>
  );
}
