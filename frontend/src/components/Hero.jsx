import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { campaignImage } from "../lib/seo.js";

export default function Hero() {
  return (
    <section className="d2-hero" id="home">
      <div className="d2-hero-copy">
        <p className="eyebrow">The everyday collection</p>
        <h1>Dress for<br /><em>real life.</em></h1>
        <p>Easy silhouettes, earthy tones, and layers you’ll reach for again and again.</p>
        <a className="button d2-primary" href="/shop">Shop the collection <ArrowUpRight size={18} /></a>
        <a className="d2-hero-note" href="#story">The D2 approach <ArrowDownRight size={15} /></a>
      </div>
      <picture className="d2-hero-media">
        <source media="(max-width: 780px)" srcSet="/images/d2-campaign-small.jpg" />
        <img src={campaignImage} width="1440" height="960" alt="Two models wearing a cocoa trench and a stone overshirt in a sunlit courtyard" fetchpriority="high" />
      </picture>
    </section>
  );
}
