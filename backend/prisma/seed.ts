import { PrismaClient, Role, OrderStatus, PaymentMethod, PaymentStatus } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

/** Real products (names/prices/images from the DummyJSON public catalog, converted to INR). */
const PRODUCTS = [
  {
    "name": "Apple MacBook Pro 14 Inch Space Grey",
    "price": 170000,
    "stock": 21,
    "category": "laptops",
    "images": [
      "https://cdn.dummyjson.com/product-images/laptops/apple-macbook-pro-14-inch-space-grey/1.webp",
      "https://cdn.dummyjson.com/product-images/laptops/apple-macbook-pro-14-inch-space-grey/2.webp",
      "https://cdn.dummyjson.com/product-images/laptops/apple-macbook-pro-14-inch-space-grey/3.webp"
    ],
    "description": "The MacBook Pro 14 Inch in Space Grey is a powerful and sleek laptop, featuring Apple's M1 Pro chip for exceptional performance and a stunning Retina display.",
    "sku": "NC-1001"
  },
  {
    "name": "Asus Zenbook Pro Dual Screen Laptop",
    "price": 153000,
    "stock": 34,
    "category": "laptops",
    "images": [
      "https://cdn.dummyjson.com/product-images/laptops/asus-zenbook-pro-dual-screen-laptop/1.webp",
      "https://cdn.dummyjson.com/product-images/laptops/asus-zenbook-pro-dual-screen-laptop/2.webp",
      "https://cdn.dummyjson.com/product-images/laptops/asus-zenbook-pro-dual-screen-laptop/3.webp"
    ],
    "description": "The Asus Zenbook Pro Dual Screen Laptop is a high-performance device with dual screens, providing productivity and versatility for creative professionals.",
    "sku": "NC-1002"
  },
  {
    "name": "Huawei Matebook X Pro",
    "price": 119000,
    "stock": 47,
    "category": "laptops",
    "images": [
      "https://cdn.dummyjson.com/product-images/laptops/huawei-matebook-x-pro/1.webp",
      "https://cdn.dummyjson.com/product-images/laptops/huawei-matebook-x-pro/2.webp",
      "https://cdn.dummyjson.com/product-images/laptops/huawei-matebook-x-pro/3.webp"
    ],
    "description": "The Huawei Matebook X Pro is a slim and stylish laptop with a high-resolution touchscreen display, offering a premium experience for users on the go.",
    "sku": "NC-1003"
  },
  {
    "name": "Lenovo Yoga 920",
    "price": 93500,
    "stock": 10,
    "category": "laptops",
    "images": [
      "https://cdn.dummyjson.com/product-images/laptops/lenovo-yoga-920/1.webp",
      "https://cdn.dummyjson.com/product-images/laptops/lenovo-yoga-920/2.webp",
      "https://cdn.dummyjson.com/product-images/laptops/lenovo-yoga-920/3.webp"
    ],
    "description": "The Lenovo Yoga 920 is a 2-in-1 convertible laptop with a flexible hinge, allowing you to use it as a laptop or tablet, offering versatility and portability.",
    "sku": "NC-1004"
  },
  {
    "name": "New DELL XPS 13 9300 Laptop",
    "price": 127500,
    "stock": 23,
    "category": "laptops",
    "images": [
      "https://cdn.dummyjson.com/product-images/laptops/new-dell-xps-13-9300-laptop/1.webp",
      "https://cdn.dummyjson.com/product-images/laptops/new-dell-xps-13-9300-laptop/2.webp",
      "https://cdn.dummyjson.com/product-images/laptops/new-dell-xps-13-9300-laptop/3.webp"
    ],
    "description": "The New DELL XPS 13 9300 Laptop is a compact and powerful device, featuring a virtually borderless InfinityEdge display and high-end performance for various tasks.",
    "sku": "NC-1005"
  },
  {
    "name": "Brown Leather Belt Watch",
    "price": 7650,
    "stock": 36,
    "category": "mens-watches",
    "images": [
      "https://cdn.dummyjson.com/product-images/mens-watches/brown-leather-belt-watch/1.webp",
      "https://cdn.dummyjson.com/product-images/mens-watches/brown-leather-belt-watch/2.webp",
      "https://cdn.dummyjson.com/product-images/mens-watches/brown-leather-belt-watch/3.webp"
    ],
    "description": "The Brown Leather Belt Watch is a stylish timepiece with a classic design. Featuring a genuine leather strap and a sleek dial, it adds a touch of sophistication to your look.",
    "sku": "NC-1006"
  },
  {
    "name": "Longines Master Collection",
    "price": 127500,
    "stock": 3,
    "category": "mens-watches",
    "images": [
      "https://cdn.dummyjson.com/product-images/mens-watches/longines-master-collection/1.webp",
      "https://cdn.dummyjson.com/product-images/mens-watches/longines-master-collection/2.webp",
      "https://cdn.dummyjson.com/product-images/mens-watches/longines-master-collection/3.webp"
    ],
    "description": "The Longines Master Collection is an elegant and refined watch known for its precision and craftsmanship. With a timeless design, it's a symbol of luxury and sophistication.",
    "sku": "NC-1007"
  },
  {
    "name": "Rolex Cellini Date Black Dial",
    "price": 765000,
    "stock": 12,
    "category": "mens-watches",
    "images": [
      "https://cdn.dummyjson.com/product-images/mens-watches/rolex-cellini-date-black-dial/1.webp",
      "https://cdn.dummyjson.com/product-images/mens-watches/rolex-cellini-date-black-dial/2.webp",
      "https://cdn.dummyjson.com/product-images/mens-watches/rolex-cellini-date-black-dial/3.webp"
    ],
    "description": "The Rolex Cellini Date with Black Dial is a classic and prestigious watch. With a black dial and date complication, it exudes sophistication and is a symbol of Rolex's heritage.",
    "sku": "NC-1008"
  },
  {
    "name": "Rolex Cellini Moonphase",
    "price": 1105000,
    "stock": 0,
    "category": "mens-watches",
    "images": [
      "https://cdn.dummyjson.com/product-images/mens-watches/rolex-cellini-moonphase/1.webp",
      "https://cdn.dummyjson.com/product-images/mens-watches/rolex-cellini-moonphase/2.webp",
      "https://cdn.dummyjson.com/product-images/mens-watches/rolex-cellini-moonphase/3.webp"
    ],
    "description": "The Rolex Cellini Moonphase is a masterpiece of horology, featuring a moon phase complication and exquisite design. It reflects Rolex's commitment to precision and elegance.",
    "sku": "NC-1009"
  },
  {
    "name": "Rolex Datejust",
    "price": 935000,
    "stock": 38,
    "category": "mens-watches",
    "images": [
      "https://cdn.dummyjson.com/product-images/mens-watches/rolex-datejust/1.webp",
      "https://cdn.dummyjson.com/product-images/mens-watches/rolex-datejust/2.webp",
      "https://cdn.dummyjson.com/product-images/mens-watches/rolex-datejust/3.webp"
    ],
    "description": "The Rolex Datejust is an iconic and versatile timepiece with a date window. Known for its timeless design and reliability, it's a symbol of Rolex's watchmaking excellence.",
    "sku": "NC-1010"
  },
  {
    "name": "Essence Mascara Lash Princess",
    "price": 850,
    "stock": 51,
    "category": "beauty",
    "images": [
      "https://cdn.dummyjson.com/product-images/beauty/essence-mascara-lash-princess/1.webp"
    ],
    "description": "The Essence Mascara Lash Princess is a popular mascara known for its volumizing and lengthening effects. Achieve dramatic lashes with this long-lasting and cruelty-free formula.",
    "sku": "NC-1011"
  },
  {
    "name": "Eyeshadow Palette with Mirror",
    "price": 1700,
    "stock": 14,
    "category": "beauty",
    "images": [
      "https://cdn.dummyjson.com/product-images/beauty/eyeshadow-palette-with-mirror/1.webp"
    ],
    "description": "The Eyeshadow Palette with Mirror offers a versatile range of eyeshadow shades for creating stunning eye looks. With a built-in mirror, it's convenient for on-the-go makeup applica",
    "sku": "NC-1012"
  },
  {
    "name": "Powder Canister",
    "price": 1270,
    "stock": 27,
    "category": "beauty",
    "images": [
      "https://cdn.dummyjson.com/product-images/beauty/powder-canister/1.webp"
    ],
    "description": "The Powder Canister is a finely milled setting powder designed to set makeup and control shine. With a lightweight and translucent formula, it provides a smooth and matte finish.",
    "sku": "NC-1013"
  },
  {
    "name": "Red Lipstick",
    "price": 1100,
    "stock": 3,
    "category": "beauty",
    "images": [
      "https://cdn.dummyjson.com/product-images/beauty/red-lipstick/1.webp"
    ],
    "description": "The Red Lipstick is a classic and bold choice for adding a pop of color to your lips. With a creamy and pigmented formula, it provides a vibrant and long-lasting finish.",
    "sku": "NC-1014"
  },
  {
    "name": "Red Nail Polish",
    "price": 760,
    "stock": 53,
    "category": "beauty",
    "images": [
      "https://cdn.dummyjson.com/product-images/beauty/red-nail-polish/1.webp"
    ],
    "description": "The Red Nail Polish offers a rich and glossy red hue for vibrant and polished nails. With a quick-drying formula, it provides a salon-quality finish at home.",
    "sku": "NC-1015"
  },
  {
    "name": "Decoration Swing",
    "price": 5100,
    "stock": 16,
    "category": "home-decoration",
    "images": [
      "https://cdn.dummyjson.com/product-images/home-decoration/decoration-swing/1.webp",
      "https://cdn.dummyjson.com/product-images/home-decoration/decoration-swing/2.webp",
      "https://cdn.dummyjson.com/product-images/home-decoration/decoration-swing/3.webp"
    ],
    "description": "The Decoration Swing is a charming addition to your home decor. Crafted with intricate details, it adds a touch of elegance and whimsy to any room.",
    "sku": "NC-1016"
  },
  {
    "name": "Family Tree Photo Frame",
    "price": 2550,
    "stock": 29,
    "category": "home-decoration",
    "images": [
      "https://cdn.dummyjson.com/product-images/home-decoration/family-tree-photo-frame/1.webp"
    ],
    "description": "The Family Tree Photo Frame is a sentimental and stylish way to display your cherished family memories. With multiple photo slots, it tells the story of your loved ones.",
    "sku": "NC-1017"
  },
  {
    "name": "House Showpiece Plant",
    "price": 3400,
    "stock": 0,
    "category": "home-decoration",
    "images": [
      "https://cdn.dummyjson.com/product-images/home-decoration/house-showpiece-plant/1.webp",
      "https://cdn.dummyjson.com/product-images/home-decoration/house-showpiece-plant/2.webp",
      "https://cdn.dummyjson.com/product-images/home-decoration/house-showpiece-plant/3.webp"
    ],
    "description": "The House Showpiece Plant is an artificial plant that brings a touch of nature to your home without the need for maintenance. It adds greenery and style to any space.",
    "sku": "NC-1018"
  },
  {
    "name": "Plant Pot",
    "price": 1270,
    "stock": 55,
    "category": "home-decoration",
    "images": [
      "https://cdn.dummyjson.com/product-images/home-decoration/plant-pot/1.webp",
      "https://cdn.dummyjson.com/product-images/home-decoration/plant-pot/2.webp",
      "https://cdn.dummyjson.com/product-images/home-decoration/plant-pot/3.webp"
    ],
    "description": "The Plant Pot is a stylish container for your favorite plants. With a sleek design, it complements your indoor or outdoor garden, adding a modern touch to your plant display.",
    "sku": "NC-1019"
  },
  {
    "name": "Table Lamp",
    "price": 4250,
    "stock": 18,
    "category": "home-decoration",
    "images": [
      "https://cdn.dummyjson.com/product-images/home-decoration/table-lamp/1.webp"
    ],
    "description": "The Table Lamp is a functional and decorative lighting solution for your living space. With a modern design, it provides both ambient and task lighting, enhancing the atmosphere.",
    "sku": "NC-1020"
  },
  {
    "name": "Bamboo Spatula",
    "price": 680,
    "stock": 3,
    "category": "kitchen-accessories",
    "images": [
      "https://cdn.dummyjson.com/product-images/kitchen-accessories/bamboo-spatula/1.webp"
    ],
    "description": "The Bamboo Spatula is a versatile kitchen tool made from eco-friendly bamboo. Ideal for flipping, stirring, and serving various dishes.",
    "sku": "NC-1021"
  },
  {
    "name": "Black Aluminium Cup",
    "price": 510,
    "stock": 44,
    "category": "kitchen-accessories",
    "images": [
      "https://cdn.dummyjson.com/product-images/kitchen-accessories/black-aluminium-cup/1.webp",
      "https://cdn.dummyjson.com/product-images/kitchen-accessories/black-aluminium-cup/2.webp"
    ],
    "description": "The Black Aluminium Cup is a stylish and durable cup suitable for both hot and cold beverages. Its sleek black design adds a modern touch to your drinkware collection.",
    "sku": "NC-1022"
  },
  {
    "name": "Black Whisk",
    "price": 850,
    "stock": 57,
    "category": "kitchen-accessories",
    "images": [
      "https://cdn.dummyjson.com/product-images/kitchen-accessories/black-whisk/1.webp"
    ],
    "description": "The Black Whisk is a kitchen essential for whisking and beating ingredients. Its ergonomic handle and sleek design make it a practical and stylish tool.",
    "sku": "NC-1023"
  },
  {
    "name": "Boxed Blender",
    "price": 3400,
    "stock": 20,
    "category": "kitchen-accessories",
    "images": [
      "https://cdn.dummyjson.com/product-images/kitchen-accessories/boxed-blender/1.webp",
      "https://cdn.dummyjson.com/product-images/kitchen-accessories/boxed-blender/2.webp",
      "https://cdn.dummyjson.com/product-images/kitchen-accessories/boxed-blender/3.webp"
    ],
    "description": "The Boxed Blender is a powerful and compact blender perfect for smoothies, shakes, and more. Its convenient design and multiple functions make it a versatile kitchen appliance.",
    "sku": "NC-1024"
  },
  {
    "name": "Carbon Steel Wok",
    "price": 2550,
    "stock": 33,
    "category": "kitchen-accessories",
    "images": [
      "https://cdn.dummyjson.com/product-images/kitchen-accessories/carbon-steel-wok/1.webp"
    ],
    "description": "The Carbon Steel Wok is a versatile cooking pan suitable for stir-frying, sautéing, and deep frying. Its sturdy construction ensures even heat distribution for delicious meals.",
    "sku": "NC-1025"
  },
  {
    "name": "Calvin Klein CK One",
    "price": 4250,
    "stock": 46,
    "category": "fragrances",
    "images": [
      "https://cdn.dummyjson.com/product-images/fragrances/calvin-klein-ck-one/1.webp",
      "https://cdn.dummyjson.com/product-images/fragrances/calvin-klein-ck-one/2.webp",
      "https://cdn.dummyjson.com/product-images/fragrances/calvin-klein-ck-one/3.webp"
    ],
    "description": "CK One by Calvin Klein is a classic unisex fragrance, known for its fresh and clean scent. It's a versatile fragrance suitable for everyday wear.",
    "sku": "NC-1026"
  },
  {
    "name": "Chanel Coco Noir Eau De",
    "price": 11050,
    "stock": 0,
    "category": "fragrances",
    "images": [
      "https://cdn.dummyjson.com/product-images/fragrances/chanel-coco-noir-eau-de/1.webp",
      "https://cdn.dummyjson.com/product-images/fragrances/chanel-coco-noir-eau-de/2.webp",
      "https://cdn.dummyjson.com/product-images/fragrances/chanel-coco-noir-eau-de/3.webp"
    ],
    "description": "Coco Noir by Chanel is an elegant and mysterious fragrance, featuring notes of grapefruit, rose, and sandalwood. Perfect for evening occasions.",
    "sku": "NC-1027"
  },
  {
    "name": "Dior J'adore",
    "price": 7650,
    "stock": 3,
    "category": "fragrances",
    "images": [
      "https://cdn.dummyjson.com/product-images/fragrances/dior-j'adore/1.webp",
      "https://cdn.dummyjson.com/product-images/fragrances/dior-j'adore/2.webp",
      "https://cdn.dummyjson.com/product-images/fragrances/dior-j'adore/3.webp"
    ],
    "description": "J'adore by Dior is a luxurious and floral fragrance, known for its blend of ylang-ylang, rose, and jasmine. It embodies femininity and sophistication.",
    "sku": "NC-1028"
  },
  {
    "name": "Dolce Shine Eau de",
    "price": 5950,
    "stock": 35,
    "category": "fragrances",
    "images": [
      "https://cdn.dummyjson.com/product-images/fragrances/dolce-shine-eau-de/1.webp",
      "https://cdn.dummyjson.com/product-images/fragrances/dolce-shine-eau-de/2.webp",
      "https://cdn.dummyjson.com/product-images/fragrances/dolce-shine-eau-de/3.webp"
    ],
    "description": "Dolce Shine by Dolce & Gabbana is a vibrant and fruity fragrance, featuring notes of mango, jasmine, and blonde woods. It's a joyful and youthful scent.",
    "sku": "NC-1029"
  },
  {
    "name": "Gucci Bloom Eau de",
    "price": 6800,
    "stock": 48,
    "category": "fragrances",
    "images": [
      "https://cdn.dummyjson.com/product-images/fragrances/gucci-bloom-eau-de/1.webp",
      "https://cdn.dummyjson.com/product-images/fragrances/gucci-bloom-eau-de/2.webp",
      "https://cdn.dummyjson.com/product-images/fragrances/gucci-bloom-eau-de/3.webp"
    ],
    "description": "Gucci Bloom by Gucci is a floral and captivating fragrance, with notes of tuberose, jasmine, and Rangoon creeper. It's a modern and romantic scent.",
    "sku": "NC-1030"
  },
  {
    "name": "Blue & Black Check Shirt",
    "price": 2550,
    "stock": 11,
    "category": "mens-shirts",
    "images": [
      "https://cdn.dummyjson.com/product-images/mens-shirts/blue-&-black-check-shirt/1.webp",
      "https://cdn.dummyjson.com/product-images/mens-shirts/blue-&-black-check-shirt/2.webp",
      "https://cdn.dummyjson.com/product-images/mens-shirts/blue-&-black-check-shirt/3.webp"
    ],
    "description": "The Blue & Black Check Shirt is a stylish and comfortable men's shirt featuring a classic check pattern. Made from high-quality fabric, it's suitable for both casual and semi-forma",
    "sku": "NC-1031"
  },
  {
    "name": "Gigabyte Aorus Men Tshirt",
    "price": 2120,
    "stock": 24,
    "category": "mens-shirts",
    "images": [
      "https://cdn.dummyjson.com/product-images/mens-shirts/gigabyte-aorus-men-tshirt/1.webp",
      "https://cdn.dummyjson.com/product-images/mens-shirts/gigabyte-aorus-men-tshirt/2.webp",
      "https://cdn.dummyjson.com/product-images/mens-shirts/gigabyte-aorus-men-tshirt/3.webp"
    ],
    "description": "The Gigabyte Aorus Men Tshirt is a cool and casual shirt for gaming enthusiasts. With the Aorus logo and sleek design, it's perfect for expressing your gaming style.",
    "sku": "NC-1032"
  },
  {
    "name": "Man Plaid Shirt",
    "price": 2970,
    "stock": 37,
    "category": "mens-shirts",
    "images": [
      "https://cdn.dummyjson.com/product-images/mens-shirts/man-plaid-shirt/1.webp",
      "https://cdn.dummyjson.com/product-images/mens-shirts/man-plaid-shirt/2.webp",
      "https://cdn.dummyjson.com/product-images/mens-shirts/man-plaid-shirt/3.webp"
    ],
    "description": "The Man Plaid Shirt is a timeless and versatile men's shirt with a classic plaid pattern. Its comfortable fit and casual style make it a wardrobe essential for various occasions.",
    "sku": "NC-1033"
  },
  {
    "name": "Man Short Sleeve Shirt",
    "price": 1700,
    "stock": 50,
    "category": "mens-shirts",
    "images": [
      "https://cdn.dummyjson.com/product-images/mens-shirts/man-short-sleeve-shirt/1.webp",
      "https://cdn.dummyjson.com/product-images/mens-shirts/man-short-sleeve-shirt/2.webp",
      "https://cdn.dummyjson.com/product-images/mens-shirts/man-short-sleeve-shirt/3.webp"
    ],
    "description": "The Man Short Sleeve Shirt is a breezy and stylish option for warm days. With a comfortable fit and short sleeves, it's perfect for a laid-back yet polished look.",
    "sku": "NC-1034"
  },
  {
    "name": "Men Check Shirt",
    "price": 2380,
    "stock": 3,
    "category": "mens-shirts",
    "images": [
      "https://cdn.dummyjson.com/product-images/mens-shirts/men-check-shirt/1.webp",
      "https://cdn.dummyjson.com/product-images/mens-shirts/men-check-shirt/2.webp",
      "https://cdn.dummyjson.com/product-images/mens-shirts/men-check-shirt/3.webp"
    ],
    "description": "The Men Check Shirt is a classic and versatile shirt featuring a stylish check pattern. Suitable for various occasions, it adds a smart and polished touch to your wardrobe.",
    "sku": "NC-1035"
  }
] as Array<{
  name: string;
  price: number;
  stock: number;
  category: string;
  images: string[];
  description: string;
  sku: string;
}>;

