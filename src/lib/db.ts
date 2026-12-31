import { 
  supabase, 
  isSupabaseConfigured, 
  type Product, 
  type ProductVariant, 
  type QuizLead,
  type InventorySummary,
  type Order,
  type OrderItem,
  type Review,
  type CustomerProfile,
  type ProductReel
} from './supabase';
import { PRODUCT_LAB_DETAILS } from './labReports';
import { getAccountSession } from './accountSession';
import { safeMediaUrl } from './html';

export type { Order, OrderItem, InventorySummary, Review, CustomerProfile, ProductReel };

// Helper function to strip any redundant "ManNeeds " prefix from product names
export function cleanProductName(name: string): string {
  if (!name) return '';
  return name.replace(/^ManNeeds\s+/i, '').trim();
}

// All 23 real products from inventory with product-to-product customizable weight variants
export const DEFAULT_PRODUCTS: Product[] = [
  {
    id: 1,
    name: 'Peri Peri Snacks',
    category: 'Healthy Snacks',
    flavour: 'Fiery Peri Peri',
    price: '₹150',
    originalPrice: '₹150',
    discount: '',
    rating: 0,
    reviews: '0',
    badge: 'Hot Seller',
    desc: 'Crispy roasted superfood snacks dusted with zesty African bird’s eye chilli and aromatic herbs. Zero trans fat.',
    stockQuantity: 45,
    inStock: true,
    folder: '1-peri-peri-snacks',
    image: '',
    images: [],
    videos: [],
    variants: [{ weight: '100g', price: '₹150', originalPrice: '₹150', stock: 30 }, { weight: '200g', price: '₹280', originalPrice: '₹280', stock: 15 }]
  },
  {
    id: 2,
    name: 'Chat Masala Snacks',
    category: 'Healthy Snacks',
    flavour: 'Tangy Desi Chat',
    price: '₹150',
    originalPrice: '₹150',
    discount: '',
    rating: 0,
    reviews: '0',
    badge: 'Customer Favorite',
    desc: 'Crunchy roasted wholesome snacks coated in tangy Himalayan black salt, dry mango, and roasted cumin.',
    stockQuantity: 43,
    inStock: true,
    folder: '2-chat-masala-snacks',
    image: '',
    images: [],
    videos: [],
    variants: [{ weight: '100g', price: '₹150', originalPrice: '₹150', stock: 30 }, { weight: '200g', price: '₹280', originalPrice: '₹280', stock: 15 }]
  },
  {
    id: 3,
    name: 'Salted Snacks',
    category: 'Healthy Snacks',
    flavour: 'Classic Pink Salt',
    price: '₹150',
    originalPrice: '₹150',
    discount: '',
    rating: 0,
    reviews: '0',
    badge: 'Clean Munch',
    desc: 'Lightly roasted everyday crunch seasoned with pure mineral-rich pink Himalayan rock salt. Guilt-free snacking.',
    stockQuantity: 17,
    inStock: true,
    folder: '3-salted-snacks',
    image: '',
    images: [],
    videos: [],
    variants: [{ weight: '100g', price: '₹150', originalPrice: '₹150', stock: 30 }, { weight: '200g', price: '₹280', originalPrice: '₹280', stock: 15 }]
  },
  {
    id: 4,
    name: 'Mango Candy',
    category: 'Real Fruit Candies',
    flavour: 'Alphonso Mango',
    price: '₹100',
    originalPrice: '₹100',
    discount: '',
    rating: 0,
    reviews: '0',
    badge: 'Only 8 Left!',
    desc: 'Chewy, burst-in-your-mouth natural fruit bites made from 100% real sun-ripened mango pulp. Zero gelatin.',
    stockQuantity: 8,
    inStock: true,
    folder: '4-mango-candy',
    image: '',
    images: [],
    videos: [],
    variants: [
      { weight: '100g', price: '₹100', originalPrice: '₹100', stock: 5 },
      { weight: '200g', price: '₹200', originalPrice: '₹200', stock: 3 }
    ]
  },
  {
    id: 8,
    name: 'Dried Mango Slices',
    category: 'Dried Fruit Chips',
    flavour: 'Sweet Alphonso Slices',
    price: '₹100',
    originalPrice: '₹100',
    discount: '',
    rating: 0,
    reviews: '0',
    badge: 'Bestseller Crunch',
    desc: 'Made with pure ripe mango, gently dried with cane sugar and a little lemon juice to naturally keep fungus and moulds away—100% oil-free.',
    stockQuantity: 51,
    inStock: true,
    folder: '8-dried-mango-chips',
    image: '',
    images: [],
    videos: [],
    variants: [{ weight: '100g', price: '₹100', originalPrice: '₹100', stock: 30 }, { weight: '200g', price: '₹200', originalPrice: '₹200', stock: 25 }]
  },
  {
    id: 9,
    name: 'Dried Jackfruit Slices',
    category: 'Dried Fruit Chips',
    flavour: 'Golden Kathal Slices',
    price: '₹100',
    originalPrice: '₹100',
    discount: '',
    rating: 0,
    reviews: '0',
    badge: 'Mega Stocked (111)',
    desc: 'Made with pure ripe jackfruit, gently dried with cane sugar and a little lemon juice to naturally keep fungus and moulds away—100% oil-free.',
    stockQuantity: 111,
    inStock: true,
    folder: '9-dried-jackfruit-chips',
    image: '',
    images: [],
    videos: [],
    variants: [{ weight: '100g', price: '₹100', originalPrice: '₹100', stock: 30 }, { weight: '200g', price: '₹200', originalPrice: '₹200', stock: 25 }]
  },
  {
    id: 11,
    name: 'Amchur Powder',
    category: 'Herbal & Superfood Powders',
    flavour: 'Pure Raw Amchur',
    price: '₹200',
    originalPrice: '₹200',
    discount: '',
    rating: 0,
    reviews: '0',
    badge: 'Kitchen Staple',
    desc: '100% pure raw unrefined mango powder. Perfect for digestive detox drinks, morning tonics, and tangy recipes.',
    stockQuantity: 120,
    inStock: true,
    folder: '11-mango-powder',
    image: '',
    images: [],
    videos: [],
    variants: [{ weight: '150g', price: '₹200', originalPrice: '₹200', stock: 20 }]
  },
  {
    id: 12,
    name: 'Thankuni Powder',
    category: 'Herbal & Superfood Powders',
    flavour: 'Gotu Kola Leaf Extract',
    price: '₹200',
    originalPrice: '₹200',
    discount: '',
    rating: 0,
    reviews: '0',
    badge: 'Only 2 In Stock!',
    desc: 'Rare organic Thankuni (Centella Asiatica / Gotu Kola) leaf powder. Ancient Ayurvedic botanical for gut lining & mental focus.',
    stockQuantity: 2,
    inStock: true,
    folder: '12-thankuni-powder',
    image: '',
    images: [],
    videos: [],
    variants: [{ weight: '150g', price: '₹200', originalPrice: '₹200', stock: 20 }]
  },
  {
    id: 13,
    name: 'Chalkumro Powder',
    category: 'Herbal & Superfood Powders',
    flavour: 'Pure Ash Gourd Alkaline',
    price: '₹220',
    originalPrice: '₹220',
    discount: '',
    rating: 0,
    reviews: '0',
    badge: 'Daily Detox',
    desc: '100% pure dehydrated Ash Gourd (Winter Melon) powder. Highly alkalising, calming morning elixir for acidity relief.',
    stockQuantity: 76,
    inStock: true,
    folder: '13-chalkumro-powder',
    image: '',
    images: [],
    videos: [],
    variants: [{ weight: '150g', price: '₹220', originalPrice: '₹220', stock: 20 }]
  },
  {
    id: 14,
    name: 'Kagji Lemon Powder',
    category: 'Herbal & Superfood Powders',
    flavour: 'Zesty Citrus Vitamin C',
    price: '₹200',
    originalPrice: '₹200',
    discount: '',
    rating: 0,
    reviews: '0',
    badge: 'Vitamin C Boost',
    desc: 'Spray-dried natural whole lemon extract powder. Instant refreshing citrus hydration and daily antioxidant support.',
    stockQuantity: 11,
    inStock: true,
    folder: '14-lemon-powder',
    image: '',
    images: [],
    videos: [],
    variants: [{ weight: '150g', price: '₹200', originalPrice: '₹200', stock: 20 }]
  },
  {
    id: 15,
    name: 'Moringa Powder',
    category: 'Herbal & Superfood Powders',
    flavour: 'Miracle Leaf Green',
    price: '₹200',
    originalPrice: '₹200',
    discount: '',
    rating: 0,
    reviews: '0',
    badge: 'Superfood Powerhouse',
    desc: 'Organically cultivated whole drumstick tree (Moringa Oleifera) green leaf powder. 7x more Vitamin C than oranges.',
    stockQuantity: 24,
    inStock: true,
    folder: '15-moringa-powder',
    image: '',
    images: [],
    videos: [],
    variants: [{ weight: '100g', price: '₹200', originalPrice: '₹200', stock: 25 }]
  },
  {
    id: 17,
    name: 'Okra Powder',
    category: 'Herbal & Superfood Powders',
    flavour: 'Pure Ladyfinger Extract',
    price: '₹200',
    originalPrice: '₹200',
    discount: '',
    rating: 0,
    reviews: '0',
    badge: 'Blood Sugar & Fiber',
    desc: '100% dehydrated green Okra (Bhindi) pod powder. Rich in natural mucilage and dietary fiber for optimal digestive balance.',
    stockQuantity: 30,
    inStock: true,
    folder: '17-okra-powder',
    image: '',
    images: [],
    videos: [],
    variants: [{ weight: '150g', price: '₹200', originalPrice: '₹200', stock: 20 }]
  },
  {
    id: 18,
    name: 'Kulekhara Powder',
    category: 'Herbal & Superfood Powders',
    flavour: 'Ayurvedic Iron Elixir',
    price: '₹200',
    originalPrice: '₹200',
    discount: '',
    rating: 0,
    reviews: '0',
    badge: 'Hemoglobin Booster',
    desc: 'Potent wild Kulekhara (Hygrophila spinosa) leaf powder. Celebrated in traditional wellness for boosting natural iron and hemoglobin levels.',
    stockQuantity: 45,
    inStock: true,
    folder: '18-kulekhara-powder',
    image: '',
    images: [],
    videos: [],
    variants: [{ weight: '100g', price: '₹200', originalPrice: '₹200', stock: 20 }]
  },
  {
    id: 19,
    name: 'Chalta Powder',
    category: 'Herbal & Superfood Powders',
    flavour: 'Elephant Apple Tang',
    price: '₹250',
    originalPrice: '₹250',
    discount: '',
    rating: 0,
    reviews: '0',
    badge: 'Traditional Digestive',
    desc: 'Sun-dried and powdered wild Chalta (Elephant Apple / Dillenia indica). Abundant in natural fruit tannins, antioxidants, and vitamin C.',
    stockQuantity: 25,
    inStock: true,
    folder: '19-chalta-powder',
    image: '',
    images: [],
    videos: [],
    variants: [{ weight: '150g', price: '₹250', originalPrice: '₹250', stock: 20 }]
  },
  {
    id: 20,
    name: 'Protein & Vitamin Powder',
    category: 'Herbal & Superfood Powders',
    flavour: 'Vanilla Malt Berry',
    price: '₹200',
    originalPrice: '₹200',
    discount: '',
    rating: 0,
    reviews: '0',
    badge: 'Complete Daily Nutrition',
    desc: 'Plant-powered complete multi-protein blend enriched with 21 essential micronutrients, vitamins, and minerals. Zero lactose & zero bloating.',
    stockQuantity: 50,
    inStock: true,
    folder: '20-protein-and-vitamin-powder',
    image: '',
    images: [],
    videos: [],
    variants: [{ weight: '100g', price: '₹200', originalPrice: '₹200', stock: 25 }]
  },
  {
    id: 21,
    name: 'Amla Powder',
    category: 'Herbal & Superfood Powders',
    flavour: 'Pure Indian Gooseberry',
    price: '₹325',
    originalPrice: '₹325',
    discount: '',
    rating: 0,
    reviews: '0',
    badge: 'Vitamin C Powerhouse',
    desc: '100% oil-free dehydrated raw organic Amla fruit powder. Packed with high-bioavailability vitamin C, polyphenols, and collagen-boosting antioxidants.',
    stockQuantity: 60,
    inStock: true,
    folder: '21-amla-powder',
    image: '',
    images: [],
    videos: [],
    variants: [{ weight: '200g', price: '₹325', originalPrice: '₹325', stock: 20 }]
  },
  {
    id: 22,
    name: 'Premium Honey',
    category: 'Raw Honey & Pure Elixirs',
    flavour: 'Wild Sundarban Floral',
    price: '₹95',
    originalPrice: '₹95',
    discount: '',
    rating: 0,
    reviews: '0',
    badge: '100% Pure Forest Raw',
    desc: 'Unprocessed, unpasteurized natural wild forest honey. Retains all natural pollen, enzymes, and medicinal antibacterial properties.',
    stockQuantity: 40,
    inStock: true,
    folder: '22-premium-honey',
    image: '',
    images: [],
    videos: [],
    variants: [{ weight: '100g', price: '₹95', originalPrice: '₹95', stock: 20 }, { weight: '400g', price: '₹350', originalPrice: '₹350', stock: 15 }]
  },
  {
    id: 23,
    name: 'Pure Ajwain Honey',
    category: 'Raw Honey & Pure Elixirs',
    flavour: 'Ajwain Blossom Nectar',
    price: '₹115',
    originalPrice: '₹115',
    discount: '',
    rating: 0,
    reviews: '0',
    badge: 'Acidity & Digestion',
    desc: 'Unprocessed, unheated raw monofloral honey harvested from blooming Ajwain (Carom) fields. Powerful natural digestive aid that soothes acidity, cough, and throat irritation.',
    stockQuantity: 35,
    inStock: true,
    folder: '23-pure-ajwain-honey',
    image: '',
    images: [],
    videos: [],
    variants: [{ weight: '100g', price: '₹115', originalPrice: '₹115', stock: 20 }, { weight: '400g', price: '₹400', originalPrice: '₹400', stock: 15 }]
  },
  {
    id: 25,
    name: 'Gotu Kola Powder',
    category: 'Herbal & Superfood Powders',
    flavour: 'Pure Centella Asiatica Leaf',
    price: '₹200',
    originalPrice: '₹200',
    discount: '',
    rating: 0,
    reviews: '0',
    badge: 'Cognitive & Wellness Herb',
    desc: '100% oil-free shade-dried Gotu Kola (Centella asiatica) leaf powder. Traditional adaptogenic herb supporting mental clarity, calm focus, and skin vitality.',
    stockQuantity: 30,
    inStock: true,
    folder: '25-gotu-kola-powder',
    image: '',
    images: [],
    videos: [],
    variants: [{ weight: '150g', price: '₹200', originalPrice: '₹200', stock: 25 }]
  },
  {
    id: 26,
    name: 'CTC Premium Tea',
    category: 'Artisanal Indian Teas',
    flavour: 'Strong Assam CTC Granules',
    price: '₹100',
    originalPrice: '₹100',
    discount: '',
    rating: 0,
    reviews: '0',
    badge: 'Strong Daily Brew',
    desc: 'Full-bodied Assam CTC granules crafted for brisk, malty morning chai with rich colour and aroma.',
    stockQuantity: 30,
    inStock: true,
    folder: '26-ctc-premium-tea',
    image: '',
    images: [],
    videos: [],
    ingredients: '100% Pure Assam CTC Tea',
    variants: [{ weight: '100g', price: '₹100', originalPrice: '₹100', stock: 30 }]
  },
  {
    id: 27,
    name: 'CTC Maharaja Tea',
    category: 'Artisanal Indian Teas',
    flavour: 'Royal Reserve Assam CTC',
    price: '₹185',
    originalPrice: '₹185',
    discount: '',
    rating: 0,
    reviews: '0',
    badge: 'Royal Assam Blend',
    desc: 'Select-garden Assam CTC blend delivering a bold, creamy cup with lingering warmth and classic spice-ready strength.',
    stockQuantity: 30,
    inStock: true,
    folder: '27-ctc-maharaja-tea',
    image: '',
    images: [],
    videos: [],
    ingredients: '100% Select-Garden Assam CTC Tea',
    variants: [{ weight: '100g', price: '₹185', originalPrice: '₹185', stock: 25 }]
  },
  {
    id: 30,
    name: 'Darjeeling Premium — Small Leaf',
    category: 'Artisanal Indian Teas',
    flavour: 'BOP Small Leaf Grade',
    price: '₹75',
    originalPrice: '₹75',
    discount: '',
    rating: 0,
    reviews: '0',
    badge: 'BOP Small Leaf',
    desc: 'Broken Orange Pekoe (BOP) small-leaf Darjeeling tea that infuses quickly with crisp muscatel character and balanced briskness.',
    stockQuantity: 30,
    inStock: true,
    folder: '30-darjeeling-premium-small-leaf',
    image: '',
    images: [],
    videos: [],
    ingredients: '100% Darjeeling BOP Small Leaf Tea',
    variants: [{ weight: '50g', price: '₹75', originalPrice: '₹75', stock: 30 }]
  },
  {
    id: 31,
    name: 'Darjeeling Premium — Big Leaf',
    category: 'Artisanal Indian Teas',
    flavour: 'FOP Big Leaf Grade',
    price: '₹195',
    originalPrice: '₹195',
    discount: '',
    rating: 0,
    reviews: '0',
    badge: 'FOP Big Leaf',
    desc: 'Flowery Orange Pekoe (FOP) big-leaf Darjeeling tea offering a smooth, aromatic steep with sweet floral complexity.',
    stockQuantity: 30,
    inStock: true,
    folder: '31-darjeeling-premium-big-leaf',
    image: '',
    images: [],
    videos: [],
    ingredients: '100% Darjeeling FOP Big Leaf Tea',
    variants: [{ weight: '100g', price: '₹195', originalPrice: '₹195', stock: 25 }]
  },
  {
    id: 33,
    name: 'Turmeric Powder',
    category: 'Herbal & Superfood Powders',
    flavour: 'Golden Curcumin Root',
    price: '₹285',
    originalPrice: '₹285',
    discount: '',
    rating: 0,
    reviews: '0',
    badge: 'Anti-Inflammatory Root',
    desc: '100% pure, oil-free dehydrated turmeric root powder (Curcuma longa). NABL lab tested per 100g: 352.97 kcal, 6.89g protein, 72.6g carbs, 19.82g dietary fibre, 3.89g fat, 32.57mg iron, 146mg calcium & 14.02mg vitamin C.',
    stockQuantity: 30,
    inStock: true,
    folder: '33-turmeric-powder',
    image: '',
    images: [],
    videos: [],
    ingredients: '100% Pure Dehydrated Turmeric Root (Curcuma longa), Oil-Free',
    purity_processing: 'Slow-dehydrated at low temperature and finely stone-milled; zero artificial colours, fillers, or oil',
    nutrition_info: {
      energy_kcal: 352.97,
      protein_g: 6.89,
      carbohydrates_g: 72.60,
      dietary_fibre_g: 19.82,
      total_fat_g: 3.89,
      iron_mg: 32.57,
      calcium_mg: 146.0,
      vitamin_c_mg: 14.02,
      added_sugar_g: 0
    },
    variants: [{ weight: '150g', price: '₹285', originalPrice: '₹285', stock: 25 }]
  },
  {
    id: 34,
    name: 'Curry Leaves Powder',
    category: 'Herbal & Superfood Powders',
    flavour: 'Aromatic Kadi Patta Leaf',
    price: '₹200',
    originalPrice: '₹200',
    discount: '',
    rating: 0,
    reviews: '0',
    badge: 'Iron & Calcium Rich',
    desc: '100% pure shade-dried curry leaves powder (Murraya koenigii), zero oil or fillers. NABL lab tested per 100g: 373.8 kcal, 19.48g protein, 57.32g carbs, and 7.4g fat (0g trans fat, 0g added sugar). Heavy metals: Not Detected.',
    stockQuantity: 30,
    inStock: true,
    folder: '34-curry-leaves-powder',
    image: '',
    images: [],
    videos: [],
    ingredients: '100% Pure Shade-Dried Curry Leaves (Murraya koenigii), Oil-Free',
    purity_processing: 'Gentle shade-dehydrated leaves preserving natural chlorophyll, iron, calcium, and volatile aroma; zero oil or preservatives',
    nutrition_info: {
      energy_kcal: 373.80,
      protein_g: 19.48,
      carbohydrates_g: 57.32,
      dietary_fibre_g: 0,
      total_fat_g: 7.40,
      added_sugar_g: 0
    },
    variants: [{ weight: '100g', price: '₹200', originalPrice: '₹200', stock: 25 }]
  },
  {
    id: 35,
    name: 'Green Chili Powder',
    category: 'Herbal & Superfood Powders',
    flavour: 'Crisp Dehydrated Hari Mirch',
    price: '₹200',
    originalPrice: '₹200',
    discount: '',
    rating: 0,
    reviews: '0',
    badge: 'Capsaicin & Fibre Boost',
    desc: '100% pure dehydrated green chili powder (Capsicum annuum) with vibrant heat and zero artificial colours. Per 100g (USDA): 282 kcal, 13.5g protein, 49.7g carbs (34.8g dietary fibre), and 14.3g natural fat. Rich in capsaicin and carotenoids studied by NIH for supporting thermogenic metabolism, gut motility, antioxidant defense, and low-sodium flavouring.',
    stockQuantity: 30,
    inStock: true,
    folder: '35-green-chili-powder',
    image: '',
    images: [],
    videos: [],
    ingredients: '100% Pure Dehydrated Green Chili (Capsicum annuum), Oil-Free',
    purity_processing: 'Gently dehydrated whole green chilies milled without salt, oil, or synthetic dyes',
    nutrition_info: {
      energy_kcal: 282,
      protein_g: 13.5,
      carbohydrates_g: 49.7,
      dietary_fibre_g: 34.8,
      total_fat_g: 14.3,
      added_sugar_g: 0
    },
    variants: [{ weight: '100g', price: '₹200', originalPrice: '₹200', stock: 25 }]
  },
  {
    id: 36,
    name: 'Beetroot Powder',
    category: 'Herbal & Superfood Powders',
    flavour: 'Pure Dehydrated Red Beetroot',
    price: '₹200',
    originalPrice: '₹200',
    discount: '',
    rating: 0,
    reviews: '0',
    badge: 'NABL Tested · Stamina & Iron',
    desc: '100% pure, oil-free dehydrated red beetroot powder (Beta vulgaris). Per 100g (NABL Lab Tested): 355 kcal, 12.38g protein, 73.52g carbs (21.53g dietary fibre), 3.0g fat, 6.4mg iron, and 128mg calcium. Rich in natural dietary nitrates and betalain antioxidants studied for supporting nitric-oxide blood flow, stamina, and cardiovascular wellness.',
    stockQuantity: 30,
    inStock: true,
    folder: '36-beetroot-powder',
    image: '',
    images: [],
    videos: [],
    ingredients: '100% Dehydrated Red Beetroot, Oil-Free',
    purity_processing: 'Slow-dehydrated at low temperature to preserve natural betalains, nitrates, and dietary fibre; zero oil, colours, or fillers',
    nutrition_info: {
      energy_kcal: 355,
      protein_g: 12.38,
      carbohydrates_g: 73.52,
      dietary_fibre_g: 21.53,
      total_fat_g: 3.0,
      added_sugar_g: 0,
      calcium_mg: 128,
      iron_mg: 6.4
    },
    variants: [{ weight: '150g', price: '₹200', originalPrice: '₹200', stock: 25 }]
  },
  {
    id: 37,
    name: 'Ginger Powder',
    category: 'Herbal & Superfood Powders',
    flavour: 'Pure Sun-Dried Sonth Root',
    price: '₹235',
    originalPrice: '₹235',
    discount: '',
    rating: 0,
    reviews: '0',
    badge: 'Digestion & Immunity',
    desc: '100% pure, oil-free dehydrated ginger root powder (Zingiber officinale / Sonth). Per 100g (USDA): 335 kcal, 8.98g protein, 71.62g carbs, 14.1g dietary fibre, and 4.24g fat. Rich in bioactive gingerols and shogaols studied by NIH/NCCIH for easing nausea, supporting gastric digestion, and providing natural anti-inflammatory & antioxidant benefits.',
    stockQuantity: 30,
    inStock: true,
    folder: '37-ginger-powder',
    image: '',
    images: [],
    videos: [],
    ingredients: '100% Pure Dehydrated Ginger Root (Zingiber officinale), Oil-Free',
    purity_processing: 'Carefully washed, peeled, and gently dehydrated ginger root milled without oil, preservatives, or anti-caking agents',
    nutrition_info: {
      energy_kcal: 335,
      protein_g: 8.98,
      carbohydrates_g: 71.62,
      dietary_fibre_g: 14.1,
      total_fat_g: 4.24,
      added_sugar_g: 0
    },
    variants: [{ weight: '100g', price: '₹235', originalPrice: '₹235', stock: 25 }]
  },
  {
    id: 38,
    name: 'Dried Mixed Fruit Chips',
    category: 'Healthy Snacks',
    flavour: 'Assorted Crisp Fruit Medley',
    price: '₹150',
    originalPrice: '₹150',
    discount: '',
    rating: 0,
    reviews: '0',
    badge: 'Oil-Free Crunch',
    desc: '100% oil-free dehydrated assorted fruit chips with natural sweetness and crisp crunch—no palm oil or artificial flavours.',
    stockQuantity: 40,
    inStock: true,
    folder: '38-dried-mixed-fruit-chips',
    image: '',
    images: [],
    videos: [],
    ingredients: 'Assorted Dehydrated Real Fruits, Oil-Free',
    variants: [{ weight: '100g', price: '₹150', originalPrice: '₹150', stock: 25 }, { weight: '200g', price: '₹280', originalPrice: '₹280', stock: 15 }]
  },
  {
    id: 39,
    name: 'Ashgourd Powder',
    category: 'Herbal & Superfood Powders',
    flavour: 'Pure Dehydrated Ash Gourd (Benincasa hispida)',
    price: '₹220',
    originalPrice: '₹220',
    discount: '',
    rating: 0,
    reviews: '0',
    badge: 'Cooling & Alkaline',
    desc: '100% pure, oil-free dehydrated ash gourd (winter melon / Benincasa hispida) powder. Light, cooling, and rich in natural fibre for morning wellness drinks, smoothies, and soups.',
    stockQuantity: 25,
    inStock: true,
    folder: '39-ashgourd-powder',
    image: '',
    images: [],
    videos: [],
    ingredients: '100% Pure Dehydrated Ash Gourd (Benincasa hispida), Oil-Free',
    variants: [{ weight: '150g', price: '₹220', originalPrice: '₹220', stock: 25 }]
  },
  {
    id: 40,
    name: 'Banana Pulp',
    category: 'Dried Fruit Chips',
    flavour: 'Pure Dehydrated Ripe Banana',
    price: '₹100',
    originalPrice: '₹100',
    discount: '',
    rating: 0,
    reviews: '0',
    badge: 'Natural Energy',
    desc: '100% pure dehydrated ripe banana pulp with rich natural sweetness and potassium—zero oil, zero artificial colours, great for snacking, smoothies, and baking.',
    stockQuantity: 30,
    inStock: true,
    folder: '40-banana-pulp',
    image: '',
    images: [],
    videos: [],
    ingredients: '100% Pure Dehydrated Ripe Banana Pulp, Oil-Free',
    variants: [{ weight: '100g', price: '₹100', originalPrice: '₹100', stock: 30 }]
  },
  {
    id: 41,
    name: 'Mixed Fruit Candy',
    category: 'Real Fruit Candies',
    flavour: 'Assorted Real Fruit Bites',
    price: '₹40',
    originalPrice: '₹40',
    discount: '',
    rating: 0,
    reviews: '0',
    badge: 'Pocket Pack & Jar',
    desc: 'Chewy, naturally fruity candy bites made from assorted real fruits dried with cane sugar and a touch of lemon juice to stay fresh naturally.',
    stockQuantity: 50,
    inStock: true,
    folder: '41-mixed-fruit-candy',
    image: '',
    images: [],
    videos: [],
    ingredients: 'Assorted Real Fruits, Cane Sugar, Little Lemon Juice',
    variants: [{ weight: '40g', price: '₹40', originalPrice: '₹40', stock: 30 }, { weight: '100g Jar', price: '₹100', originalPrice: '₹100', stock: 20 }]
  },
  {
    id: 42,
    name: 'Green Tea',
    category: 'Artisanal Indian Teas',
    flavour: 'Whole Leaf Antioxidant Brew',
    price: '₹110',
    originalPrice: '₹110',
    discount: '',
    rating: 0,
    reviews: '0',
    badge: 'Pure Green Leaf',
    desc: 'Light, refreshing whole-leaf Indian green tea rich in natural antioxidants with a clean, crisp finish and zero bitterness.',
    stockQuantity: 30,
    inStock: true,
    folder: '42-green-tea',
    image: '',
    images: [],
    videos: [],
    ingredients: '100% Pure Indian Green Tea Leaves',
    variants: [{ weight: '50g', price: '₹110', originalPrice: '₹110', stock: 30 }]
  },
  {
    id: 43,
    name: 'Organic Tea',
    category: 'Artisanal Indian Teas',
    flavour: 'Pure Single-Origin Organic Leaf',
    price: '₹195',
    originalPrice: '₹195',
    discount: '',
    rating: 0,
    reviews: '0',
    badge: 'Organic Leaf',
    desc: 'Naturally cultivated organic Indian tea harvested without synthetic pesticides for a smooth, aromatic, chemical-free cup.',
    stockQuantity: 30,
    inStock: true,
    folder: '43-organic-tea',
    image: '',
    images: [],
    videos: [],
    ingredients: '100% Pure Organic Indian Tea Leaves',
    variants: [{ weight: '50g', price: '₹195', originalPrice: '₹195', stock: 30 }]
  }
];

