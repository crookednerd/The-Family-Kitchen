import { test } from "node:test";
import assert from "node:assert/strict";
import { publicUrl, publicIPv4, extractRecipe } from "../server/import.mjs";
test("only public HTTPS destinations are allowed", () => {
  for (const v of [
    "http://example.com",
    "https://localhost/a",
    "https://127.0.0.1",
    "https://[::1]",
    "https://user:secret@example.com",
    "https://example.local",
    "https://example.com:8080",
  ])
    assert.throws(() => publicUrl(v));
  assert.equal(publicUrl("https://example.com/recipe").hostname, "example.com");
  for (const ip of [
    "127.0.0.1",
    "10.1.2.3",
    "172.16.0.1",
    "192.168.1.1",
    "169.254.169.254",
    "100.64.0.1",
    "0.0.0.0",
    "224.1.1.1",
  ])
    assert.equal(publicIPv4(ip), false);
  assert.equal(publicIPv4("8.8.8.8"), true);
});
test("imports graph recipes with nested instructions without losing quantities", () => {
  const recipe = {
    "@graph": [
      {
        "@type": ["Recipe"],
        name: "Mom &amp; Dad’s cake",
        description: "<p>Family favourite</p>",
        recipeIngredient: ["1 ½ cups flour", "2 eggs"],
        recipeInstructions: [
          {
            "@type": "HowToSection",
            itemListElement: [
              { text: "Mix gently." },
              { text: "Bake at 350°F." },
            ],
          },
        ],
        author: { name: "Mom" },
      },
    ],
  };
  const out = extractRecipe(
    `<script type="application/ld+json">${JSON.stringify(recipe)}</script>`,
    "https://example.com/cake",
  );
  assert.equal(out.title, "Mom & Dad’s cake");
  assert.equal(out.ingredients, "1 ½ cups flour\n2 eggs");
  assert.equal(out.steps, "Mix gently.\nBake at 350°F.");
  assert.equal(out.author, "Mom");
  assert.equal(out.description, "Family favourite");
});
test("import without structured recipe data fails clearly", () =>
  assert.throws(
    () => extractRecipe("<h1>Not a recipe</h1>", "https://example.com"),
    /no readable recipe data/,
  ));
test("all 318 original rows and all category assets are retained", async () => {
  const fs = await import("node:fs/promises");
  const source = JSON.parse(
    await fs.readFile(new URL("../recipe-source-backup.json", import.meta.url)),
  );
  const recipes = JSON.parse(
    await fs.readFile(new URL("../public/recipes.json", import.meta.url)),
  );
  const images = JSON.parse(
    await fs.readFile(new URL("../public/images.json", import.meta.url)),
  );
  assert.equal(recipes.length, 318);
  recipes.forEach((r, i) => {
    assert.equal(r.title, source[i + 1][0]);
    assert.equal(r.ingredients, source[i + 1][3] || "");
    assert.equal(r.steps, source[i + 1][4] || "");
    assert.ok(images[r.category], r.category);
  });
});

import { parseRecognizedText } from "../public/ocr-parser.js";
test("OCR parsing preserves quantities and requires explicit section headings", () => {
  const p = parseRecognizedText(
    "Grandma’s cake\nIngredients:\n1 ½ cups flour\n2 eggs\nDirections:\nMix gently\nBake 20 minutes",
  );
  assert.equal(p.ingredients, "1 ½ cups flour\n2 eggs");
  assert.equal(p.steps, "Mix gently\nBake 20 minutes");
  const noHeadings = parseRecognizedText("2 eggs\nMix gently");
  assert.equal(noHeadings.ingredients, "");
  assert.equal(noHeadings.steps, "");
  assert.equal(noHeadings.notes, "2 eggs\nMix gently");
});

test("imported JSON-LD yield and time values are presentation-ready", () => {
 const recipe={"@type":"Recipe",name:"Slow bake",recipeYield:["4","4 servings"],prepTime:"PT10M",cookTime:"PT1H5M"};
 const result=extractRecipe('<script type="application/ld+json">'+JSON.stringify(recipe)+'</script>',"https://example.com/slow");
 assert.equal(result.servings,"4");
 assert.equal(result.prep_time,"10 minutes");
 assert.equal(result.cook_time,"1 hour 5 minutes");
 const uncertain={...recipe,recipeYield:"4-6 servings",cookTime:"time varies"};
 const another=extractRecipe('<script type="application/ld+json">'+JSON.stringify(uncertain)+'</script>',"https://example.com/other");
 assert.equal(another.servings,"4-6 servings");
 assert.equal(another.cook_time,"time varies");
});
