import type { PriceLadder } from "@/lib/booking-rules";
import inflatable from "@/assets/inflatable.jpg";
import photobooth from "@/assets/photobooth.jpg";
// Game Zone's own trailers. The client supplied these (Dec 11, 2026); they are pre-cropped to
// 3:2 so every card, hero and gallery box crops the same on mobile and desktop.
import trailer from "@/assets/gz/trailer-wrap.jpg";
import trailerAWide from "@/assets/gz/trailer-a-wide.jpg";
import trailerAStations from "@/assets/gz/trailer-a-stations.jpg";
import trailerBWide from "@/assets/gz/trailer-b-wide.jpg";
import trailerBLounge from "@/assets/gz/trailer-b-lounge.jpg";
import trailerBScreens from "@/assets/gz/trailer-b-screens.jpg";
import trailerBSeating from "@/assets/gz/trailer-b-seating.jpg";
import event1 from "@/assets/gz/event-1.jpg";
import event2 from "@/assets/gz/event-2.jpg";
import event3 from "@/assets/gz/event-3.jpg";
import event4 from "@/assets/gz/event-4.jpg";
import event5 from "@/assets/gz/event-5.jpg";
import event6 from "@/assets/gz/event-6.jpg";
import event7 from "@/assets/gz/event-7.jpg";
import interiorTeal from "@/assets/gz/interior-teal.jpg";
import vrKids from "@/assets/gz/vr-kids.jpg";
// Partner categories: CC0 stock / branded placeholders until partners supply real photos.
import banquetTable from "@/assets/stock/banquet-table.jpg";
import tentsTile from "@/assets/stock/tents.jpg";
import yardGamesTile from "@/assets/stock/yard-games.jpg";
import cottonCandy from "@/assets/stock/cotton-candy.jpg";
import bounceCastle from "@/assets/stock/bounce-castle.jpg";

// Grand River Inflatables product photos (real CDN URLs).
const GRI = "https://grandriverinflatables.com/wp-content/uploads";
const griImg = (path: string) => `${GRI}/${path}`;

/** Category ids are database rows (staff add them in /admin), not a fixed list. */
export type CategoryId = string;

export interface Category {
  id: CategoryId;
  name: string;
  blurb: string;
  image: string;
}
export interface Vendor {
  id: string;
  name: string;
  own: boolean;
  commissionPct: number;
}
export interface Listing {
  slug: string;
  name: string;
  category: CategoryId;
  vendorId: string;
  price: number;
  unit: "hour" | "event" | "item";
  minHours?: number;
  capacity?: string;
  images: string[];
  short: string;
  description: string;
  specs: [string, string][];
  included: string[];
  setup: string[];
  rating: number;
  reviews: number;
  bookedDates: string[];
  maxQty: number;
  /** Suitable guest ages, inclusive (placeholder until the team sets real ranges). */
  ages?: [number, number];
  /** Party themes this item suits (ids from `themes`); none = fits any theme. */
  themes?: string[];
  /** Supplier price by duration (GRI import); absent = `price` per `unit`. */
  ladder?: PriceLadder | null;
  /** Supplier add-on choices (panel theme, surface, deposit...), confirmed by staff. */
  accessories?: Accessory[];
  /** Staff-set daily window, "HH:MM"; absent = any time. */
  hours?: { open: string; close: string } | null;
  /** Staff-set minimum deposit (before tax); absent = full payment. */
  deposit?: number | null;
  /** Partner item confirmed automatically at checkout (Admin → product). */
  instant?: boolean;
  /** Quoted by hand: the inquiry form, never the cart (Admin → product). */
  quote?: boolean;
  /** Staff-set hours of notice before the event (Admin → product); the server enforces it. */
  notice?: number;
}

export interface Accessory {
  name: string;
  required: boolean;
  /** Choices inside it; 0 = a single add-on. */
  options: number;
}

/** Party themes customers can pick on /book. Placeholder list until the team supplies theirs. */
export const themes = [
  { id: "gaming", name: "Gaming" },
  { id: "carnival", name: "Carnival" },
  { id: "sports", name: "Sports & games" },
  { id: "toddler", name: "Little ones" },
  { id: "elegant", name: "Elegant" },
];

export const vendors: Vendor[] = [
  { id: "gze", name: "Game Zone Events", own: true, commissionPct: 0 },
  { id: "gri", name: "Grand River Inflatables", own: false, commissionPct: 20 },
];

export const categories: Category[] = [
  {
    id: "gaming-trucks",
    name: "Gaming Trucks",
    blurb: "Our own mobile gaming theatres",
    image: trailer,
  },
  { id: "inflatables", name: "Inflatables", blurb: "Bounce castles & combos", image: inflatable },
  {
    id: "interactives",
    name: "Interactives",
    blurb: "Mazes, climbing walls & more",
    image: bounceCastle,
  },
  {
    id: "obstacle-courses",
    name: "Obstacle Courses",
    blurb: "Inflatable obstacle & race courses",
    image: yardGamesTile,
  },
  {
    id: "yard-games",
    name: "Yard Games",
    blurb: "Giant Jenga, cornhole & more",
    image: yardGamesTile,
  },
  {
    id: "specialty",
    name: "Specialty",
    blurb: "Mechanical bull, train rides & more",
    image: cottonCandy,
  },
];