/**
 * Fetch products from Supabase 'products' table with fallback
 */
export async function getProducts(): Promise<Product[]> {
  if (!isSupabaseConfigured) {
    return DEFAULT_PRODUCTS;
  }

  try {
    const [{ data, error }, { data: stock }] = await Promise.all([
      supabase.from('products').select('*').order('id', { ascending: true }),
      supabase.rpc('catalog_stock')
    ]);

    if (error || !data) {
      if (error) console.warn('[Supabase] Products query error:', error.message);
      return DEFAULT_PRODUCTS;
    }

    const availability = new Map<number, { total: number; packs: Map<string, number> }>();
    for (const row of stock || []) {
      const id = Number(row.id);
      let item = availability.get(id);
      if (!item) {
        item = { total: Number(row.product_available), packs: new Map() };
        availability.set(id, item);
      }
      item.packs.set(String(row.weight || '').trim(), Number(row.pack_available));
    }
    const mapped = data.map((item: any) => {
      // Safely parse variants from Supabase
      let variants: ProductVariant[] = [];
      if (item.variants) {
        if (typeof item.variants === 'string') {
          try {
            variants = JSON.parse(item.variants);
          } catch {
            variants = [];
          }
        } else if (Array.isArray(item.variants)) {
          variants = item.variants;
        }
      }

      const available = availability.get(Number(item.id));
      const masterStock = available?.total ?? Number(item.stock_quantity ?? item.stock ?? 0);

      // If variants exist, normalize fields; if none, generate default variants
      if (variants && variants.length > 0) {
        variants = variants.map((v: any) => ({
          weight: v.weight || '100g',
          price: v.price || item.price,
          originalPrice: v.originalPrice || v.original_price || item.original_price,
          stock: available?.packs.get(String(v.weight || '100g').trim()) ?? Math.min(masterStock, Number(v.stock ?? masterStock))
        }));
      } else {
        variants = [{ weight: '100g', price: item.price, originalPrice: item.original_price, stock: masterStock }];
      }

      const defaultProd = DEFAULT_PRODUCTS.find((p) => p.id === item.id);
      const hasManagedGallery = item.staff_edited === true && Array.isArray(item.images);
      const existingImages = hasManagedGallery
        ? item.images.map(safeMediaUrl).filter(Boolean)
        : (item.images && Array.isArray(item.images) && item.images.length > 0
          ? item.images.map(safeMediaUrl).filter(Boolean)
          : ((item.image || item.image_url) ? [safeMediaUrl(item.image || item.image_url)].filter(Boolean) : (defaultProd?.images || [])));

      const staffImage = typeof item.staff_image_path === 'string'
        ? safeMediaUrl(supabase.storage.from('staff-product-images').getPublicUrl(item.staff_image_path).data.publicUrl)
        : '';
      const images = staffImage ? [...new Set([staffImage, ...existingImages])] : existingImages;

      const labDefault = PRODUCT_LAB_DETAILS[Number(item.id)];
      return {
        id: item.id,
        name: cleanProductName(item.name),
        category: item.category,
        flavour: item.flavour,
        price: item.price,
        originalPrice: item.original_price,
        discount: item.discount,
        rating: item.rating !== undefined && item.rating !== null ? Number(item.rating) : 0,
        reviews: item.reviews !== undefined && item.reviews !== null ? String(item.reviews) : '0',
        badge: item.badge,
        desc: item.staff_edited ? item.description : item.desc || item.description,
        stockQuantity: masterStock,
        inStock: item.in_stock !== false && (masterStock > 0),
        folder: defaultProd?.folder || `${item.id}-${cleanProductName(item.name).toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
        image: images[0] || item.image || item.image_url || '',
        images,
        staffImage,
        staffEdited: item.staff_edited === true && Array.isArray(item.images),
        videos: defaultProd?.videos || [],
        variants,
        ingredients: item.ingredients || labDefault?.ingredients,
        purity_processing: item.purity_processing || undefined,
        storage_shelf_life: item.storage_shelf_life || undefined,
        farm_origin: item.farm_origin || undefined,
        nutrition_info: item.nutrition_info || labDefault?.nutrition_info,
        lab_report: item.lab_report || labDefault?.lab_report
      };
    });

    const existingIds = new Set(mapped.map((p) => Number(p.id)));
    const missingDefaults = DEFAULT_PRODUCTS
      .filter((p) => !existingIds.has(Number(p.id)))
      .map((p) => ({
        ...p,
        ...(PRODUCT_LAB_DETAILS[p.id] || {})
      }));

    return [...mapped, ...missingDefaults];
  } catch (err) {
    console.error('[Supabase] Failed to fetch products:', err);
    return DEFAULT_PRODUCTS.map((p) => ({
      ...p,
      ...(PRODUCT_LAB_DETAILS[p.id] || {})
    }));
  }
}

/**
 * Save new newsletter subscriber in Supabase 'subscribers' table
 */
export async function addSubscriber(email: string, coupon = 'MANNEEDS15'): Promise<{ success: boolean; message: string }> {
  if (!isSupabaseConfigured) return { success: false, message: 'Subscriptions are temporarily unavailable.' };
  email = email.trim().toLowerCase();

  try {
    const { error } = await supabase
      .from('subscribers')
      .insert([{ email, coupon_code: coupon }]);

    if (error) {
      if (error.code === '23505') {
        return { success: true, message: 'You are already part of the ManNeeds Tribe! Coupon: MANNEEDS15' };
      }
      return { success: false, message: error.message };
    }

    return { success: true, message: 'Welcome to the ManNeeds Tribe! Use coupon MANNEEDS15 for 15% off.' };
  } catch (err: any) {
    return { success: false, message: err?.message || 'Failed to subscribe.' };
  }
}

/**
 * Record a Quiz Lead and recommendation in Supabase 'quiz_leads' table
 */
export async function saveQuizLead(lead: QuizLead): Promise<{ success: boolean; message: string }> {
  if (!isSupabaseConfigured) {
    return { success: true, message: 'Quiz response saved locally!' };
  }

  try {
    const { error } = await supabase
      .from('quiz_leads')
      .insert([lead]);

    if (error) return { success: false, message: error.message };
    return { success: true, message: 'Your personalized routine is ready!' };
  } catch (err: any) {
    return { success: false, message: err?.message || 'Failed to save quiz response.' };
  }
}

// ==============================================================================
// 3-TABLE INVENTORY MANAGEMENT & MATH FORMULA
// Formula: stock_items + new_stock_inventory - sold_items = available_quantity
// ==============================================================================

/**
 * Pure calculation helper: Initial Stock + New Stock - Sold Items = Available Quantity
 */
export function calculateAvailableStock(initialStock: number, newStock: number, soldItems: number): number {
  return Math.max(0, (Number(initialStock) || 0) + (Number(newStock) || 0) - (Number(soldItems) || 0));
}

/**
 * Add a new stock entry into Table 2: new_stock_inventory
 * Automatically updates available stock via PostgreSQL triggers!
 */
export async function addNewStock(params: {
  productId: number;
  variantWeight?: string;
  quantity: number;
  batchNumber?: string;
  supplier?: string;
  costPerUnit?: number;
  notes?: string;
}): Promise<{ success: boolean; data?: any; message: string }> {
  if (!isSupabaseConfigured) {
    return { success: false, message: 'Supabase is not configured in .env' };
  }
  if (!params.productId || params.quantity <= 0) {
    return { success: false, message: 'Valid product ID and positive quantity are required.' };
  }

  try {
    const account = await getAccountSession();
    if (!account) return { success: false, message: 'Sign in to manage inventory.' };
    const { data, error } = await account.client
      .from('new_stock_inventory')
      .insert([{
        product_id: params.productId,
        variant_weight: params.variantWeight || 'all',
        quantity: Math.floor(params.quantity),
        batch_number: params.batchNumber || null,
        supplier: params.supplier || null,
        cost_per_unit: params.costPerUnit || null,
        notes: params.notes || 'Inward stock batch'
      }])
      .select();

    if (error) return { success: false, message: error.message };
    return { success: true, data, message: `Successfully added ${params.quantity} units to new stock!` };
  } catch (err: any) {
    return { success: false, message: err?.message || 'Failed to add new stock' };
  }
}

/**
 * Record a sale entry into Table 3: sold_items
 * Automatically deducts from available stock via PostgreSQL triggers!
 */
export async function recordSoldItem(params: {
  productId: number;
  variantWeight?: string;
  quantity: number;
  orderId?: string;
  unitPrice?: number;
  notes?: string;
}): Promise<{ success: boolean; data?: any; message: string }> {
  if (!isSupabaseConfigured) {
    return { success: false, message: 'Supabase is not configured in .env' };
  }
  if (!params.productId || params.quantity <= 0) {
    return { success: false, message: 'Valid product ID and positive quantity are required.' };
  }

  try {
    const account = await getAccountSession();
    if (!account) return { success: false, message: 'Sign in to manage inventory.' };
    const { data, error } = await account.client
      .from('sold_items')
      .insert([{
        product_id: params.productId,
        variant_weight: params.variantWeight || 'all',
        quantity: Math.floor(params.quantity),
        order_id: params.orderId || null,
        unit_price: params.unitPrice || null,
        notes: params.notes || 'Direct sales deduction'
      }])
      .select();

    if (error) return { success: false, message: error.message };
    return { success: true, data, message: `Successfully recorded ${params.quantity} sold units!` };
  } catch (err: any) {
    return { success: false, message: err?.message || 'Failed to record sold item' };
  }
}

/**
 * Set or update initial opening baseline stock in Table 1: stock_items
 */
export async function updateInitialStock(params: {
  productId: number;
  variantWeight?: string;
  quantity: number;
  unitCost?: number;
  notes?: string;
}): Promise<{ success: boolean; data?: any; message: string }> {
  if (!isSupabaseConfigured) {
    return { success: false, message: 'Supabase is not configured in .env' };
  }
  if (!params.productId || params.quantity < 0) {
    return { success: false, message: 'Valid product ID and non-negative quantity are required.' };
  }

  try {
    const account = await getAccountSession();
    if (!account) return { success: false, message: 'Sign in to manage inventory.' };
    const { data, error } = await account.client
      .from('stock_items')
      .upsert({
        product_id: params.productId,
        variant_weight: params.variantWeight || 'all',
        quantity: Math.floor(params.quantity),
        unit_cost: params.unitCost || null,
        notes: params.notes || 'Opening baseline stock',
        updated_at: new Date().toISOString()
      }, { onConflict: 'product_id,variant_weight' })
      .select();

    if (error) return { success: false, message: error.message };
    return { success: true, data, message: `Initial stock updated to ${params.quantity} units!` };
  } catch (err: any) {
    return { success: false, message: err?.message || 'Failed to update initial stock' };
  }
}

// ==========================================
// VERIFIED CUSTOMER REVIEWS (SUPABASE)
// ==========================================

/**
 * Fetch published verified reviews from Supabase (never returns fake reviews)
 */
export async function getReviews(limit = 12): Promise<Review[]> {
  if (!isSupabaseConfigured) return [];
  try {
    const { data, error } = await supabase
      .from('reviews')
      .select('id,customer_name,city,product_name,rating,review_text,source,is_verified,is_published,created_at')
      .eq('is_verified', true)
      .eq('is_published', true)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error || !data) {
      return [];
    }
    return data as Review[];
  } catch {
    return [];
  }
}

/**
 * Submit a real post-delivery customer review into Supabase
 */
export async function submitReview(review: Omit<Review, 'id' | 'created_at'>): Promise<{ success: boolean; message: string }> {
  const account = await getAccountSession();
  if (!account) return { success: false, message: 'Sign in to review a delivered order.' };
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(review.order_id?.trim() || '')) {
    return { success: false, message: 'Open your delivered order in My Account to find its review link.' };
  }
  const { error } = await account.client.rpc('submit_delivered_review', {
    p_order_id: review.order_id?.trim(),
    p_product_name: review.product_name,
    p_rating: review.rating,
    p_review_text: review.review_text,
    p_customer_name: review.customer_name,
    p_city: review.city || ''
  });
  return error
    ? { success: false, message: error.message }
    : { success: true, message: 'Thank you! Your verified review is now live.' };
}

const firebaseProfileColumns = [
  'firebase_uid', 'username', 'full_name', 'email', 'phone', 'avatar_url', 'provider', 'shipping_address', 'landmark',
  'address_type', 'city', 'state', 'pincode', 'alt_phone', 'dietary_pref', 'whatsapp_opt_in', 'gstin'
].join(',');

export function deriveUsername(
  username?: string | null,
  fallbackName?: string | null,
  email?: string | null
): string {
  const custom = (username || '').trim();
  if (custom) return custom.slice(0, 40);
  const full = (fallbackName || '').trim();
  if (full) return full.split(/\s+/)[0].slice(0, 40);
  const mail = (email || '').trim();
  if (mail.includes('@')) return mail.split('@')[0].slice(0, 40);
  return '';
}

const customerOrderColumns = 'id,customer_name,customer_phone,customer_email,shipping_address,city,state,pincode,payment_method,payment_status,subtotal,discount_amount,discount_code,shipping_fee,total_amount,items,status,awb_code,courier_name,tracking_url,created_at';

export async function getCustomerProfile(): Promise<CustomerProfile | null> {
  try {
    const account = await getAccountSession();
    if (!account) return null;
    const user = account.session?.user;
    const firebaseUser = account.firebaseUser;
    const { client } = account;
    const fallback: CustomerProfile = {
      id: user?.id || firebaseUser?.uid || '',
      full_name: user?.user_metadata?.full_name || user?.user_metadata?.name || firebaseUser?.displayName || '',
      email: user?.email || firebaseUser?.email || '',
      phone: user?.phone || firebaseUser?.phoneNumber || '',
      avatar_url: user?.user_metadata?.avatar_url || user?.user_metadata?.picture || firebaseUser?.photoURL || '',
      provider: user?.app_metadata?.provider || (firebaseUser?.phoneNumber ? 'phone' : 'google')
    };
    const [{ data: profile }, { data: membership }] = await Promise.all([
      user
        ? client.from('customers').select('*').eq('id', user.id).maybeSingle()
        : client.from('customer_profiles').select(firebaseProfileColumns).eq('firebase_uid', fallback.id).maybeSingle(),
      client.from('harvest_memberships').select('tier,expires_at,auto_renew').maybeSingle()
    ]);
    const merged: CustomerProfile = {
      ...fallback,
      ...profile,
      membership_tier: membership?.tier || null,
      membership_expires_at: membership?.expires_at || null,
      membership_auto_renew: Boolean(membership?.auto_renew)
    };
    const resolvedUsername = deriveUsername(merged.username, merged.full_name, merged.email);
    if (resolvedUsername && typeof window !== 'undefined') {
      try { localStorage.setItem('manneeds_username', resolvedUsername); } catch {}
    }
    return merged;
  } catch {
    return null;
  }
}

export async function updateCustomerProfile(updates: Partial<CustomerProfile>): Promise<{ success: boolean; message: string }> {
  try {
    const account = await getAccountSession();
    if (!account) return { success: false, message: 'Please sign in first.' };
    const cleanUsername = (updates.username || '').trim().slice(0, 40);
    const base = {
      username: cleanUsername || null,
      full_name: updates.full_name?.trim() || null,
      phone: updates.phone?.trim() || null,
      shipping_address: updates.shipping_address?.trim() || null,
      city: updates.city?.trim() || null,
      state: updates.state?.trim() || null,
      pincode: updates.pincode?.trim() || null,
      updated_at: new Date().toISOString()
    };
    const { error } = account.session
      ? await account.client.from('customers').upsert({ ...base, id: account.session.user.id })
      : await account.client.from('customer_profiles').upsert({
        ...base,
        firebase_uid: account.firebaseUser?.uid,
        email: updates.email?.trim() || account.firebaseUser?.email || null,
        avatar_url: account.firebaseUser?.photoURL || null,
        provider: account.firebaseUser?.phoneNumber ? 'phone' : 'google',
        alt_phone: updates.alt_phone?.trim() || null,
        landmark: updates.landmark?.trim() || null,
        address_type: updates.address_type || 'Home',
        dietary_pref: updates.dietary_pref || 'All Pure Foods',
        whatsapp_opt_in: updates.whatsapp_opt_in ?? true,
        gstin: updates.gstin?.trim().toUpperCase() || null
      }, { onConflict: 'firebase_uid' });
    if (!error && typeof window !== 'undefined') {
      const resolved = deriveUsername(
        cleanUsername,
        updates.full_name || account.firebaseUser?.displayName || account.session?.user?.user_metadata?.full_name,
        updates.email || account.firebaseUser?.email || account.session?.user?.email
      );
      try {
        if (resolved) localStorage.setItem('manneeds_username', resolved);
        else localStorage.removeItem('manneeds_username');
      } catch {}
      window.dispatchEvent(new CustomEvent('manneeds-profile-changed', { detail: { username: resolved } }));
    }
    return error
      ? { success: false, message: error.message }
      : { success: true, message: 'Account details & username saved!' };
  } catch {
    return { success: false, message: 'Could not save your profile. Please sign in again.' };
  }
}

export async function getCustomerOrders(): Promise<Order[]> {
  try {
    const account = await getAccountSession();
    if (!account) return [];
    const { data, error } = await account.client.from('orders')
      .select(customerOrderColumns).order('created_at', { ascending: false }).limit(20);
    return error || !data ? [] : (data as Order[]);
  } catch {
    return [];
  }
}

export async function hasActiveMembership(): Promise<boolean> {
  const profile = await getCustomerProfile();
  return Boolean(profile?.membership_tier && profile.membership_expires_at
    && Date.parse(profile.membership_expires_at) > Date.now());
}

export async function isReturningCustomer(): Promise<boolean> {
  try {
    const account = await getAccountSession();
    if (!account) return false;
    const supabaseUid = account.session?.user?.id || null;
    const firebaseUid = account.firebaseUser?.uid || null;
    if (!supabaseUid && !firebaseUid) return false;
    const { data, error } = await account.client.from('orders')
      .select('id, user_id, firebase_uid, status, membership_plan, items')
      .in('status', ['confirmed', 'processing', 'shipped', 'delivered'])
      .limit(20);
    if (error || !data?.length) return false;
    return data.some((order: any) => {
      // Match prepare_checkout(): only orders owned by this account count
      // (staff/admin accounts can SELECT all store/guest orders via RLS).
      const ownsOrder = (firebaseUid && order.firebase_uid === firebaseUid)
        || (supabaseUid && order.user_id === supabaseUid);
      if (!ownsOrder) return false;
      const items = Array.isArray(order.items) ? order.items : [];
      if (!order.membership_plan) return true;
      return items.length > 1 || items.some((i: any) => !String(i?.id || '').startsWith('club_'));
    });
  } catch {
    return false;
  }
}

// ==========================================
// PRODUCT REELS (INSTAGRAM / FACEBOOK / MP4)
// ==========================================

/**
 * Convert an Instagram, Facebook, or YouTube Shorts URL into an official embeddable URL
 */
export function getReelEmbedInfo(reel: ProductReel): { type: 'iframe' | 'video'; src: string } {
  const url = safeMediaUrl(reel.reel_url);
  if (!url) return { type: 'iframe', src: '' };
  if (reel.platform === 'mp4' || /\.(mp4|webm|mov|ogg)(\?.*)?$/i.test(url)) return { type: 'video', src: url };
  if (!url.startsWith('https:')) return { type: 'iframe', src: '' };

  const page = new URL(url);
  const host = page.hostname.toLowerCase();
  if (['www.instagram.com', 'instagram.com'].includes(host)) {
    const code = /^\/(?:reel|p|tv)\/([A-Za-z0-9_-]+)\/?$/.exec(page.pathname)?.[1];
    if (code) return { type: 'iframe', src: `https://www.instagram.com/reel/${code}/embed` };
  }
  if (['youtube.com', 'www.youtube.com', 'youtu.be'].includes(host)) {
    const code = host === 'youtu.be' ? page.pathname.slice(1)
      : page.pathname === '/watch' ? page.searchParams.get('v')
        : /^\/shorts\/([A-Za-z0-9_-]+)\/?$/.exec(page.pathname)?.[1];
    if (code && /^[A-Za-z0-9_-]+$/.test(code)) return { type: 'iframe', src: `https://www.youtube.com/embed/${code}?rel=0` };
  }
  if (['facebook.com', 'www.facebook.com', 'fb.watch'].includes(host)) {
    return { type: 'iframe', src: `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(url)}&show_text=false&width=360` };
  }
  return { type: 'iframe', src: '' };
}

/**
 * Fetch published promotional & product reels from Supabase
 */
export async function getReels(limit = 8): Promise<ProductReel[]> {
  if (!isSupabaseConfigured) return [];
  try {
    const { data, error } = await supabase
      .from('reels')
      .select('*')
      .eq('is_published', true)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error || !data) return [];
    return data as ProductReel[];
  } catch {
    return [];
  }
}

export interface CustomerWallet {
  balance: number;
  total_earned: number;
  total_spent: number;
  updated_at?: string;
}

export interface WalletTransaction {
  id: string;
  order_id?: string | null;
  tx_type: 'credit' | 'debit' | 'refund';
  amount: number;
  note?: string | null;
  created_at: string;
}

export async function getCustomerWallet(): Promise<CustomerWallet> {
  try {
    const account = await getAccountSession();
    const uid = account?.firebaseUser?.uid;
    if (!account || !uid) return { balance: 0, total_earned: 0, total_spent: 0 };
    const { data, error } = await account.client
      .from('customer_wallets')
      .select('balance,total_earned,total_spent,updated_at')
      .eq('firebase_uid', uid)
      .maybeSingle();
    if (error || !data) return { balance: 0, total_earned: 0, total_spent: 0 };
    return {
      balance: Number(data.balance || 0),
      total_earned: Number(data.total_earned || 0),
      total_spent: Number(data.total_spent || 0),
      updated_at: data.updated_at
    };
  } catch {
    return { balance: 0, total_earned: 0, total_spent: 0 };
  }
}

export async function getWalletTransactions(limit = 15): Promise<WalletTransaction[]> {
  try {
    const account = await getAccountSession();
    const uid = account?.firebaseUser?.uid;
    if (!account || !uid) return [];
    const { data, error } = await account.client
      .from('wallet_transactions')
      .select('id,order_id,tx_type,amount,note,created_at')
      .eq('firebase_uid', uid)
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error || !data) return [];
    return (data as any[]).map((r) => ({ ...r, amount: Number(r.amount || 0) }));
  } catch {
    return [];
  }
}

export async function getSavedAddresses(): Promise<import('./supabase').SavedAddress[]> {
  try {
    const account = await getAccountSession();
    const uid = account?.firebaseUser?.uid;
    if (!account || !uid) return [];
    const { data, error } = await account.client
      .from('saved_addresses')
      .select('id,firebase_uid,label,full_name,phone,email,address,landmark,pincode,city,state,is_default,created_at,updated_at')
      .eq('firebase_uid', uid)
      .order('is_default', { ascending: false })
      .order('updated_at', { ascending: false });
    if (error || !data) return [];
    return data as import('./supabase').SavedAddress[];
  } catch {
    return [];
  }
}

export async function saveSavedAddress(
  input: Omit<import('./supabase').SavedAddress, 'id' | 'firebase_uid' | 'created_at' | 'updated_at'> & { id?: string }
): Promise<{ success: boolean; address?: import('./supabase').SavedAddress; message: string }> {
  try {
    const account = await getAccountSession();
    const uid = account?.firebaseUser?.uid;
    if (!account || !uid) return { success: false, message: 'Please sign in first.' };
    if (input.is_default) {
      await account.client
        .from('saved_addresses')
        .update({ is_default: false })
        .eq('firebase_uid', uid)
        .eq('is_default', true);
    }
    const payload = {
      ...(input.id ? { id: input.id } : {}),
      firebase_uid: uid,
      label: (input.label || 'Home').trim(),
      full_name: input.full_name.trim(),
      phone: input.phone.replace(/\D/g, '').slice(-10),
      email: input.email?.trim() || null,
      address: input.address.trim(),
      landmark: input.landmark?.trim() || null,
      pincode: input.pincode.replace(/\D/g, '').slice(0, 6),
      city: input.city.trim(),
      state: input.state.trim(),
      is_default: Boolean(input.is_default),
      updated_at: new Date().toISOString()
    };
    const { data, error } = await account.client
      .from('saved_addresses')
      .upsert(payload, { onConflict: 'id' })
      .select()
      .single();
    if (error) return { success: false, message: error.message };
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('manneeds-addresses-changed'));
    }
    return { success: true, address: data as import('./supabase').SavedAddress, message: 'Address saved!' };
  } catch (err: any) {
    return { success: false, message: err?.message || 'Could not save address.' };
  }
}

export async function deleteSavedAddress(id: string): Promise<boolean> {
  try {
    const account = await getAccountSession();
    if (!account?.firebaseUser?.uid) return false;
    const { error } = await account.client
      .from('saved_addresses')
      .delete()
      .eq('id', id);
    if (error) return false;
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('manneeds-addresses-changed'));
    }
    return true;
  } catch {
    return false;
  }
}

export async function setDefaultSavedAddress(id: string): Promise<boolean> {
  try {
    const account = await getAccountSession();
    const uid = account?.firebaseUser?.uid;
    if (!account || !uid) return false;
    await account.client
      .from('saved_addresses')
      .update({ is_default: false })
      .eq('firebase_uid', uid)
      .eq('is_default', true);
    const { error } = await account.client
      .from('saved_addresses')
      .update({ is_default: true, updated_at: new Date().toISOString() })
      .eq('id', id);
    if (error) return false;
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('manneeds-addresses-changed'));
    }
    return true;
  } catch {
    return false;
  }
}

