import { ArrowDownRight, ArrowRight } from "lucide-react";
import { campaignImage } from "../lib/seo.js";

export default function Hero() {
  return (
    <section className="d2-hero" id="home">
      <picture className="d2-hero-media">
        <source media="(max-width: 840px)" srcSet="/images/d2-streetwear-small.jpg" />
        <img src={campaignImage} width="1774" height="887" alt="" fetchpriority="high" />
      </picture>
      <div className="d2-hero-copy">
        <h1>D2 <span>Clothing</span></h1>
        <p>SAME PLANET. <em>DIFFERENT STYLE</em></p>
        <div className="d2-hero-actions">
          <a className="button d2-hero-shop" href="/shop">Shop now <ArrowRight size={19} /></a>
          <a className="d2-hero-note" href="#story">The D2 approach <ArrowDownRight size={15} /></a>
        </div>
      </div>
    </section>
  );
}