const truckBase = {
  category: "gaming-trucks" as const,
  vendorId: "gze",
  unit: "hour" as const,
  minHours: 2,
  maxQty: 1,
  themes: ["gaming"],
  // Owner-confirmed facts only (Dec 16, 2026). TVs and length differ per trailer: 24 ft / 6 TVs
  // and 40 ft / 8 TVs. No unverified console, screen-size, game-count or power specs.
  specs: [
    ["Players", "Up to 24 at one time"],
    ["Trailers", "24 ft with 6 TVs, or 40 ft with 8 TVs"],
    ["Power", "We provide our own power"],
    ["Parking", "Approx. 3–5 car lengths for truck and trailer together"],
  ] as [string, string][],
  included: [
    "Game Coach for the whole session",
    "Climate-controlled trailer",
    "Setup handled by our team",
  ],
  setup: [
    "Clear, accessible parking for the truck and trailer",
    "Tell us about tight access, slopes or parking restrictions",
  ],
};

export const listings: Listing[] = [
  {
    ...truckBase,
    slug: "game-zone-truck-1",
    name: "Game Zone Truck — Neon",
    price: 325,
    capacity: "24 players",
    images: [trailerAWide, trailerAStations, event4],
    short: "Our flagship gaming theatre on wheels.",
    description:
      "A fully loaded, climate-controlled gaming theatre that rolls right up to your door. Kids rotate through stations while our Game Coach keeps the party running.",
    rating: 4.9,
    reviews: 412,
    bookedDates: ["2026-10-24", "2026-10-31"],
  },
  {
    ...truckBase,
    slug: "game-zone-truck-2",
    name: "Game Zone Truck — Volt",
    price: 325,
    capacity: "24 players",
    images: [trailerBWide, trailerBLounge, trailerBScreens, trailerBSeating],
    short: "Twin truck with VR-ready station.",
    description:
      "Same premium experience as Neon, plus a dedicated VR station for teens and grown-ups.",
    rating: 4.9,
    reviews: 298,
    bookedDates: ["2026-10-25"],
  },
  // ── Grand River Inflatables partner items ──────────────────────────────────────
  // Booking mode: "request" (manual staff approval). Prices are starting/minimum rates.
  {
    slug: "gri-pink-princess-castle",
    name: "Pink Princess Castle & Slide",
    category: "inflatables",
    vendorId: "gri",
    price: 375,
    unit: "event",
    minHours: 4,
    capacity: "8 kids",
    images: [griImg("2023/01/54984d16672c56a9345946e85c7de268.jpg")],
    short: "Princess-themed bounce-and-slide combo.",
    description: "A classic pink castle combo with a slide, perfect for younger guests.",
    specs: [
      ["Ages", "3–10"],
      ["Power", "1 outlet within 50 ft"],
    ],
    included: ["Blower", "Stakes", "Delivery"],
    setup: ["Grass preferred"],
    rating: 4.8,
    reviews: 0,
    bookedDates: [],
    maxQty: 1,
    ages: [3, 10],
    themes: ["carnival"],
  },
  {
    slug: "gri-purple-castle-combo",
    name: "Purple Castle Combo",
    category: "inflatables",
    vendorId: "gri",
    price: 425,
    unit: "event",
    minHours: 4,
    capacity: "8 kids",
    images: [griImg("2023/01/54984d16672c56a9345946e85c7de268.jpg")],
    short: "Bounce castle with slide and hoop.",
    description: "A popular castle combo with dual lane slide and basketball hoop.",
    specs: [
      ["Ages", "3–12"],
      ["Power", "1 outlet within 50 ft"],
    ],
    included: ["Blower", "Stakes", "Delivery"],
    setup: ["Grass preferred"],
    rating: 4.8,
    reviews: 0,
    bookedDates: [],
    maxQty: 1,
    ages: [3, 12],
    themes: ["carnival", "sports"],
  },
  {
    slug: "gri-c4-fun-combo",
    name: "C4 Fun Combo",
    category: "inflatables",
    vendorId: "gri",
    price: 475,
    unit: "event",
    minHours: 4,
    capacity: "10 kids",
    images: [griImg("2023/01/54984d16672c56a9345946e85c7de268.jpg")],
    short: "4-in-1 combo: bounce, climb, slide & hoop.",
    description: "The ultimate combo unit with four activity zones for non-stop fun.",
    specs: [
      ["Ages", "3–12"],
      ["Power", "1 outlet within 50 ft"],
    ],
    included: ["Blower", "Stakes", "Delivery"],
    setup: ["Grass preferred"],
    rating: 4.9,
    reviews: 0,
    bookedDates: [],
    maxQty: 1,
    ages: [3, 12],
    themes: ["carnival", "sports"],
  },
  {
    slug: "gri-dual-axe-inflatable",
    name: "Dual Lane Axe Throwing Inflatable",
    category: "inflatables",
    vendorId: "gri",
    price: 449,
    unit: "event",
    minHours: 4,
    capacity: "All ages",
    images: [
      griImg("2026/03/double-axe-throw-commercial-inflatable-for-sale-1-1024x808_1773414.jpg"),
    ],
    short: "Safe inflatable axe throwing for all ages.",
    description: "Dual-lane inflatable axe throwing — all the thrill, completely safe.",
    specs: [
      ["Lanes", "2"],
      ["Ages", "All"],
    ],
    included: ["Velcro axes", "Delivery"],
    setup: ["Outdoor, flat surface"],
    rating: 4.7,
    reviews: 0,
    bookedDates: [],
    maxQty: 1,
    ages: [6, 99],
    themes: ["sports", "carnival"],
  },
  {
    slug: "gri-clown-toddler-bouncer",
    name: "Toddler Bouncer",
    category: "inflatables",
    vendorId: "gri",
    price: 285,
    unit: "event",
    minHours: 4,
    capacity: "5 toddlers",
    images: [griImg("2025/06/5ece8e3dd961b7aebafe03eb0d9ac258_592755_big.jpg")],
    short: "Low-height bouncer designed for little ones.",
    description: "Gentle bounce zone for ages 2–5 with low step height and safe netting.",
    specs: [
      ["Ages", "2–5"],
      ["Power", "1 outlet within 50 ft"],
    ],
    included: ["Blower", "Stakes", "Delivery"],
    setup: ["Indoor or outdoor"],
    rating: 4.8,
    reviews: 0,
    bookedDates: [],
    maxQty: 1,
    ages: [2, 5],
    themes: ["carnival", "toddler"],
  },
  // ── Yard Games ──────────────────────────────────────────────────────────────
  {
    slug: "gri-big-jenga",
    name: "Big Jenga",
    category: "yard-games",
    vendorId: "gri",
    price: 65,
    unit: "event",
    minHours: 4,
    capacity: "All ages",
    images: [griImg("2023/06/Giant-Jenga_57331982_big.jpg")],
    short: "Giant tumbling tower for all ages.",
    description: "The classic tumbling tower scaled up for outdoor fun.",
    specs: [["Ages", "All"]],
    included: ["Carry bag", "Delivery"],
    setup: ["Flat lawn or patio"],
    rating: 4.8,
    reviews: 0,
    bookedDates: [],
    maxQty: 2,
    ages: [6, 99],
    themes: ["sports", "carnival"],
  },
  {
    slug: "gri-connect-4",
    name: "Connect 4",
    category: "yard-games",
    vendorId: "gri",
    price: 90,
    unit: "event",
    minHours: 4,
    capacity: "All ages",
    images: [griImg("2023/06/Connect-4_1667326353_big.jpg")],
    short: "Giant Connect 4 for competitive fun.",
    description: "Oversized Connect 4 that brings out everyone's competitive side.",
    specs: [["Ages", "All"]],
    included: ["Delivery"],
    setup: ["Flat surface"],
    rating: 4.7,
    reviews: 0,
    bookedDates: [],
    maxQty: 2,
    ages: [5, 99],
    themes: ["sports", "carnival"],
  },
  {
    slug: "gri-corn-hole",
    name: "Corn Hole Toss",
    category: "yard-games",
    vendorId: "gri",
    price: 65,
    unit: "event",
    minHours: 4,
    capacity: "All ages",
    images: [griImg("2023/06/corn20hole_451522823_big.jpeg")],
    short: "Classic cornhole boards and bags.",
    description: "Regulation-size cornhole boards — the ultimate tailgate game for any event.",
    specs: [["Sets", "1 × 2 boards + 8 bags"]],
    included: ["Boards", "Bags", "Delivery"],
    setup: ["Lawn or patio"],
    rating: 4.8,
    reviews: 0,
    bookedDates: [],
    maxQty: 3,
    ages: [6, 99],
    themes: ["sports"],
  },
  {
    slug: "gri-giant-yard-pong",
    name: "Giant Yard Pong",
    category: "yard-games",
    vendorId: "gri",
    price: 299,
    unit: "event",
    minHours: 4,
    capacity: "All ages",
    images: [griImg("2023/06/Giant20Pong_1712936882_big.jpg")],
    short: "Oversized pong with giant buckets and balls.",
    description: "Life-size yard pong — a crowd-pleaser at any event.",
    specs: [["Buckets", "12 giant buckets + 2 balls"]],
    included: ["Setup", "Delivery"],
    setup: ["Flat outdoor area"],
    rating: 4.7,
    reviews: 0,
    bookedDates: [],
    maxQty: 1,
    ages: [8, 99],
    themes: ["sports", "carnival"],
  },
  {
    slug: "gri-guess-who",
    name: "Guess Who?",
    category: "yard-games",
    vendorId: "gri",
    price: 125,
    unit: "event",
    minHours: 4,
    capacity: "All ages",
    images: [griImg("2025/06/5ece8e3dd961b7aebafe03eb0d9ac258_592755_big.jpg")],
    short: "Giant oversized Guess Who game.",
    description: "The classic character-guessing game in giant format.",
    specs: [["Players", "2"]],
    included: ["Delivery"],
    setup: ["Any flat surface"],
    rating: 4.6,
    reviews: 0,
    bookedDates: [],
    maxQty: 1,
    ages: [5, 99],
    themes: ["carnival"],
  },
  {
    slug: "gri-prize-wheels",
    name: "Prize Wheels",
    category: "yard-games",
    vendorId: "gri",
    price: 115,
    unit: "event",
    minHours: 4,
    capacity: "All ages",
    images: [griImg("2025/07/IMG_3406_1719427361_big.jpg")],
    short: "Spinning prize wheel to reward winners.",
    description: "Add excitement to your event with a spinning prize wheel.",
    specs: [["Sections", "Customizable"]],
    included: ["Delivery"],
    setup: ["Any flat surface"],
    rating: 4.7,
    reviews: 0,
    bookedDates: [],
    maxQty: 2,
    ages: [4, 99],
    themes: ["carnival"],
  },
  // ── Interactives ────────────────────────────────────────────────────────────
  {
    slug: "gri-9-hole-mini-golf",
    name: "9-Hole Mini Golf",
    category: "interactives",
    vendorId: "gri",
    price: 739,
    unit: "event",
    minHours: 4,
    capacity: "All ages",
    images: [griImg("2025/06/5ece8e3dd961b7aebafe03eb0d9ac258_592755_big.jpg")],
    short: "Portable 9-hole mini golf course.",
    description: "A fun, portable mini golf course that sets up almost anywhere.",
    specs: [
      ["Holes", "9"],
      ["Space", "Large flat area"],
    ],
    included: ["Clubs", "Balls", "Scorecards", "Delivery"],
    setup: ["Large flat outdoor area"],
    rating: 4.8,
    reviews: 0,
    bookedDates: [],
    maxQty: 1,
    ages: [4, 99],
    themes: ["sports", "carnival"],
  },
  {
    slug: "gri-big-top-castle-maze",
    name: "Big Top Castle Maze",
    category: "interactives",
    vendorId: "gri",
    price: 849,
    unit: "event",
    minHours: 4,
    capacity: "All ages",
    images: [griImg("2023/01/54984d16672c56a9345946e85c7de268.jpg")],
    short: "Inflatable castle maze adventure.",
    description: "A giant inflatable castle maze that keeps kids entertained for hours.",
    specs: [
      ["Ages", "3+"],
      ["Power", "1 outlet within 50 ft"],
    ],
    included: ["Blower", "Delivery"],
    setup: ["Large flat outdoor area"],
    rating: 4.8,
    reviews: 0,
    bookedDates: [],
    maxQty: 1,
    ages: [3, 99],
    themes: ["carnival"],
  },
  {
    slug: "gri-corn-maze",
    name: "Corn Maze",
    category: "interactives",
    vendorId: "gri",
    price: 899,
    unit: "event",
    minHours: 4,
    capacity: "All ages",
    images: [griImg("2023/06/Corn20Maze201_1686336144_big.jpg")],
    short: "Fun inflatable corn maze for all ages.",
    description: "A portable inflatable corn maze — a unique attraction for fairs and festivals.",
    specs: [
      ["Ages", "All"],
      ["Power", "1 outlet within 50 ft"],
    ],
    included: ["Blower", "Delivery"],
    setup: ["Large flat outdoor area"],
    rating: 4.7,
    reviews: 0,
    bookedDates: [],
    maxQty: 1,
    ages: [4, 99],
    themes: ["carnival"],
  },
  {
    slug: "gri-giant-twister",
    name: "Giant Twister",
    category: "interactives",
    vendorId: "gri",
    price: 265,
    unit: "event",
    minHours: 4,
    capacity: "All ages",
    images: [griImg("2025/06/5ece8e3dd961b7aebafe03eb0d9ac258_592755_big.jpg")],
    short: "Oversized Twister mat for group fun.",
    description: "Giant Twister mat that gets the whole group laughing.",
    specs: [["Players", "Up to 6 at once"]],
    included: ["Mat", "Spinner", "Delivery"],
    setup: ["Flat lawn or gym floor"],
    rating: 4.7,
    reviews: 0,
    bookedDates: [],
    maxQty: 1,
    ages: [5, 99],
    themes: ["sports", "carnival"],
  },
  {
    slug: "gri-half-court-basketball",
    name: "Half Court Press Basketball",
    category: "interactives",
    vendorId: "gri",
    price: 375,
    unit: "event",
    minHours: 4,
    capacity: "All ages",
    images: [griImg("2025/06/image1_1717789205_big.jpeg")],
    short: "Portable basketball court with hoop.",
    description: "Portable half-court basketball setup for competitive mini-tournaments.",
    specs: [
      ["Ages", "All"],
      ["Court", "Half-court portable"],
    ],
    included: ["Hoop", "Balls", "Delivery"],
    setup: ["Flat outdoor area"],
    rating: 4.8,
    reviews: 0,
    bookedDates: [],
    maxQty: 1,
    ages: [6, 99],
    themes: ["sports"],
  },
  {
    slug: "gri-wrecking-ball",
    name: "Wrecking Ball",
    category: "interactives",
    vendorId: "gri",
    price: 840,
    unit: "event",
    minHours: 4,
    capacity: "All ages",
    images: [inflatable],
    short: "Competitive wrecking ball inflatable.",
    description:
      "Four contestants stand on pedestals and try to knock each other off with a swinging ball.",
    specs: [
      ["Contestants", "4 at once"],
      ["Ages", "8+"],
      ["Power", "1 outlet within 50 ft"],
    ],
    included: ["Blower", "Delivery"],
    setup: ["Large flat outdoor area"],
    rating: 4.9,
    reviews: 0,
    bookedDates: [],
    maxQty: 1,
    ages: [8, 99],
    themes: ["sports", "carnival"],
  },
  // ── Obstacle Courses ────────────────────────────────────────────────────────
  {
    slug: "gri-adrenaline-rush",
    name: "Adrenaline Rush Obstacle Course",
    category: "obstacle-courses",
    vendorId: "gri",
    price: 1075,
    unit: "event",
    minHours: 4,
    capacity: "All ages",
    images: [inflatable],
    short: "Massive obstacle course for ultimate thrills.",
    description: "A giant multi-element obstacle course with climbs, crawls, and slides.",
    specs: [
      ["Ages", "5+"],
      ["Power", "1–2 outlets within 50 ft"],
    ],
    included: ["Blower", "Delivery"],
    setup: ["Large flat outdoor area"],
    rating: 4.9,
    reviews: 0,
    bookedDates: [],
    maxQty: 1,
    ages: [5, 99],
    themes: ["sports", "carnival"],
  },
  {
    slug: "gri-camo-obstacle-course",
    name: "Camo Obstacle Course (40 ft)",
    category: "obstacle-courses",
    vendorId: "gri",
    price: 695,
    unit: "event",
    minHours: 4,
    capacity: "All ages",
    images: [inflatable],
    short: "40-foot military-themed obstacle course.",
    description:
      "A 40 ft military-themed inflatable obstacle course with tunnels, climbs, and slides.",
    specs: [
      ["Length", "40 ft"],
      ["Ages", "5+"],
      ["Power", "1 outlet within 50 ft"],
    ],
    included: ["Blower", "Delivery"],
    setup: ["Large flat outdoor area"],
    rating: 4.8,
    reviews: 0,
    bookedDates: [],
    maxQty: 1,
    ages: [5, 99],
    themes: ["sports", "carnival"],
  },
  {
    slug: "gri-junior-rush",
    name: "Junior Rush Obstacle Course",
    category: "obstacle-courses",
    vendorId: "gri",
    price: 930,
    unit: "event",
    minHours: 4,
    capacity: "Kids",
    images: [inflatable],
    short: "Obstacle course designed for younger kids.",
    description: "A kid-sized obstacle course with age-appropriate challenges and a slide finish.",
    specs: [
      ["Ages", "3–10"],
      ["Power", "1 outlet within 50 ft"],
    ],
    included: ["Blower", "Delivery"],
    setup: ["Large flat outdoor area"],
    rating: 4.8,
    reviews: 0,
    bookedDates: [],
    maxQty: 1,
    ages: [3, 10],
    themes: ["carnival"],
  },
  // ── Specialty ───────────────────────────────────────────────────────────────
  {
    slug: "gri-axe-throwing-trailer",
    name: "Axe Throwing Trailer",
    category: "specialty",
    vendorId: "gri",
    price: 1125,
    unit: "event",
    minHours: 3,
    capacity: "Ages 12+",
    images: [griImg("2026/03/IMG_7925_1773417357_big.jpeg")],
    short: "Professional axe throwing trailer with coach.",
    description:
      "2-lane axe throwing trailer with a Sports Coach. Minimum 3-hour booking. Ages 12+.",
    specs: [
      ["Lanes", "2"],
      ["Ages", "12+"],
      ["Power", "1 outlet (after sunset only)"],
      ["Space", "10 ft × 20 ft"],
    ],
    included: ["Sports Coach", "Axes", "Delivery"],
    setup: ["Outdoor, flat surface"],
    rating: 4.9,
    reviews: 0,
    bookedDates: [],
    maxQty: 1,
    ages: [12, 99],
    themes: ["sports"],
  },
  {
    slug: "gri-mechanical-bull",
    name: "Mechanical Bull",
    category: "specialty",
    vendorId: "gri",
    price: 1350,
    unit: "event",
    minHours: 4,
    capacity: "All ages",
    images: [cottonCandy],
    short: "Mechanical bull ride with operator.",
    description:
      "The wildest ride at your event — a mechanical bull with a trained operator and safety mat.",
    specs: [
      ["Ages", "All"],
      ["Power", "1 outlet within 50 ft"],
    ],
    included: ["Operator", "Safety mat", "Delivery"],
    setup: ["Flat outdoor area"],
    rating: 4.9,
    reviews: 0,
    bookedDates: [],
    maxQty: 1,
    ages: [6, 99],
    themes: ["sports", "carnival"],
  },
  {
    slug: "gri-rock-climbing-wall",
    name: "Rock Climbing Wall",
    category: "specialty",
    vendorId: "gri",
    price: 1090,
    unit: "event",
    minHours: 4,
    capacity: "All ages",
    images: [griImg("2024/12/20230603_171229_1712329075_big.jpg")],
    short: "Portable rock climbing wall with harness.",
    description:
      "Take your event to new heights with a portable climbing wall and auto-belay system.",
    specs: [
      ["Ages", "All"],
      ["Power", "1 outlet within 50 ft"],
    ],
    included: ["Harness", "Attendant", "Delivery"],
    setup: ["Flat outdoor area"],
    rating: 4.9,
    reviews: 0,
    bookedDates: [],
    maxQty: 1,
    ages: [5, 99],
    themes: ["sports"],
  },
  {
    slug: "gri-smile-express-train",
    name: "Smile Express Train",
    category: "specialty",
    vendorId: "gri",
    price: 1200,
    unit: "event",
    minHours: 4,
    capacity: "All ages",
    images: [griImg("2025/06/5ece8e3dd961b7aebafe03eb0d9ac258_592755_big.jpg")],
    short: "Trackless train rides for guests of all ages.",
    description: "All aboard! A trackless train that ferries guests around your event area.",
    specs: [
      ["Capacity", "Up to 10 passengers"],
      ["Driver", "Included"],
    ],
    included: ["Driver", "Delivery"],
    setup: ["Flat paved or grass area"],
    rating: 4.9,
    reviews: 0,
    bookedDates: [],
    maxQty: 1,
    ages: [2, 99],
    themes: ["carnival"],
  },
  {
    slug: "gri-paddle-boats-lagoon",
    name: "Paddle Boats & Lagoon",
    category: "specialty",
    vendorId: "gri",
    price: 850,
    unit: "event",
    minHours: 4,
    capacity: "All ages",
    images: [griImg("2023/02/938aa6841a370378a0182f4e57a1cf42.png")],
    short: "Portable lagoon with paddle boats.",
    description: "A self-contained portable lagoon with paddle boats — a truly unique attraction.",
    specs: [
      ["Boats", "2 paddle boats"],
      ["Ages", "All with supervision"],
    ],
    included: ["Lagoon setup", "Operator", "Delivery"],
    setup: ["Large flat outdoor area"],
    rating: 4.8,
    reviews: 0,
    bookedDates: [],
    maxQty: 1,
    ages: [4, 99],
    themes: ["carnival"],
  },
];

