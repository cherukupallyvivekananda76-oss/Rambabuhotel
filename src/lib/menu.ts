export type MenuItem = { name: string; price: number; description: string; image: string };

export const menu = {
  breakfast: [
    { name: "Bellam Tea (Single)", price: 10, description: "Tea sweetened with bellam (jaggery), served as a single cup.", image: "/assets/bellam-tea.webp" },
    { name: "Idly (2 Pc)", price: 25, description: "Two soft, steamed rice-and-lentil cakes.", image: "/assets/idly-2.webp" },
    { name: "Idly (3 Pc)", price: 40, description: "Three soft, steamed rice-and-lentil cakes.", image: "/assets/idly-3.webp" },
    { name: "Idly (4 Pc)", price: 50, description: "Four soft, steamed rice-and-lentil cakes.", image: "/assets/idly-4.webp" },
    { name: "Wada (4 Pc)", price: 50, description: "Four crisp, savoury lentil fritters.", image: "/assets/wada.webp" },
    { name: "Bonda (4 Pc)", price: 50, description: "Four golden Mysore bondas, crisp outside and soft inside.", image: "/assets/bonda-leaf.webp" },
    { name: "Puri (4 Pc)", price: 50, description: "Four puffed, deep-fried wheat flatbreads.", image: "/assets/puri.webp" },
    { name: "Onion Dosa", price: 50, description: "A thin, crisp dosa topped with chopped onion.", image: "/assets/onion-dosa.webp" },
    { name: "Masala Dosa", price: 50, description: "A crisp dosa folded around a spiced potato filling.", image: "/assets/masala-dosa.webp" },
    { name: "Egg Dosa", price: 60, description: "A dosa cooked with a single egg.", image: "/assets/egg-dosa.webp" },
    { name: "Double Egg Dosa", price: 70, description: "A crisp dosa with two eggs spread and cooked across the surface.", image: "/assets/double-egg-dosa-leaf.webp" },
  ] satisfies MenuItem[],
  lunch: [
    { name: "Chicken Biryani (Single)", price: 140, description: "Fragrant rice layered with chicken and warm spices.", image: "/assets/chicken-biryani-leaf.webp" },
    { name: "White Rice with Chicken Curry", price: 120, description: "Steamed white rice served with chicken curry.", image: "/assets/rice-chicken-curry.webp" },
    { name: "Meals", price: 100, description: "A South Indian meal with rice and assorted accompaniments.", image: "/assets/meals.webp" },
    { name: "Chicken Curry (Single)", price: 80, description: "A single serving of chicken curry.", image: "/assets/chicken-curry-single.webp" },
    { name: "Chicken Curry (Plate)", price: 120, description: "A plate of chicken curry to share or enjoy with a meal.", image: "/assets/chicken-curry-plate.webp" },
    { name: "Chapathi (Plate)", price: 50, description: "Fresh chapathi served as a plate.", image: "/assets/chapathi-plate.webp" },
    { name: "Parota (Plate)", price: 60, description: "Flaky parota served as a plate.", image: "/assets/parota-plate.webp" },
    { name: "Boiled Egg", price: 15, description: "A boiled egg served with your meal.", image: "/assets/boiled-egg.webp" },
  ] satisfies MenuItem[],
};
