"use client";

import { useState } from "react";
import { menu } from "@/lib/menu";

function DishCard({ name, price, description, image }: { name: string; price: number; description: string; image: string }) {
  const [open, setOpen] = useState(false);
  return (
    <article className={`dish-card ${open ? "is-open" : ""}`}>
      <button className="dish-toggle" onClick={() => setOpen((value) => !value)} aria-expanded={open} aria-label={`${open ? "Hide" : "Show"} details for ${name}`}>
        <img className="dish-image" src={image} srcSet={`${image.replace(".webp", "-480.webp")} 480w, ${image} 800w`} sizes="(max-width: 600px) 46vw, (max-width: 1000px) 44vw, 24vw" alt={name} loading="lazy" decoding="async" />
        <span className="dish-copy">
          <span className="dish-name">{name}</span>
          <span className="dish-meta"><span>₹{price}</span><span>{open ? "Details −" : "Details +"}</span></span>
        </span>
      </button>
      {open && <p className="dish-description">{description}</p>}
    </article>
  );
}

export function MenuSection() {
  const [active, setActive] = useState<"breakfast" | "lunch">("breakfast");
  function goTo(section: "breakfast" | "lunch") {
    setActive(section);
    document.getElementById(section)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  return (
    <section className="menu-section" id="menu">
      <div className="menu-intro">
        <p className="eyebrow">02 / FROM THE KITCHEN</p>
        <h2>The day, served on a leaf.</h2>
        <p>Tap a dish to expand its details right below it.</p>
      </div>
      <MenuMeal id="breakfast" label="Breakfast Menu" sublabel="RAMBABU TIFFIN CENTER" items={menu.breakfast} active={active === "breakfast"} onChoose={() => goTo("breakfast")} onNext={() => goTo("lunch")} />
      <div className="meal-sequence">
        <span>MEAL 01 OF 02</span>
        <button className="button button-gold" onClick={() => goTo("lunch")}>Next: Lunch / Dinner →</button>
      </div>
      <MenuMeal id="lunch" label="Lunch / Dinner Menu" sublabel="LUNCH / DINNER SERVICE" items={menu.lunch} active={active === "lunch"} onChoose={() => goTo("breakfast")} onNext={() => goTo("lunch")} />
      <div className="meal-sequence meal-sequence-end">
        <span>MEAL 02 OF 02</span>
        <a className="button button-gold" href="#collector-card">Get a rewards card ↓</a>
      </div>
    </section>
  );
}

function MenuMeal({ id, label, sublabel, items, active, onChoose, onNext }: { id: "breakfast" | "lunch"; label: string; sublabel: string; items: typeof menu.breakfast | typeof menu.lunch; active: boolean; onChoose: () => void; onNext: () => void }) {
  return (
    <section className="meal" id={id} aria-labelledby={`${id}-title`}>
      <div className="meal-tabs" aria-label="Menu progression">
        <button className={id === "breakfast" && active ? "active" : ""} onClick={onChoose}>01&nbsp; Breakfast</button>
        <button className={id === "lunch" && active ? "active" : ""} onClick={onNext}>02&nbsp; Lunch / Dinner</button>
      </div>
      <div className="meal-heading">
        <div><p className="eyebrow">{sublabel}</p><h3 id={`${id}-title`}>{label}</h3></div>
        <span className="item-count">{items.length} ITEMS</span>
      </div>
      {id === "breakfast" && <p className="token-notice">Please take the token before placing your order.</p>}
      <div className="dish-stage">
        {items.map((item) => <DishCard key={item.name} {...item} />)}
      </div>
    </section>
  );
}