export interface Package {
  id: string;
  name: string;
  hours: number;
  price: number;
  tagline: string;
  perks: string[];
  popular?: boolean;
  /** Staff-set hours of notice (Admin → product). */
  notice?: number;
}
// Owner-approved residential rates (Dec 14/16 2026): 2 h $575, 3 h $699; the 1.5 h $499 package
// books through the trailer checkout. No public 4-hour package (extra hours follow the 3 h one).
// Prices here are fallbacks; the live listing rows win (Admin → product).
export const packages: Package[] = [
  {
    id: "quick-party",
    name: "Quick Party",
    hours: 2,
    price: 575,
    tagline: "Recommended for birthday parties",
    perks: ["2 hours of gaming", "Up to 24 players at one time", "Game Coach included"],
  },
  {
    id: "party-pro",
    name: "Party Pro",
    hours: 3,
    price: 699,
    tagline: "More time for your group",
    perks: ["3 hours of gaming", "Up to 24 players at one time", "Game Coach included"],
  },
];

export interface EventType {
  slug: string;
  name: string;
  headline: string;
  intro: string;
  image: string;
  recommended: string[];
}
export const eventTypes: EventType[] = [
  {
    slug: "birthdays",
    image: event1,
    name: "Birthdays",
    headline: "Birthday parties they'll talk about all year",
    intro: "A gaming truck in the driveway, a bouncer on the lawn — all in one booking.",
    recommended: ["game-zone-truck-1", "gri-purple-castle-combo", "gri-big-jenga"],
  },
  {
    slug: "corporate",
    image: event3,
    name: "Corporate Events",
    headline: "Team events with real energy",
    intro: "Tournaments, family days and client appreciation events, fully managed.",
    recommended: ["game-zone-truck-2", "gri-half-court-basketball", "gri-giant-twister"],
  },
  {
    slug: "schools",
    image: event4,
    name: "Schools",
    headline: "Reward days and school fun fairs",
    intro: "Safe, supervised fun for whole grades, with insurance on file.",
    recommended: ["game-zone-truck-1", "gri-c4-fun-combo", "gri-corn-hole"],
  },
  {
    slug: "summer-camps",
    image: event5,
    name: "Summer Camps",
    headline: "Make camp week legendary",
    intro: "Rotate groups through the truck while others hit the yard games.",
    recommended: ["game-zone-truck-2", "gri-big-jenga", "gri-giant-yard-pong"],
  },
  {
    slug: "graduations",
    image: event6,
    name: "Graduations",
    headline: "Celebrate the grads in style",
    intro: "Gaming tournaments, rock climbing, and axe throwing for an unforgettable grad party.",
    recommended: ["game-zone-truck-1", "gri-rock-climbing-wall", "gri-axe-throwing-trailer"],
  },
  {
    slug: "youth-groups",
    image: vrKids,
    name: "Youth Groups",
    headline: "Big fun for youth groups",
    intro: "Church, community and sports groups love our tournament format.",
    recommended: ["game-zone-truck-2", "gri-big-jenga", "gri-corn-hole"],
  },
];

