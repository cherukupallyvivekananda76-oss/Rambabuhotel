import { MenuSection } from "@/components/menu-section";
import { CardForms } from "@/components/card-forms";
import { menu } from "@/lib/menu";

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
const asMenuSection = (name: string, items: typeof menu.breakfast) => ({
  "@type": "MenuSection",
  name,
  hasMenuItem: items.map((item) => ({
    "@type": "MenuItem",
    name: item.name,
    description: item.description,
    offers: { "@type": "Offer", price: item.price, priceCurrency: "INR" },
  })),
});

const restaurantJsonLd = {
  "@context": "https://schema.org",
  "@type": ["Restaurant", "LocalBusiness"],
  name: "Hotel Rambabu",
  url: siteUrl,
  image: `${siteUrl}/assets/hotel-verandah.png`,
  telephone: "+917032866036",
  servesCuisine: ["South Indian"],
  priceRange: "₹10–₹140",
  hasMenu: {
    "@type": "Menu",
    name: "Hotel Rambabu Menu",
    hasMenuSection: [asMenuSection("Breakfast / Tiffin", menu.breakfast), asMenuSection("Lunch / Afternoon / Dinner", menu.lunch)],
  },
  contactPoint: { "@type": "ContactPoint", telephone: "+917032866036", contactType: "WhatsApp" },
};

export default function HomePage() {
  return <>
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(restaurantJsonLd).replace(/</g, "\\u003c") }} />
    <header className="site-header">
      <a className="brand-lockup" href="#top" aria-label="Hotel Rambabu home">
        <img className="brand-sticker" src="/assets/rambabu-thumbs-up.webp" alt="" width={531} height={515} />
        <span className="brand-wordmark"><small>HOTEL</small><strong>RAMBABU</strong></span>
      </a>
      <nav aria-label="Main navigation"><a href="#menu">The leaf menu</a><a className="nav-card" href="#collector-card">Rewards card ↗</a></nav>
    </header>
    <main id="top">
      <section className="hero-section">
        <div className="hero-photo">
          <div className="hero-message">
            <p className="eyebrow">✦&nbsp; A TABLE AT TWILIGHT</p>
            <h1 className="telugu-hero-title">
              <img className="hero-portrait" src="/assets/rambabu-portrait-cutout.webp" alt="" width={640} height={603} />
              <img className="hero-lettering" src="/assets/rambabu-lettering.webp" alt="రాంబాబు హోటల్" width={900} height={338} />
            </h1>
            <p lang="te" className="telugu-welcome">కడుపు నిండా భోజనం, మనసు నిండా ఆనందం.</p>
            <div className="hero-actions"><a className="button button-gold" href="#menu">Explore the menu ↓</a><a className="button button-outline" href="#collector-card">Get a rewards card</a></div>
          </div>
        </div>
        <div className="hero-caption"><span>SOUTH INDIAN KITCHEN</span><span>BREAKFAST&nbsp; / &nbsp;LUNCH / DINNER</span></div>
      </section>
      <MenuSection />
      <section className="collector-section" id="collector-card">
        <div className="collector-copy">
          <p className="eyebrow">03 / THE RAMBABU REWARDS CLUB</p>
          <h2>Points for every<br />visit.</h2>
          <p>Earn points on your bill and redeem them in person at the counter.</p>
          <div className="card-preview rewards-preview" aria-label="Hotel Rambabu rewards card preview">
            <div className="preview-content">
              <div className="preview-heading"><div><small>HOTEL</small><strong>RAMBABU</strong></div><span>✦&nbsp; REWARDS CARD</span></div>
              <div className="preview-points"><span>YOUR POINTS</span><strong>₹1 = 1 POINT</strong></div>
            </div>
            <img className="preview-sticker" src="/assets/rambabu-rewards-sticker.webp" alt="" width={640} height={620} loading="lazy" />
          </div>
        </div>
        <CardForms />
      </section>
    </main>
    <footer className="site-footer">
      <div className="footer-brand">
        <a className="footer-brand-lockup" href="#top" aria-label="Hotel Rambabu home">
          <img className="brand-sticker" src="/assets/rambabu-thumbs-up.webp" alt="" width={531} height={515} />
          <span className="brand-wordmark"><small>HOTEL</small><strong>RAMBABU</strong></span>
        </a>
        <p>South Indian village kitchen<br />Dine-in &amp; takeaway</p>
      </div>
      <div className="footer-contact"><p className="eyebrow">CONTACT</p><a href="https://wa.me/917032866036" target="_blank" rel="noreferrer">WhatsApp&nbsp; +91 70328 66036 ↗</a></div>
      <div className="footer-menu"><p className="eyebrow">ON THE LEAF</p><a href="#breakfast">Breakfast Menu</a><a href="#lunch">Lunch / Dinner Menu</a></div>
      <div className="footer-bottom"><span>HOTEL RAMBABU</span><span>MADE WITH WARMTH · AND A LITTLE BELLAM</span></div>
    </footer>
  </>;
}
