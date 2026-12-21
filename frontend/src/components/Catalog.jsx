import { ArrowLeft, ArrowRight, Search } from "lucide-react";
import { catalogOptions, catalogUrl, shopCategories, sorts } from "../lib/catalog.js";
import ProductCard from "./ProductCard.jsx";

export default function Catalog({ location, catalog, error, onAddToBag }) {
  const [path, search = ""] = location.split("?");
  const options = catalogOptions(path, new URLSearchParams(search));
  const page = catalog?.page || options.page;
  const pages = catalog?.pages || 0;
  const sizes = [...new Set([...(catalog?.sizes || []), options.size].filter(Boolean))];

  return (
    <section className="d2-catalog container">
      <nav className="d2-breadcrumb" aria-label="Breadcrumb"><a href="/">Home</a><span> / </span><span>{options.category || "Shop"}</span></nav>
      <h1>{options.category || "Shop all"}</h1>
      <nav className="d2-collections" aria-label="Collections">
        <a href="/shop" aria-current={path === "/shop" ? "page" : undefined}>All pieces</a>
        {Object.entries(shopCategories).map(([slug, label]) => <a key={slug} href={`/collections/${slug}`} aria-current={options.category === label ? "page" : undefined}>{label}</a>)}
      </nav>
      <form className="d2-filters" action={path} id="catalog-search" key={location}>
        <div className="d2-filter-field"><label htmlFor="product-search">Search clothing</label><span className="d2-search"><Search size={18} aria-hidden="true" /><input id="product-search" type="search" name="q" placeholder="Try cotton or overshirt" defaultValue={options.query} maxLength={100} /></span></div>
        <div className="d2-filter-field"><label htmlFor="product-size">Size</label><select id="product-size" name="size" defaultValue={options.size}><option value="">All sizes</option>{sizes.map((size) => <option key={size}>{size}</option>)}</select></div>
        <div className="d2-filter-field"><label htmlFor="product-sort">Sort by</label><select id="product-sort" name="sort" defaultValue={options.sort}>{Object.entries(sorts).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>
        <label className="d2-availability"><input type="checkbox" name="available" value="1" defaultChecked={options.inStock} /> In stock</label>
        <button className="button d2-primary" type="submit">Apply</button>
      </form>
      {error ? <p role="alert" className="d2-results">{error} <a href={location}>Try again</a></p> : !catalog ? <p className="d2-results" role="status">Loading collection…</p> : (
        <>
          <p className="d2-results" role="status">{catalog.total} {catalog.total === 1 ? "piece" : "pieces"}{options.query && <> for “{options.query}”</>}{(options.query || options.size || options.inStock || options.sort !== "featured") && <a href={path}>Clear filters</a>}</p>
          {catalog.products.length ? (
            <div className="product-grid">{catalog.products.map((product) => <ProductCard key={product.id} product={product} onAddToBag={onAddToBag} />)}</div>
          ) : <p className="catalog-message">No pieces found. Try another search or collection.</p>}
          {pages > 1 && <nav className="d2-pagination" aria-label="Product pages">
            {page > 1 && <a href={catalogUrl(path, { ...options, page: page - 1 })}><ArrowLeft size={16} /> Previous</a>}
            <span>Page {page} of {pages}</span>
            {page < pages && <a href={catalogUrl(path, { ...options, page: page + 1 })}>Next <ArrowRight size={16} /></a>}
          </nav>}
        </>
      )}
    </section>
  );
}