/** Real Game Zone trailer photos for the home-page gallery (no partner/stock images here). */
export const gallery = [
  {
    src: trailerAWide,
    caption: "The wall of screens",
    alt: "Kids gaming on the wall of screens inside the Game Zone truck",
  },
  {
    src: event2,
    caption: "Head-to-head",
    alt: "Two kids playing a match on a big screen in the trailer",
  },
  {
    src: trailerBWide,
    caption: "The lounge trailer",
    alt: "Players on the lounge bench inside the second Game Zone truck",
  },
  {
    src: event7,
    caption: "Party in progress",
    alt: "A guest playing a boxing game inside the trailer",
  },
  {
    src: interiorTeal,
    caption: "Neon gaming bay",
    alt: "Kids at gaming stations under neon lights",
  },
  { src: vrKids, caption: "VR add-on", alt: "Kids trying virtual reality inside the trailer" },
];

/** Owner-approved FAQ copy (Dec 16, 2026 final inputs, pp. 3–4). `home` = homepage shortlist. */
export const faqs = [
  {
    home: true,
    q: "How does a gaming trailer party work?",
    a: "Choose your date, location and gaming duration. We bring the trailer, provide power and handle setup. A Game Coach helps guests during the session.",
  },
  {
    home: true,
    q: "How many players can you accommodate?",
    a: "Both trailers currently accommodate up to 24 players gaming at one time. Individual games have smaller player limits and use turns. For larger attendance, contact us to plan rotations, additional time or another trailer.",
  },
  {
    home: true,
    q: "How much parking space is needed?",
    a: "Allow approximately 3–5 car lengths of clear, accessible space for the truck and trailer together. The trailers themselves are 24 ft and 40 ft long. Tell us about tight access or parking restrictions so we can confirm the setup.",
  },
  {
    home: true,
    q: "Do we need to provide electricity?",
    a: "No. We provide our own power for our gaming trailers. Other attractions, inflatables and rentals may have separate power and setup requirements, which we confirm in their quote.",
  },
  {
    home: true,
    q: "Where do you travel, and how is travel charged?",
    a: "We serve the GTA and other Ontario locations, subject to availability and travel feasibility. Enter the event address to see the travel charge before payment. Remote locations or addresses that cannot be priced automatically require a manual quote.",
  },
  {
    home: true,
    q: "Is a Game Coach included?",
    a: "Yes. A Game Coach is included to help players and manage gameplay throughout the session. Discuss any additional event staffing needs with us.",
  },
  {
    home: true,
    q: "Can we add inflatables or other event rentals?",
    a: "Yes. Select Add to quote. All inflatables and event rentals require manual availability and pricing confirmation. We reuse your event details. Quote items are not reserved or included in your gaming payment until separately agreed.",
  },
  {
    q: "Do you offer corporate, school and camp events?",
    a: "Yes. Send your date, location, attendance and preferred hours. We will help plan gameplay rotations, staffing and attractions, then provide a quote.",
  },
  {
    q: "Which residential gaming packages are available?",
    a: "Choose 1.5 hours for $499, 2 hours for $575 or 3 hours for $699, before travel and HST. Additional time can be requested after the 3-hour package at $175 per hour, subject to availability. Your final total is shown before payment.",
  },
  {
    q: "How much is the deposit, and when is the balance due?",
    a: "For new standard bookings, pay 50% of the final accepted total upfront. The balance is due on arrival before gameplay. If you have an existing accepted quote or booking, its agreed terms continue to apply.",
  },
  {
    q: "Is there an early full-payment offer?",
    a: "Receive $50 off the final tax-inclusive total when you book and complete full payment at least 28 calendar days before the event. Eligibility uses Toronto dates. Offers do not stack unless specifically approved.",
  },
  {
    q: "What if I need to cancel or reschedule?",
    a: "For new standard residential gaming bookings, at least 14 days' notice converts your 50% reservation payment to future booking credit, with one complimentary date change subject to availability. With less notice, that portion is normally retained; contact us about your circumstances. Full-payment customers receive a refund of the excess above that portion unless they choose credit. Existing bookings and other event quotes follow their disclosed terms.",
  },
  {
    q: "What happens in bad weather or if you cannot provide the service?",
    a: "Our gaming trailers can operate in ordinary rain, but unsafe travel or setup conditions may affect an event. If we cannot provide the booked service, we will offer a refund for the unavailable service or the option to reschedule or receive credit. Other rentals may have separate weather conditions disclosed in the quote.",
  },
  {
    q: "When will you arrive, and what if there is a delay?",
    a: "We plan to arrive before your session for setup. Keep the parking space clear and your event-day contact available by phone. If delayed, we will contact you promptly with an updated arrival estimate and discuss the session plan.",
  },
];