const CATEGORY_META: Record<string, { slug: string; display: string }> = {
  laptops: { slug: "laptops", display: "Laptops" },
  "mens-watches": { slug: "mens-watches", display: "Watches" },
  beauty: { slug: "beauty", display: "Beauty" },
  "home-decoration": { slug: "home-decoration", display: "Home Decor" },
  "kitchen-accessories": { slug: "kitchen-accessories", display: "Kitchen" },
  fragrances: { slug: "fragrances", display: "Fragrances" },
  "mens-shirts": { slug: "mens-shirts", display: "Apparel" },
};

const DEMO_EMAIL = "demo@novacart.dev";
const DEMO_PASSWORD = "demo12345";
const ADMIN_EMAIL = "admin@novacart.dev";
const ADMIN_PASSWORD = "admin12345";

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 60);
}

function daysAgo(n: number, hours = 10): Date {
  const d = new Date();
  d.setDate(d.getDate() - n);
  d.setHours(hours, 15, 0, 0);
  return d;
}

async function main() {
  const isProduction = process.env.NODE_ENV === "production";

  // 1. Categories
  const categories: Record<string, number> = {};
  for (const meta of Object.values(CATEGORY_META)) {
    const sample = PRODUCTS.find((p) => p.category === meta.slug)!;
    const category = await prisma.category.upsert({
      where: { slug: meta.slug },
      update: { name: meta.display },
      create: {
        name: meta.display,
        slug: meta.slug,
        imageUrl: sample?.images?.[0] ?? null,
      },
    });
    categories[meta.slug] = category.id;
  }

  // 2. Products + images
  for (const p of PRODUCTS) {
    await prisma.product.upsert({
      where: { sku: p.sku },
      update: {},
      create: {
        name: p.name,
        slug: `${slugify(p.name)}-${p.sku.toLowerCase()}`,
        description: p.description || "A curated pick from the NovaCart catalog.",
        price: p.price,
        stock: p.stock,
        sku: p.sku,
        featured: ["NC-1001", "NC-1010", "NC-1016", "NC-1025", "NC-1031"].includes(p.sku),
        categoryId: categories[p.category],
        specifications: [
          { label: "Brand", value: p.name.split(" ")[0] },
          { label: "SKU", value: p.sku },
          { label: "Warranty", value: "1 year manufacturer warranty" },
          { label: "Returns", value: "7-day easy returns" },
        ],
        images: {
          create: p.images.map((url, i) => ({
            url,
            alt: `${p.name} - view ${i + 1}`,
            position: i,
          })),
        },
      },
    });
  }

  // 3. Demo customer
  const demoHash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const demo = await prisma.user.upsert({
    where: { email: DEMO_EMAIL },
    update: {},
    create: {
      name: "Demo Customer",
      email: DEMO_EMAIL,
      phone: "9876543210",
      passwordHash: demoHash,
      role: Role.USER,
    },
  });

  // 4. Dev-only admin (NEVER created in production)
  if (!isProduction) {
    const adminHash = await bcrypt.hash(ADMIN_PASSWORD, 10);
    await prisma.user.upsert({
      where: { email: ADMIN_EMAIL },
      update: {},
      create: {
        name: "Store Admin",
        email: ADMIN_EMAIL,
        phone: "9876500001",
        passwordHash: adminHash,
        role: Role.ADMIN,
      },
    });
  }

  // 5. Sample orders for the demo customer (only when none exist yet)
  const existingOrders = await prisma.order.count({ where: { userId: demo.id } });
  if (existingOrders === 0) {
    const pick = (sku: string) =>
      prisma.product.findUniqueOrThrow({ where: { sku }, include: { images: true } });
    const [macbook, watch, palette, candle, shirt] = await Promise.all([
      pick("NC-1001"),
      pick("NC-1010"),
      pick("NC-1016"),
      pick("NC-1025"),
      pick("NC-1031"),
    ]);

    const address = {
      fullName: "Demo Customer",
      phone: "9876543210",
      line1: "14, MG Road",
      line2: "Flat 3B",
      city: "Bengaluru",
      state: "Karnataka",
      postalCode: "560001",
    };

    const mkOrder = async (
      reference: string,
      status: OrderStatus,
      method: PaymentMethod,
      createdAt: Date,
      lines: Array<{ p: Awaited<ReturnType<typeof pick>>; qty: number }>,
      history: Array<{ status: OrderStatus; note?: string; at: Date }>,
    ) => {
      const subtotal = lines.reduce((s, l) => s + Number(l.p.price) * l.qty, 0);
      const shipping = subtotal >= 999 ? 0 : 79;
      return prisma.order.create({
        data: {
          reference,
          userId: demo.id,
          status,
          paymentMethod: method,
          paymentStatus:
            method === PaymentMethod.DEMO ? PaymentStatus.PAID : PaymentStatus.PENDING,
          subtotal,
          shipping,
          total: subtotal + shipping,
          createdAt,
          updatedAt: createdAt,
          items: {
            create: lines.map((l) => ({
              productId: l.p.id,
              name: l.p.name,
              price: l.p.price,
              quantity: l.qty,
              imageUrl: l.p.images[0]?.url ?? null,
            })),
          },
          shippingAddress: { create: address },
          statusHistory: {
            create: history.map((h) => ({
              status: h.status,
              note: h.note ?? null,
              createdAt: h.at,
            })),
          },
        },
      });
    };

    // Delivered — counts toward admin revenue
    await mkOrder(
      "NC-260001-DEMO1",
      OrderStatus.DELIVERED,
      PaymentMethod.DEMO,
      daysAgo(9),
      [
        { p: palette, qty: 2 },
        { p: candle, qty: 1 },
      ],
      [
        { status: OrderStatus.PLACED, note: "Order placed", at: daysAgo(9) },
        { status: OrderStatus.CONFIRMED, at: daysAgo(9, 12) },
        { status: OrderStatus.PROCESSING, at: daysAgo(8) },
        { status: OrderStatus.SHIPPED, note: "Parcel handed to carrier", at: daysAgo(7) },
        { status: OrderStatus.DELIVERED, note: "Delivered to customer", at: daysAgo(5) },
      ],
    );

    // Shipped
    await mkOrder(
      "NC-260002-SHIP1",
      OrderStatus.SHIPPED,
      PaymentMethod.DEMO,
      daysAgo(3),
      [{ p: watch, qty: 1 }],
      [
        { status: OrderStatus.PLACED, note: "Order placed", at: daysAgo(3) },
        { status: OrderStatus.CONFIRMED, at: daysAgo(3, 14) },
        { status: OrderStatus.PROCESSING, at: daysAgo(2) },
        { status: OrderStatus.SHIPPED, note: "In transit", at: daysAgo(1) },
      ],
    );

    // Placed (cancellable from the customer dashboard)
    await mkOrder(
      "NC-260003-PLAC1",
      OrderStatus.PLACED,
      PaymentMethod.COD,
      daysAgo(0, 9),
      [
        { p: macbook, qty: 1 },
        { p: shirt, qty: 2 },
      ],
      [{ status: OrderStatus.PLACED, note: "Order placed", at: daysAgo(0, 9) }],
    );

    // Cancelled
    await mkOrder(
      "NC-260004-CANC1",
      OrderStatus.CANCELLED,
      PaymentMethod.COD,
      daysAgo(6),
      [{ p: candle, qty: 3 }],
      [
        { status: OrderStatus.PLACED, note: "Order placed", at: daysAgo(6) },
        {
          status: OrderStatus.CANCELLED,
          note: "Cancelled at customer request",
          at: daysAgo(6, 15),
        },
      ],
    );
  }

  // 6. Demo customer's cart
  const cart = await prisma.cart.upsert({
    where: { userId: demo.id },
    update: {},
    create: { userId: demo.id },
  });
  const cartCount = await prisma.cartItem.count({ where: { cartId: cart.id } });
  if (cartCount === 0) {
    const [watch, candle] = await Promise.all([
      prisma.product.findUniqueOrThrow({ where: { sku: "NC-1010" } }),
      prisma.product.findUniqueOrThrow({ where: { sku: "NC-1025" } }),
    ]);
    await prisma.cartItem.createMany({
      data: [
        { cartId: cart.id, productId: watch.id, quantity: 1 },
        { cartId: cart.id, productId: candle.id, quantity: 2 },
      ],
    });
  }

  const counts = {
    categories: await prisma.category.count(),
    products: await prisma.product.count(),
    users: await prisma.user.count(),
    orders: await prisma.order.count(),
  };
  console.log("Seed complete:", counts);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
