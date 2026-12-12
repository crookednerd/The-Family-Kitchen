import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const app=readFileSync(new URL("../public/app.js",import.meta.url),"utf8");
const family=readFileSync(new URL("../public/family.js",import.meta.url),"utf8");
const css=readFileSync(new URL("../public/styles.css",import.meta.url),"utf8");
test("successful sign-in finishes the authentication flow instead of opening another modal",()=>{
 assert.match(app,/await loadUser\(\);\s*render\(\);\s*closeAll\(\);\s*toast\("Welcome back/);
 assert.doesNotMatch(app,/await loadUser\(\);\s*render\(\);\s*account\(\)/);
});
test("top-level account navigation resets the dialog history",()=>{
 assert.match(app,/function account\(\{root=true\}=\{\}\)\s*\{\s*if\(root\)closeAll\(\)/);
 assert.match(app,/function closeAll\(\)\{\s*dialogStack=\[\]/);
});
test("nested modals restore their parent and retain fullscreen modal state",()=>{
 assert.match(app,/dialogStack\.pop\(\)/);
 assert.match(app,/if\(panelRecipe&&!panelExpanded&&!window\.matchMedia\("\(max-width: 700px\)"\)\.matches\)dialog\.show\(\);else dialog\.showModal\(\)/);
});
test("desktop full-view is a bounded modal, not a viewport-wide drawer",()=>{
 assert.match(app,/if\(panelExpanded\)dialog\.showModal\(\);else dialog\.show\(\)/);
 assert.match(css,/dialog\.recipe-side-panel\.panel-expanded[\s\S]*?width:min\(960px,calc\(100vw - 96px\)\)/);
});
test("Made It and Save are above ingredients",()=>{
 const idx=app.indexOf('id="recipe-primary-actions"');
 const ingredients=app.indexOf('<h3>Ingredients</h3>',idx);
 assert.ok(idx>=0&&ingredients>idx);
 assert.match(app,/makeAction\("🍳 Made It!"/);
 assert.match(app,/makeAction\("♡ Save to My Recipe Box"/);
});
test("scorecard tiles use icons and accessible labels",()=>{
 assert.match(family,/stat-emoji/);
 assert.match(family,/stat-label/);
 assert.match(css,/stat-terra/);
 assert.match(css,/stat-honey/);
 assert.match(css,/stat-olive/);
});
test("modals do not put focus outlines on visually focused section headings",()=>{
 assert.match(css,/#dialog-body #dialog-title:focus-visible\{outline:none!important\}/);
});

test("mobile recipe dialog uses an edge-to-edge modal with a compact sticky header",()=>{
 assert.match(app,/if\(recipe && !window\.matchMedia\("\(max-width: 700px\)"\)\.matches\)dialog\.show\(\);else dialog\.showModal\(\)/);
 assert.match(css,/@media screen and \(max-width: 700px\)/);
 assert.match(css,/width: 100vw !important/);
 assert.match(css,/height: 100dvh !important/);
 assert.match(css,/inset: 0 !important/);
 assert.match(css,/dialog\.recipe-side-panel \.panel-expand\s*\{\s*display: none !important/);
});

test("email/password flows use real form inputs and never trap the submit button",()=>{
 assert.match(app,/form\.elements\.namedItem\("email"\)/);
 assert.match(app,/button\.textContent="Signing in…"/);
 assert.match(app,/button\.disabled=false;button\.textContent="Sign in"/);
 assert.match(app,/button\.textContent="Sending…"/);
 assert.match(app,/button\.disabled=false;button\.textContent="Forgot password\?"/);
 assert.match(app,/button\.textContent="Save password"/);
});
test("private member invitation can be copied and sent to the intended email",()=>{
 assert.match(app,/function displayLink\(link,message,email=""/);
 assert.match(app,/navigator\.clipboard\.writeText\(link\)/);
 assert.match(app,/location\.href="mailto:"\+encodeURIComponent\(email\)/);
 assert.match(app,/Link copied to clipboard/);
});
test("personal lists are scoped through RLS-backed RPCs",()=>{
 assert.match(app,/db\.rpc\("fk_delete_list",\{p_name:name\}\)/);
 assert.match(app,/db\.rpc\("fk_rename_list",\{p_old_name:oldName,p_new_name:name\}\)/);
 assert.match(app,/data-unbox-recipe/);
});