export const testimonials = [
  {
    name: "Priya S.",
    where: "Mississauga",
    text: "The truck pulled in and 20 kids lost their minds. Adding the bouncer and ice cream in the same checkout saved me so many calls.",
  },
  {
    name: "Mark T.",
    where: "Oakville",
    text: "Our Game Coach was incredible — organised a tournament and kept everyone happy for three hours.",
  },
  {
    name: "Jen L.",
    where: "Brampton",
    text: "Booked for a school reward day. Professional, on time and the kids still talk about it.",
  },
];

export const getListing = (slug: string) => listings.find((l) => l.slug === slug);
/** Own-inventory vendors only come from this file; partners added in /admin are never own. */
export const getVendor = (id: string): Pick<Vendor, "id" | "name" | "own"> =>
  vendors.find((v) => v.id === id) ?? { id, name: "", own: false };
export const getCategory = (id: string) => categories.find((c) => c.id === id);

/** Gaming trucks always sort first, then the rest of Game Zone's own inventory. */
export const isTrailer = (l: { category: string }) => l.category === "gaming-trucks";
export function trucksFirst<T extends Listing>(items: T[]): T[] {
  const rank = (l: T) => (isTrailer(l) ? 2 : getVendor(l.vendorId).own ? 1 : 0);
  return [...items].sort((a, b) => rank(b) - rank(a));
}

