import { ArrowUpRight } from "lucide-react";
import Hero from "./Hero.jsx";
import ProductCard from "./ProductCard.jsx";
import FAQ from "./FAQ.jsx";
import { defaultStory, faqs } from "../data/siteData.js";
import { shopCategories } from "../lib/catalog.js";

export default function Home({ catalog, error, onAddToBag, supportEmail, story = defaultStory }) {
  const products = catalog?.products || [];
  return (
    <>
      <Hero />
      <section className="container d2-home-shop" id="shop">
        <div className="d2-section-heading"><h2>Shop the collection</h2><a href="/shop">View all <ArrowUpRight size={17} /></a></div>
        <nav className="d2-collections" aria-label="Shop by collection">
          {Object.entries(shopCategories).map(([slug, label]) => <a key={slug} href={`/collections/${slug}`}>{label}</a>)}
        </nav>
        {products.length > 0 && <div className="product-grid">{products.map((product) => <ProductCard key={product.id} product={product} onAddToBag={onAddToBag} />)}</div>}
        {error && <p role="alert" className="catalog-message">{error} <a href="/">Try again</a></p>}
        {catalog && products.length === 0 && <p className="catalog-message">The collection is coming together. Check back for our first pieces.</p>}
      </section>
      <section className="d2-story" id="story">
        <div className={`container d2-story-inner${story.image?.url ? " d2-story-with-image" : ""}`}>
          <div className="d2-story-copy">
            <p className="eyebrow">About D2</p>
            <h2>{story.heading}</h2>
            <p>{story.body}</p>
          </div>
          {story.image?.url && <img className="d2-story-image" src={story.image.url} alt={story.image.alt || story.heading} loading="lazy" />}
        </div>
      </section>
      <section className="container d2-faq" id="help">
        <div><h2>Good to know</h2>{supportEmail && <a href={`mailto:${supportEmail}`}>Contact D2 <ArrowUpRight size={16} /></a>}</div>
        <FAQ items={faqs} />
      </section>
    </>
  );
}
