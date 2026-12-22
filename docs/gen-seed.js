// One-off generator: builds backend/prisma/seed.ts with embedded product data.
const fs = require("fs");
const path = require("path");

const products = JSON.stringify(
  require("./seed-products.json"),
  null,
  2,
);

const template = fs.readFileSync(path.join(__dirname, "seed.template.txt"), "utf8");
const out = template.replace("/*__PRODUCTS__*/", products);
fs.writeFileSync(path.join(__dirname, "..", "backend", "prisma", "seed.ts"), out);
console.log("seed.ts written,", out.length, "bytes");