/**
 * Party Packages: ready-made bundles of a truck package plus partner rentals.
 * PLACEHOLDER: the client approves the real bundle list. Priced as the sum of
 * its items in the cart (no bundle discount is assumed).
 */
export interface Bundle {
  id: string;
  name: string;
  tagline: string;
  packageId: string;
  items: string[];
}
export const bundles: Bundle[] = [
  {
    id: "backyard-birthday",
    name: "Backyard Birthday",
    tagline: "Gaming truck, bounce castle and yard games",
    packageId: "party-pro",
    items: ["gri-purple-castle-combo", "gri-big-jenga"],
  },
  {
    id: "school-fun-fair",
    name: "School Fun Fair",
    tagline: "Truck, inflatables and yard pong for whole grades",
    packageId: "party-pro",
    items: ["gri-c4-fun-combo", "gri-giant-yard-pong"],
  },
  {
    id: "team-day",
    name: "Team Day",
    tagline: "Tournaments, basketball and axe throwing",
    packageId: "party-pro",
    items: ["gri-half-court-basketball", "gri-axe-throwing-trailer"],
  },
];

/**
 * Holiday store (Track B). PLACEHOLDER products until the client supplies the
 * approved 5–10 items. Checkout is not connected: interim linked store TBD.
 */
export interface StoreProduct {
  id: string;
  name: string;
  blurb: string;
  price: number;
  kind: "standard" | "personalized";
  /** First staff-uploaded photo; none built in, so the shop shows an icon until one exists. */
  image?: string;
}
export const storeProducts: StoreProduct[] = [
  {
    id: "loot-bag",
    name: "Gamer loot bags (10 pack)",
    blurb: "Party favours for every guest",
    price: 49,
    kind: "standard",
  },
  {
    id: "party-supplies",
    name: "Gaming party supply kit",
    blurb: "Plates, cups, napkins and banner",
    price: 39,
    kind: "standard",
  },
  {
    id: "gift-card",
    name: "Game Zone gift card",
    blurb: "Put it toward any truck booking",
    price: 100,
    kind: "standard",
  },
  {
    id: "custom-shirt",
    name: "Personalized birthday shirt",
    blurb: "Name and age printed, proof before production",
    price: 35,
    kind: "personalized",
  },
  {
    id: "custom-banner",
    name: "Personalized party banner",
    blurb: "Your name, theme and colours",
    price: 45,
    kind: "personalized",
  },
];

/** Staff-edited fields from the database `listings` table, keyed by listing id. */
export interface LiveListing {
  name: string;
  description: string;
  price: number;
  status: string;
  kind: string;
  categoryId: string;
  vendorId: string;
  unit: string;
  images: string[];
  ladder: PriceLadder | null;
  specs: [string, string][];
  accessories: Accessory[];
  hours: { open: string; close: string } | null;
  deposit: number | null;
  instant: boolean;
  quote: boolean;
  notice: number;
}

/** Database catalogue for the public pages; `listings` holds published rows only. */
export interface LiveCatalog {
  listings: Record<string, LiveListing>;
  categories: { id: string; name: string; blurb: string; image: string | null }[];
  vendors: { id: string; name: string; own: boolean }[];
}

/**
 * Overlays staff edits (§6) on this placeholder catalogue: only published listings show,
 * with their database name, description and price. `null` = database not connected yet,
 * so the placeholder catalogue shows as-is. Staff photos replace this file's; specs etc.
 * still come from here.
 * Rentals added in /admin (no entry here) show with their own fields and plain defaults.
 */
export function applyLive(db: LiveCatalog | null) {
  const live = db?.listings;
  const on = (id: string) => (live ? live[id]?.status === "published" : true);
  const edit = (id: string) => live?.[id];
  const allCategories: Category[] = db
    ? db.categories.map((c) => {
        const launch = getCategory(c.id);
        const image = c.image || launch?.image || banquetTable;
        return { id: c.id, name: c.name, blurb: c.blurb || launch?.blurb || "", image };
      })
    : categories;
  const allVendors = db?.vendors ?? vendors;
  const category = (id: string) => allCategories.find((c) => c.id === id);
  const known = new Set([
    ...listings.map((l) => l.slug),
    ...packages.map((p) => p.id),
    ...storeProducts.map((p) => p.id),
  ]);
  const added = Object.entries(live ?? {}).flatMap(([slug, e]) => {
    const c = category(e.categoryId);
    if (known.has(slug) || e.status !== "published" || e.kind !== "rental") return [];
    if (!c || !allVendors.some((v) => v.id === e.vendorId)) return [];
    const l: Listing = {
      slug,
      name: e.name,
      category: c.id,
      vendorId: e.vendorId,
      price: e.price,
      unit: e.unit as Listing["unit"],
      images: e.images.length ? e.images : [c.image],
      short: e.description.split(/(?<=[.!?])\s/)[0]!.slice(0, 160),
      description: e.description,
      specs: e.specs,
      ladder: e.ladder,
      accessories: e.accessories,
      hours: e.hours,
      deposit: e.deposit,
      instant: e.instant,
      quote: e.quote,
      notice: e.notice,
      included: [],
      setup: [],
      rating: 0,
      reviews: 0,
      bookedDates: [],
      maxQty: 1,
    };
    return [l];
  });
  const ls = [
    ...listings
      .filter((l) => on(l.slug))
      .map((l) => {
        const photos = edit(l.slug)?.images;
        return {
          ...l,
          ...pick(edit(l.slug), "description"),
          ...(photos?.length && { images: photos }),
          ...(edit(l.slug)?.ladder && { ladder: edit(l.slug)!.ladder }),
          ...(edit(l.slug)?.accessories.length && { accessories: edit(l.slug)!.accessories }),
          ...(edit(l.slug) && {
            vendorId: edit(l.slug)!.vendorId,
            hours: edit(l.slug)!.hours,
            deposit: edit(l.slug)!.deposit,
            instant: edit(l.slug)!.instant,
            quote: edit(l.slug)!.quote,
            notice: edit(l.slug)!.notice,
          }),
        };
      }),
    ...added,
  ];
  return {
    listings: ls,
    getListing: (slug: string) => ls.find((l) => l.slug === slug),
    /** Categories with something to rent, in staff order. No staff photo = its first rental photo. */
    categories: allCategories
      .filter((c) => ls.some((l) => l.category === c.id))
      .map((c) => {
        if (!db || db.categories.find((d) => d.id === c.id)?.image) return c;
        // A database photo, not a built-in placeholder (those repeat across listings).
        const withPhoto = ls.find((l) => l.category === c.id && live?.[l.slug]?.images[0]);
        const photo = withPhoto && live?.[withPhoto.slug]?.images[0];
        return photo ? { ...c, image: photo } : c;
      }),
    getCategory: category,
    getVendor: (id: string) => allVendors.find((v) => v.id === id) ?? getVendor(id),
    packages: packages
      .filter((p) => on(p.id))
      .map((p) => ({
        ...p,
        ...pick(edit(p.id), "tagline"),
        ...(edit(p.id) && { notice: edit(p.id)!.notice }),
      })),
    storeProducts: storeProducts
      .filter((p) => on(p.id))
      .map((p) => {
        const image = edit(p.id)?.images[0];
        return { ...p, ...pick(edit(p.id), "blurb"), ...(image && { image }) };
      }),
  };
}

const pick = (e: LiveListing | undefined, descriptionAs: string) =>
  e ? { name: e.name, price: e.price, [descriptionAs]: e.description } : {};

/**
 * Items we don't supply ourselves can't be priced or confirmed on the spot (supplier stock and
 * accessory costs are checked by hand), so they never enter the cart: they go through the
 * inquiry form (client decision, Nov 27 2026).
 *
 * The database `quote` flag (`booking_mode = "quote"`, Admin → product) decides it, and the
 * server enforces the same flag. The fallback is only for this placeholder file and for the
 * database not being connected: `scripts/own-products.ts` moved the imported Grand River items
 * under Game Zone's own vendor back in October, so their slug, not the vendor, marks them.
 */
export const inquiryOnly = (l: { slug: string; vendorId: string; quote?: boolean }) =>
  l.quote ?? (l.slug.startsWith("gri-") || !getVendor(l.vendorId).own);
