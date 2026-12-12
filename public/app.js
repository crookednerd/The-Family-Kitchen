import { parseRecognizedText } from "./ocr-parser.js";
import { parseServings, formatIngredient, formatDuration, formatServingCount } from "./measurements.js";
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.86.0/+esm";
import { config } from "./config.js";
import { createFamily } from "./family.js";
import { createNutrition } from "./nutrition.js";
const db = createClient(config.supabaseUrl, config.supabaseKey, {
  auth: { storageKey: "family-kitchen-auth", detectSessionInUrl: true },
});
const incomingInvite = (() => {
 const url=new URL(location.href),token=url.searchParams.get("invite_token"),type=url.searchParams.get("invite_type")==="magiclink"?"magiclink":"invite";
 if(token){url.searchParams.delete("invite_token");url.searchParams.delete("invite_type");history.replaceState(history.state,"",url.href);}
 return {token,type};
})();
const $ = (s) => document.querySelector(s),
  esc = (s) =>
    String(s ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
let recipes = [],
  images = {},
  session = null,
  member = null,
  saved = [],
  lists = [],
  ratings = {},
  ownRatings = [],
  category = "All recipes",
  query = "",
  collection = "all",
  limit = 24,
  expanded = false,
  current = null,
  lastFocus = null,
  sortOrder = "az",
  madeCounts = new Map(),
  dialogStack = [],
  panelExpanded = false,
  panelRecipe = false;
const categories = [],
  dialog = $("#dialog");
function toast(t) {
  $("#toast").textContent = t;
  $("#toast").classList.add("visible");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => $("#toast").classList.remove("visible"), 5000);
}
function show(html,{recipe=false,root=false,replace=false}={}) {
  if(root)closeAll();
  lastFocus=document.activeElement;
  const body=$("#dialog-body");
  if(dialog.open&&body.childNodes.length){
    if(!replace){
      const fragment=document.createDocumentFragment();
      while(body.firstChild)fragment.appendChild(body.firstChild);
      dialogStack.push({fragment,recipe:panelRecipe,expanded:panelExpanded,scroll:dialog.scrollTop});
      if(dialogStack.length>14)dialogStack.shift();
    }
    dialog.close();
  }
  body.innerHTML=html;
  panelRecipe=recipe;panelExpanded=false;
  dialog.classList.toggle("recipe-side-panel",recipe);
  dialog.classList.remove("panel-expanded");
  if(!dialog.open){if(recipe && !window.matchMedia("(max-width: 700px)").matches)dialog.show();else dialog.showModal();}
  dialog.scrollTop=0;
  const title=body.querySelector("#dialog-title");
  if(title)title.tabIndex=-1;
  setTimeout(()=>title?.focus({preventScroll:true}),0);
}
function closeAll(){
  dialogStack=[];
  if(dialog.open)dialog.close();
  dialog.classList.remove("recipe-side-panel","panel-expanded");
  panelRecipe=false;panelExpanded=false;
  lastFocus?.focus?.({preventScroll:true});
}
function close(){
  if(!dialogStack.length){closeAll();return;}
  const previous=dialogStack.pop();
  if(dialog.open)dialog.close();
  const body=$("#dialog-body");body.replaceChildren(previous.fragment);
  panelRecipe=previous.recipe;panelExpanded=previous.expanded;
  dialog.classList.toggle("recipe-side-panel",panelRecipe);
  dialog.classList.toggle("panel-expanded",panelExpanded);
  if(panelRecipe&&!panelExpanded&&!window.matchMedia("(max-width: 700px)").matches)dialog.show();else dialog.showModal();
  dialog.scrollTop=previous.scroll;
}
document.addEventListener("keydown",event=>{
  if(event.key==="Escape"&&dialog.open){
    event.preventDefault();close();
  }
});
$("#close").onclick = close;
dialog.addEventListener("click", (e) => {
  if (e.target === dialog) {
    const r = dialog.getBoundingClientRect();
    if (
      e.clientX < r.left ||
      e.clientX > r.right ||
      e.clientY < r.top ||
      e.clientY > r.bottom
    )
      close();
  }
});
dialog.addEventListener("cancel", e => {e.preventDefault();close();});
const safeUrl = (s) => {
  try {
    const u = new URL(s);
    return ["https:", "http:"].includes(u.protocol) ? u.href : "";
  } catch {
    return "";
  }
};
const recipePhotos=new Map();
let photoGeneration=0;
const categoryImage=r=>images[r.category]||images.Other;
const sourcePhoto=r=>{try{const u=new URL(r.image||"");return u.protocol==="https:"&&u.hostname.includes(".")&&!u.username&&!u.password?u.href:"";}catch{return "";}};
const imageFor=r=>recipePhotos.get(r.id)||sourcePhoto(r)||categoryImage(r);
const imageAlt=r=>recipePhotos.has(r.id)?r.title+" — family cooking photo":sourcePhoto(r)?r.title+" — original recipe website photo":r.category+" illustration";
async function loadRecipePhotos(){
 const generation=++photoGeneration;recipePhotos.clear();
 if(!member)return;
 try{
 const {data,error}=await db.from("fk_cooking_posts").select("id,recipe_id,photo_path,created_at").not("photo_path","is",null).order("created_at",{ascending:true}).order("id",{ascending:true});
 if(error)throw error;
 const first=new Map();for(const p of data||[])if(p.photo_path&&!first.has(p.recipe_id))first.set(p.recipe_id,p.photo_path);
 if(!first.size)return;
 const {data:urls,error:err}=await db.storage.from("family-kitchen-uploads").createSignedUrls([...first.values()],3600);
 if(err)throw err;if(generation!==photoGeneration||!member)return;
 const byPath=new Map((urls||[]).filter(x=>x.signedUrl).map(x=>[x.path,x.signedUrl]));
 for(const [id,path] of first)if(byPath.has(path))recipePhotos.set(id,byPath.get(path));
 }catch(e){console.warn("Recipe photos unavailable",e.message);}
}
async function loadMadeCounts(){
 if(!member){madeCounts=new Map();return;}
 const {data,error}=await db.from("fk_cooking_posts").select("recipe_id").eq("kind","made");
 if(error){console.warn("Made counts unavailable",error.message);return;}
 madeCounts=new Map();
 for(const row of data||[])madeCounts.set(row.recipe_id,(madeCounts.get(row.recipe_id)||0)+1);
}
function steamRecipeCard(id){
 if(matchMedia("(prefers-reduced-motion: reduce)").matches)return;
 const targets=[...document.querySelectorAll(".card")].filter(card=>card.querySelector('[data-open="'+CSS.escape(id)+'"]'));
 for(const card of targets){
   card.querySelectorAll(".steam-overlay,.steam-fallback").forEach(node=>node.remove());
   card.classList.add("steam-active");
   const fallback=()=>{
     if(!card.isConnected)return;
     const mist=document.createElement("div");mist.className="steam-fallback";
     mist.setAttribute("aria-hidden","true");
     for(let i=0;i<9;i++){const wisp=document.createElement("span");wisp.style.setProperty("--i",i);mist.appendChild(wisp);}
     card.appendChild(mist);
     setTimeout(()=>{mist.remove();card.classList.remove("steam-active");},3300);
   };
   const video=document.createElement("video");
   video.className="steam-overlay";video.muted=true;video.playsInline=true;
   video.setAttribute("aria-hidden","true");video.preload="auto";video.src="/steam.mp4";
   video.addEventListener("ended",()=>{card.classList.remove("steam-active");video.remove();},{once:true});
   video.addEventListener("error",()=>{video.remove();fallback();},{once:true});
   card.appendChild(video);
   video.play().catch(()=>{video.remove();fallback();});
   setTimeout(()=>{video.remove();card.classList.remove("steam-active");},3500);
 }
}
function bindPhotoFallback(root){root.querySelectorAll("img[data-photo-fallback]").forEach(img=>{img.onerror=()=>{img.onerror=null;img.src=img.dataset.photoFallback;};});}

const nutrition = createNutrition({db,getUserId:()=>session?.user?.id,onSaved:()=>{}});
const family = createFamily({db,show,toast,esc,getMember:()=>member,getSession:()=>session,getRecipes:()=>recipes,onChanged:()=>render(),onRecipeSelected:r=>openRecipe(r),onManageMembers:()=>manageMembers(),onBack:()=>close()});
function portrait(r){if(!member)return "";const p=family.profileById(r.contributor_id);return p?family.avatar(p,"tiny"):"";}
function authorName(r){return family.displayName(r.contributor_id,r.author||"");}
function card(r) {
  const rating = ratings[r.id],
    starred = saved.some(
      (x) => x.recipe_id === r.id && x.list_name === "Starred",
    );
  return `<article class="card"><button class="recipe-open" data-open="${esc(r.id)}" aria-label="Read ${esc(r.title)}"><img src="${esc(imageFor(r))}" alt="${esc(imageAlt(r))}" referrerpolicy="no-referrer" data-photo-fallback="${esc(categoryImage(r))}" loading="lazy" width="400" height="258"><span class="card-content"><span class="card-cat">${esc(r.category)}</span><span class="card-title">${esc(r.title)}</span>${authorName(r) ? `<span class="card-author">${portrait(r)}From ${esc(authorName(r))}</span>` : ""}</span></button><div class="card-bottom"><span class="rating-summary">${rating ? `★ ${rating.average} (${rating.votes})` : "☆ Not rated yet"}</span><button class="save" data-star="${esc(r.id)}" aria-pressed="${starred}" aria-label="${starred ? "Unstar" : "Star"} ${esc(r.title)}">${starred ? "★" : "☆"}</button></div></article>`;
}
function bindCards(root) {
  bindPhotoFallback(root);
  root
    .querySelectorAll("[data-open]")
    .forEach(
      (b) =>
        (b.onclick = () =>
          openRecipe(recipes.find((r) => r.id === b.dataset.open))),
    );
  root
    .querySelectorAll("[data-star]")
    .forEach((b) => (b.onclick = () => star(b.dataset.star)));
}
function drawCategories() {
  const shown = expanded ? categories : categories.slice(0, 6);
  $("#category-grid").innerHTML = shown
    .map(
      (c) =>
        `<button class="category-card" data-category="${esc(c)}" aria-pressed="${category === c}"><img src="${esc(images[c] || images.Other)}" alt="" loading="lazy"><span>${esc(c)}</span></button>`,
    )
    .join("");
  $("#category-grid")
    .querySelectorAll("button")
    .forEach(
      (b) =>
        (b.onclick = () => {
          category =
            category === b.dataset.category
              ? "All recipes"
              : b.dataset.category;
          $("#category").value = category;
          limit = 24;
          render();
          $("#recipes").scrollIntoView({ behavior: "smooth" });
        }),
    );
  $("#category-toggle").textContent = expanded
    ? "Show fewer categories ↑"
    : "Show all categories ↓";
  $("#category-toggle").setAttribute("aria-expanded", expanded);
}
function render() {
  drawCategories();
  const f = recipes.filter(
    (r) =>
      (category === "All recipes" || r.category === category) &&
      (!query ||
        [r.title, r.author, authorName(r), r.category, r.ingredients, r.description]
          .join(" ")
          .toLowerCase()
          .includes(query)) &&
      (collection === "all" ||
        saved.some(
          (s) =>
            s.recipe_id === r.id &&
            s.list_name ===
              (collection === "starred" ? "Starred" : collection.slice(5)),
        )),
  );
  const ordered=[...f].sort((a,b)=>{
    const alpha=a.title.localeCompare(b.title,undefined,{sensitivity:"base"});
    if(sortOrder==="za")return -alpha;
    if(sortOrder==="made")return (madeCounts.get(b.id)||0)-(madeCounts.get(a.id)||0)||alpha;
    if(sortOrder==="rating")return (Number(ratings[b.id]?.average)||0)-(Number(ratings[a.id]?.average)||0)||(Number(ratings[b.id]?.votes)||0)-(Number(ratings[a.id]?.votes)||0)||alpha;
    if(sortOrder==="new"||sortOrder==="old"){
      const x=a.created_at?Date.parse(a.created_at):null,y=b.created_at?Date.parse(b.created_at):null;
      if(x===null||y===null)return x===null&&y===null?alpha:x===null?1:-1;
      return (sortOrder==="new"?y-x:x-y)||alpha;
    }
    return alpha;
  });
  $("#grid").innerHTML = ordered.slice(0, limit).map(card).join("");
  $("#grid").setAttribute("aria-busy","false");
  bindCards($("#grid"));
  $("#count").textContent =
    `${f.length} ${f.length === 1 ? "recipe" : "recipes"}${category === "All recipes" ? "" : " · " + category}`;
  $("#recipes-title").textContent =
    collection === "all"
      ? category === "All recipes"
        ? "All recipes"
        : category
      : collection === "starred"
        ? "Starred recipes"
        : collection.slice(5);
  $("#empty").hidden = f.length > 0;
  $("#more").hidden = f.length <= limit;
  $("#newly").hidden =
    !!query || category !== "All recipes" || collection !== "all";
  renderFeatured();
}
let picks = [];
function renderFeatured() {
  const fresh = recipes
    .filter((r) => r.created_at)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  const data = fresh.length ? fresh.slice(0, 4) : picks;
  $("#new-title").textContent = fresh.length
    ? "Newly Added"
    : "From the recipe box";
  $("#new-note").textContent = fresh.length
    ? "The latest recipes shared around our table."
    : "A few recipes picked at random from our family collection.";
  $("#featured").innerHTML = data.map(card).join("");
  $("#featured").setAttribute("aria-busy","false");
  bindCards($("#featured"));
}
$("#category-toggle").onclick = () => {
  expanded = !expanded;
  drawCategories();
};
$("#category").onchange = (e) => {
  category = e.target.value;
  limit = 24;
  render();
};
$("#search").oninput = (e) => {
  query = e.target.value.trim().toLowerCase();
  limit = 24;
  render();
};
$("#sort").onchange = e => {sortOrder=e.target.value;render();};
$("#collection").onchange = (e) => {
  collection = e.target.value;
  if (collection !== "all" && !needMember()) {
    $("#collection").value = "all";
    collection = "all";
    return;
  }
  render();
};
$("#clear").onclick = () => {
  category = "All recipes";
  query = "";
  collection = "all";
  $("#search").value = "";
  $("#category").value = category;
  $("#collection").value = "all";
  render();
};
$("#more").onclick = () => {
  limit += 24;
  render();
};
$("#top").onclick = () => window.scrollTo({ top: 0, behavior: "smooth" });
window.addEventListener(
  "scroll",
  () => ($("#top").hidden = window.scrollY < 500),
  { passive: true },
);
async function load() {
 const [backup,art,live]=await Promise.allSettled([
  fetch("recipes.json").then(r=>{if(!r.ok)throw Error("Backup unavailable");return r.json();}),
  fetch("images.json").then(r=>{if(!r.ok)throw Error("Artwork unavailable");return r.json();}),
  db.from("fk_recipes").select("*").order("created_at",{ascending:false,nullsFirst:false})
 ]);
 images=art.status==="fulfilled"?art.value:{};
 recipes=live.status==="fulfilled"&&!live.value.error&&live.value.data?.length?live.value.data:backup.status==="fulfilled"?backup.value:[];
 if(!recipes.length)throw Error("Could not load recipes. Please refresh to retry.");
 if(live.status!=="fulfilled"||live.value.error)toast("Live recipes are temporarily unavailable. Showing the saved collection.");
 categories.splice(0,categories.length,...[...new Set(recipes.map(r=>r.category))].sort());
 $("#category").innerHTML=["All recipes",...categories].map(c=>`<option>${esc(c)}</option>`).join("");
 picks=[...recipes].sort(()=>Math.random()-.5).slice(0,4);
 render();
 const id=new URLSearchParams(location.search).get("recipe");
 await Promise.allSettled([loadRatings(),loadUser(),nutrition.load()]);
 render();
 if(id){const r=recipes.find(r=>r.id===id);if(r)openRecipe(r);}
}
async function loadRatings() {
  const { data } = await db.rpc("fk_rating_summary");
  if (data) ratings = Object.fromEntries(data.map((x) => [x.recipe_id, x]));
}
async function loadUser() {
  ({
    data: { session },
  } = await db.auth.getSession());
  member = null;
  saved = [];
  lists = [];
  ownRatings = [];
  if (session) {
    const m = await db
      .from("fk_members")
      .select("*")
      .eq("email", session.user.email.toLowerCase())
      .maybeSingle();
    member = m.data;
    if (member) {
      const [s, l, r] = await Promise.all([
        db.from("fk_saved").select("*"),
        db.from("fk_lists").select("*"),
        db.from("fk_ratings").select("*"),
      ]);
      saved = s.data || [];
      lists = l.data || [];
      ownRatings = r.data || [];
    }
  }
  $("#account").textContent = member
    ? "My kitchen"
    : session
      ? "Account"
      : "Sign in";
  updateLists();
  if(member) await Promise.all([family.load(),loadRecipePhotos(),loadMadeCounts()]); else {family.reset();++photoGeneration;recipePhotos.clear();madeCounts=new Map();}
}
function updateLists() {
  const old = $("#collection").value;
  $("#collection").innerHTML =
    `<option value="all">All recipes</option><option value="starred">★ Starred recipes</option>` +
    lists
      .map((l) => `<option value="list:${esc(l.name)}">${esc(l.name)}</option>`)
      .join("");
  $("#collection").value = old || "all";
}
function needMember() {
  if (member) return true;
  account();
  return false;
}
async function star(id) {
  if (!needMember()) return;
  const exists = saved.some(
    (s) => s.recipe_id === id && s.list_name === "Starred",
  );
  const { error } = exists
    ? await db
        .from("fk_saved")
        .delete()
        .eq("recipe_id", id)
        .eq("list_name", "Starred")
    : await db.from("fk_saved").insert({ recipe_id: id, list_name: "Starred" });
  if (error) return toast("Could not save: " + error.message);
  await loadUser();
  render();
  if (dialog.open && current) openRecipe(current);
  toast(
    exists ? "Removed from starred recipes" : "Saved to your starred recipes",
  );
}

async function familyCollections(r=null,{replace=false}={}){
const {data,error}=await db.from("fk_family_collections").select("id,name,fk_family_collection_recipes(recipe_id)").order("name");if(error)return toast(error.message);
show('<h2 id="dialog-title">Family collections</h2><form id="family-create" class="form"><label>New collection<input name="name" maxlength="80" required></label><button class="primary">Create</button></form>'+data.map(c=>'<details><summary>'+esc(c.name)+' ('+c.fk_family_collection_recipes.length+')</summary>'+c.fk_family_collection_recipes.map(x=>{const recipe=recipes.find(y=>y.id===x.recipe_id);return recipe?'<p><button class="text-btn" data-family-open="'+esc(recipe.id)+'">'+esc(recipe.title)+'</button></p>':''}).join("")+(r?'<button class="secondary" data-family-add="'+esc(c.id)+'">Add this recipe</button>':'')+'</details>').join(""),{replace});
$("#family-create").onsubmit=async e=>{e.preventDefault();const b=e.target.querySelector('button[type="submit"],button:not([type])');if(b.disabled)return;b.disabled=true;b.textContent="Creating…";const name=String(new FormData(e.target).get("name")||"").trim();try{if(!name)throw Error("Enter a collection name.");const {error}=await db.from("fk_family_collections").insert({name});if(error)throw error;await familyCollections(r,{replace:true});toast("Family collection created.");}catch(error){toast(error.message);b.disabled=false;b.textContent="Create";}};
$$("[data-family-open]").forEach(b=>b.onclick=()=>openRecipe(recipes.find(x=>x.id===b.dataset.familyOpen)));
$$("[data-family-add]").forEach(b=>b.onclick=async()=>{const {error}=await db.from("fk_family_collection_recipes").insert({collection_id:b.dataset.familyAdd,recipe_id:r.id});if(error)return toast(error.message);toast("Added to family collection");familyCollections(r,{replace:true});});
}

const editableFields=["title","description","category","ingredients","steps","link","notes","servings","prep_time","cook_time"];
function canEditRecipe(r){return !!member && (family.isManager() || (r.contributor_id && r.contributor_id===family.myId()) || (r.created_by && r.created_by===session?.user?.id));}
function contributorChoices(selected){
 const people=family.profiles().slice().sort((a,b)=>{
   const named=p=>/^[A-ZÀ-ÖØ-Þ][a-zà-öø-ÿ'-]*(?:\s|$)/u.test((p.display_name||"").trim());
   return Number(named(b))-Number(named(a))||a.display_name.localeCompare(b.display_name);
 });
 return '<option value="">Select a family member…</option>'+people.map(p=>'<option value="'+esc(p.id)+'" '+(p.id===selected?'selected':'')+'>'+esc(p.display_name)+'</option>').join("")+'<option value="other">Other — type a name</option>';
}
function wireContributorSelect(form){
 const select=form.querySelector('[name="contributor_id"]'),custom=form.querySelector('[name="manual_author"]');
 if(!select||!custom)return;
 const update=()=>{custom.hidden=select.value!=="other";custom.required=select.value==="other";};
 select.onchange=update;update();
}
function contributorValues(form){
 const selected=form.elements.namedItem("contributor_id").value;
 const author=selected==="other"?form.elements.namedItem("manual_author").value.trim():selected?family.displayName(selected):"";
 if(selected==="other"&&!author)throw Error("Enter a contributor name");
 return {contributor_id:selected&&selected!=="other"?selected:null,author};
}
function attributionEditor(r){
 if(!family.isManager()||authorName(r))return "";
 return '<form id="quick-attribution" class="quick-attribution"><label for="quick-contributor">Who shared this recipe?</label><select id="quick-contributor" name="contributor_id">'+contributorChoices(r.contributor_id)+'</select><input name="manual_author" maxlength="200" placeholder="Enter contributor name" aria-label="Other contributor name" hidden><button type="submit" class="secondary">Save contributor</button></form>';
}
async function editRecipe(r){
 if(!canEditRecipe(r))return toast("You can edit your own recipes, or any recipe as an editor.");
 const manager=family.isManager();
 const authorField=manager?'<fieldset class="contributor-fieldset"><legend>Recipe contributor</legend><select name="contributor_id">'+contributorChoices(r.contributor_id)+'</select><input name="manual_author" maxlength="200" placeholder="Another contributor name" value="'+esc(r.contributor_id?"":r.author)+'" hidden></fieldset>':"";
 const fields=editableFields.map(k=>'<label>'+esc(k.replaceAll("_"," "))+(k==="category"?'<select name="category">'+categories.map(c=>'<option '+(c===r.category?'selected':'')+'>'+esc(c)+'</option>').join("")+'</select>':'<textarea name="'+k+'" '+(k==="title"?"required":"")+'>'+esc(r[k])+'</textarea>')+'</label>').join("");
 show('<h2 id="dialog-title">Edit recipe</h2><p class="muted">Changes are saved to recipe revision history.</p><form id="edit-recipe" class="form">'+authorField+fields+'<button type="submit" class="primary">Save changes</button></form>');
 const form=$("#edit-recipe");
 if(manager)wireContributorSelect(form);
 form.onsubmit=async e=>{
  e.preventDefault();const button=form.querySelector('[type="submit"]');button.disabled=true;
  try{
   const values={...Object.fromEntries(new FormData(form))};
   delete values.manual_author;delete values.contributor_id;
   if(manager&&form.elements.namedItem("contributor_id").value)Object.assign(values,contributorValues(form));
   const {data,error}=await db.from("fk_recipes").update(values).eq("id",r.id).select().single();
   if(error)throw error;
   recipes=recipes.map(x=>x.id===r.id?data:x);
   await Promise.allSettled([family.load()]);render();closeAll();openRecipe(data);toast("Recipe updated");
   if(r.ingredients!==data.ingredients||r.servings!==data.servings)nutrition.calculate(data).then(()=>toast("Nutrition calculation updated")).catch(e=>console.warn("Nutrition update unavailable:",e.message));
  }catch(err){toast(err.message);button.disabled=false;}
 };
}

async function revisionHistory(r){
 const {data,error}=await db.from("fk_recipe_revisions").select("*").eq("recipe_id",r.id).order("edited_at",{ascending:false});if(error)return toast(error.message);
 show('<h2 id="dialog-title">Revision history</h2>'+data.map(v=>'<details><summary>'+esc(v.editor_name)+' · '+esc(new Date(v.edited_at).toLocaleString())+'</summary>'+editableFields.map(k=>'<p><strong>'+esc(k)+'</strong><br>'+esc(v.previous_values[k])+'</p>').join("")+(canEditRecipe(r)?'<button data-restore="'+v.id+'">Restore this version</button>':'')+'</details>').join("")+(data.length?'':'<p>No edits yet.</p>')+'<button id="back-recipe">Back to recipe</button>');
 $("#back-recipe").onclick=()=>close();$$("[data-restore]").forEach(b=>b.onclick=async()=>{if(!confirm("Restore this version?"))return;const {error}=await db.rpc("fk_restore_recipe",{revision_id:Number(b.dataset.restore)});if(error)return toast(error.message);const result=await db.from("fk_recipes").select("*").eq("id",r.id).single();if(result.error)return toast(result.error.message);recipes=recipes.map(x=>x.id===r.id?result.data:x);render();close();openRecipe(result.data);});
}
async function madeIt(r){
 if(!needMember())return;
 show('<h2 id="dialog-title">Made It! 🍳</h2><p class="muted">Share your version with the family. Photos, comments and a rating are all optional.</p><form id="made-it-form" class="form"><fieldset class="made-rating"><legend>How did it turn out?</legend><input type="hidden" name="stars" value=""><div id="made-stars" class="made-stars" role="group" aria-label="Rate this recipe">'+[1,2,3,4,5].map(n=>'<button type="button" data-made-star="'+n+'" aria-label="'+n+' star'+(n===1?'':'s')+'" aria-pressed="false">☆</button>').join("")+'</div></fieldset><label>Upload photos <span class="muted">(up to 5)</span><input type="file" name="photos" multiple accept="image/jpeg,image/png,image/webp"></label><label>Comments or substitutions<textarea name="body" maxlength="4000" placeholder="What did you think? Did you change anything?"></textarea></label><button type="submit" class="primary">Submit Made It!</button><p id="made-status" class="muted" aria-live="polite"></p></form>');
 const form=$("#made-it-form"),field=form.elements.namedItem("stars");
 form.querySelectorAll("[data-made-star]").forEach(b=>b.onclick=()=>{
  field.value=b.dataset.madeStar;
  form.querySelectorAll("[data-made-star]").forEach(star=>{
   const filled=Number(star.dataset.madeStar)<=Number(field.value);
   star.textContent=filled?"★":"☆";star.setAttribute("aria-pressed",star===b?"true":"false");
  });
 });
 form.onsubmit=async e=>{
  e.preventDefault();const button=form.querySelector('[type="submit"]');button.disabled=true;
  const status=$("#made-status"),uploaded=[];
  try{
   const files=[...form.elements.namedItem("photos").files];
   if(files.length>5)throw Error("Choose up to five photos.");
   for(const file of files){
    if(!["image/jpeg","image/png","image/webp"].includes(file.type))throw Error("Use a JPG, PNG or WebP photo.");
    if(file.size>10*1024*1024)throw Error("Each photo must be 10 MB or smaller.");
    status.textContent="Uploading photo "+(uploaded.length+1)+" of "+files.length+"…";
    const bmp=await createImageBitmap(file);
    const scale=Math.min(1,1400/Math.max(bmp.width,bmp.height));
    const canvas=document.createElement("canvas");
    canvas.width=Math.max(1,Math.round(bmp.width*scale));
    canvas.height=Math.max(1,Math.round(bmp.height*scale));
    canvas.getContext("2d").drawImage(bmp,0,0,canvas.width,canvas.height);bmp.close();
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/jpeg",.82));
    if(!blob)throw Error("Could not prepare photo");
    const path=session.user.id+"/"+crypto.randomUUID()+".jpg";
    const upload=await db.storage.from("family-kitchen-uploads").upload(path,blob,{contentType:"image/jpeg"});
    if(upload.error)throw upload.error;
    uploaded.push(path);
   }
   status.textContent="Saving to your family recipe box…";
   const body=form.elements.namedItem("body").value.trim(),stars=Number(field.value)||null;
   // One database insert makes the cooking post and accompanying photo metadata atomic.
   const posts=[{recipe_id:r.id,kind:"made",body,photo_path:uploaded[0]||null},
     ...uploaded.slice(1).map(path=>({recipe_id:r.id,kind:"photo",body:"",photo_path:path}))];
   const postResult=await db.from("fk_cooking_posts").insert(posts);
   if(postResult.error)throw postResult.error;
   if(stars){
    const rating=await db.from("fk_ratings").upsert({user_id:session.user.id,recipe_id:r.id,stars});
    if(rating.error)toast("Made It! saved, but your rating could not be saved: "+rating.error.message);
   }
   await Promise.allSettled([loadRecipePhotos(),loadRatings(),loadMadeCounts(),family.load()]);
   render();closeAll();steamRecipeCard(r.id);toast("Made It! Your family recipe box has been updated.");
  }catch(error){
   // Uploaded objects that are not referenced by a saved post may safely be removed.
   const saved=await db.from("fk_cooking_posts").select("photo_path").eq("recipe_id",r.id).in("photo_path",uploaded.length?uploaded:["__none__"]);
   if(!saved.error){
     const used=new Set((saved.data||[]).map(row=>row.photo_path));
     const unused=uploaded.filter(path=>!used.has(path));
     if(unused.length)await db.storage.from("family-kitchen-uploads").remove(unused);
   }
   status.textContent=error.message;button.disabled=false;
  }
 };
}
async function exportRecipes(){if(!family.isManager())return;let rows=[];for(let i=0;;i+=500){const {data,error}=await db.from("fk_recipes").select("*").order("id").range(i,i+499);if(error)return toast(error.message);rows.push(...data);if(data.length<500)break;}const url=URL.createObjectURL(new Blob([JSON.stringify(rows,null,2)],{type:"application/json"}));const a=document.createElement("a");a.href=url;a.download="family-kitchen-recipes.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}

function openRecipe(r) {
  if(!r)return;
  if(panelRecipe&&dialog.open){dialogStack=[];dialog.close();}
  current = r;
  const servingInfo = parseServings(r.servings);
   const ingredients = r.ingredients?.split("\n").filter((x) => x.trim()) || [],
    steps = r.steps?.split("\n").filter((x) => x.trim()) || [],
    url = safeUrl(r.link);
  show(
    `<article class="recipe-detail"><img class="recipe-hero" src="${esc(imageFor(r))}" alt="${esc(imageAlt(r))}" referrerpolicy="no-referrer" data-photo-fallback="${esc(categoryImage(r))}"><p class="eyebrow">${esc(r.category)}</p><h2 id="dialog-title">${esc(r.title)}</h2>${authorName(r) ? `<p class="attribution">${family.recipeAuthor(r)}</p>` : ""}${attributionEditor(r)}${r.description ? `<p class="description">${esc(r.description)}</p>` : ""}${[
      r.servings && "Serves " + formatServingCount(r.servings),
      r.prep_time && "Prep: " + formatDuration(r.prep_time),
      r.cook_time && "Cook: " + formatDuration(r.cook_time),
    ]
      .filter(Boolean)
      .map((x) => `<span>${esc(x)} · </span>`)
      .join(
        "",
      )}<div class="recipe-primary-actions" id="recipe-primary-actions"></div>${ingredients.length ? `<section class="recipe-cooking-controls" aria-label="Cooking measurements"><div class="recipe-serving-control"><div><strong>Servings</strong>${!servingInfo?`<small>Set a serving count in Edit recipe to enable scaling.</small>`:""}</div>${servingInfo?`<div class="recipe-stepper"><button type="button" id="recipe-serving-down" aria-label="Decrease servings">−</button><output id="recipe-servings-value" aria-live="polite">${servingInfo}</output><button type="button" id="recipe-serving-up" aria-label="Increase servings">+</button></div>`:""}</div><label class="recipe-unit-label" for="recipe-unit-mode">Measure ingredients<select id="recipe-unit-mode"><option value="original">Original measurements</option><option value="cups">Cups &amp; spoons</option><option value="metric">Grams &amp; mL</option></select></label><p class="recipe-conversion-note">Conversions are approximate; unknown ingredients keep their original units.</p></section><h3>Ingredients</h3><ul id="recipe-ingredient-list">${ingredients.map((x) => `<li>${esc(x.replace(/\s*\|\s*/, " "))}</li>`).join("")}</ul>` : ""}${steps.length ? `<h3>Instructions</h3><ol>${steps.map((x) => `<li>${esc(x)}</li>`).join("")}</ol>` : ""}${r.notes ? `<h3>Family notes</h3><p class="description">${esc(r.notes)}</p>` : ""}${!ingredients.length && !steps.length ? '<p class="notice">This recipe has no typed ingredients or instructions yet. Check the original below if one is attached.</p>' : ""}${url ? `<p><a href="${esc(url)}" target="_blank" rel="noopener noreferrer">View original recipe ↗</a></p>` : ""}${r.attachment_path ? '<button id="attachment" class="secondary">Open original upload ↗</button>' : ""}${nutrition.display(r,esc)}<div class="actions"><button id="save-list" class="secondary">Save to My Recipe Box</button><button id="print" class="secondary">Print recipe</button><button id="share" class="secondary">Copy link</button></div></article>`,
    {recipe:true});
  bindPhotoFallback($("#dialog-body"));
   const unitSelect=$("#recipe-unit-mode"),ingredientList=$("#recipe-ingredient-list");
   let chosenServings=servingInfo;
   if(unitSelect&&ingredientList){
     try{const pref=localStorage.getItem("family-kitchen-unit-mode");if(["original","metric","cups"].includes(pref))unitSelect.value=pref;}catch{}
     const updateIngredients=()=>{
       ingredientList.replaceChildren(...ingredients.map(line=>{const li=document.createElement("li");li.textContent=formatIngredient(line,{baseServings:servingInfo,servings:chosenServings,unitMode:unitSelect.value});return li;}));
       const out=$("#recipe-servings-value");if(out)out.textContent=chosenServings;
     };
     $("#recipe-serving-down")?.addEventListener("click",()=>{chosenServings=Math.max(1,chosenServings-1);updateIngredients();});
     $("#recipe-serving-up")?.addEventListener("click",()=>{chosenServings=Math.min(200,chosenServings+1);updateIngredients();});
     unitSelect.addEventListener("change",()=>{try{localStorage.setItem("family-kitchen-unit-mode",unitSelect.value);}catch{}updateIngredients();});
     updateIngredients();
   }
  if(member)document.querySelectorAll("#dialog-body [data-family-profile]").forEach(b=>b.onclick=()=>family.openProfile(b.dataset.familyProfile));
  const actions=$(".recipe-detail .actions");
  const primaryActions=$("#recipe-primary-actions");
  if(member){
    const makeAction=(label,fn,kind)=>{const b=document.createElement("button");b.type="button";b.className=kind;b.textContent=label;b.onclick=fn;return b;};
    primaryActions.append(
      makeAction("🍳 Made It!",()=>madeIt(r),"primary"),
      makeAction("♡ Save to My Recipe Box",()=>saveToList(r),"secondary")
    );
    $("#save-list").remove();
    if(canEditRecipe(r))actions.prepend(makeAction("Edit recipe",()=>editRecipe(r),"secondary"));
    actions.append(makeAction("Revision history",()=>revisionHistory(r),"secondary"));
  } else {
    primaryActions.append(actions.querySelector("#save-list"));
  }
  const expand=document.createElement("button");expand.type="button";expand.className="secondary panel-expand";
  expand.textContent="⛶ Full view";expand.setAttribute("aria-label","Expand recipe to full screen");
  expand.onclick=()=>{const scroll=dialog.scrollTop;panelExpanded=!panelExpanded;dialog.close();dialog.classList.toggle("panel-expanded",panelExpanded);if(panelExpanded)dialog.showModal();else dialog.show();dialog.scrollTop=scroll;expand.textContent=panelExpanded?"↙ Side panel":"⛶ Full view";expand.setAttribute("aria-label",panelExpanded?"Return to side panel":"Open recipe in a centred full view");};
  $(".recipe-detail").prepend(expand);
  const quick=$("#quick-attribution");
  if(quick){
   wireContributorSelect(quick);
   quick.onsubmit=async e=>{
    e.preventDefault();const b=quick.querySelector('button[type="submit"]');b.disabled=true;
    try{
     const values=contributorValues(quick);
     const {data,error}=await db.from("fk_recipes").update(values).eq("id",r.id).select().single();
     if(error)throw error;
     recipes=recipes.map(x=>x.id===r.id?data:x);
     await family.load();render();closeAll();openRecipe(data);toast("Recipe contributor saved");
    }catch(error){toast(error.message);b.disabled=false;}
   };
  }
  $("#print").onclick = () => window.print();
  $("#share").onclick = async () => {
    const u = new URL(location.href);
    u.search = "";
    u.searchParams.set("recipe", r.id);
    try {
      await navigator.clipboard.writeText(u.href);
      toast("Recipe link copied");
    } catch {
      toast("Copy this address: " + u.href);
    }
  };
  $("#save-list")?.addEventListener("click", () => saveToList(r));
  $("#attachment")?.addEventListener("click", async () => {
    if (!needMember()) return;
    const win = window.open("about:blank", "_blank");
    if (win) win.opener = null;
    const { data, error } = await db.storage
      .from("family-kitchen-uploads")
      .createSignedUrl(r.attachment_path, 120);
    if (error) {
      win?.close();
      toast(error.message);
    } else if (win) win.location = data.signedUrl;
  });
  $$("[data-rate]").forEach(
    (b) =>
      (b.onclick = async () => {
        if (!needMember()) return;
        const { error } = await db.from("fk_ratings").upsert({
          user_id: session.user.id,
          recipe_id: r.id,
          stars: Number(b.dataset.rate),
        });
        if (error) return toast(error.message);
        await loadRatings();
        await loadUser();
        render();
        openRecipe(r);
        toast("Your rating has been saved");
      }),
  );
}
const $$ = (s) => [...document.querySelectorAll(s)];
async function backfillNutrition(){
 if(!family.isManager())return toast("Editor permission required");
 show('<h2 id="dialog-title">Canadian nutrition backfill</h2><p class="muted">Calculate estimates from the official Health Canada Canadian Nutrient File. Incomplete recipes are flagged instead of guessed. You can continue browsing after this completes.</p><p id="nutrition-progress" role="status">Preparing nutrition estimates…</p><button id="nutrition-stop" class="secondary">Return to My Kitchen</button>');
 $("#nutrition-stop").onclick=()=>close();
 const output=$("#nutrition-progress");
 try{
  const summary=await nutrition.backfill(recipes,({done,failed,skipped,total})=>{
   if(output.isConnected)output.textContent="Processed "+done+" of "+total+" · "+skipped+" already current · "+failed+" failed";
  });
  if(output.isConnected)output.textContent="Finished: "+summary.done+" processed, "+summary.skipped+" unchanged, "+summary.failed+" failed.";
  toast("Canadian nutrition backfill finished");
 }catch(error){if(output.isConnected)output.textContent="Nutrition backfill unavailable: "+error.message;}
}
function account({root=true}={}) {
  if(root)closeAll();
  current = null;
  if (session) {
    show(
      `<div class="kitchen-home"><div class="kitchen-intro"><p class="eyebrow">YOUR FAMILY RECIPE BOX</p><h2 id="dialog-title">Your kitchen</h2><p>${esc(member?.display_name||session.user.email)} · ${member?.role==="admin"?"Owner":member?.can_edit_recipes?"Recipe editor":"Family member"}</p></div>${member ? '<p class="muted kitchen-sync">Your stars and personal lists sync when you sign in on another device.</p><div class="kitchen-actions"><button id="my-lists" class="secondary">My Recipe Box</button><button id="family-directory" class="secondary">Meet the family</button><button id="my-profile" class="secondary">My foodie profile</button><button id="family-collections" class="secondary">Family collections</button></div>' : '<p class="notice">This account has not been added to Family Kitchen yet. Ask Crystal to add your email address.</p>'}${(member?.role === "admin" || member?.can_edit_recipes) ? '<div class="kitchen-admin-actions"><h3>Family management</h3><div class="kitchen-actions"><button id="members" class="secondary">Manage family members</button><button id="backfill-nutrition" class="secondary">Backfill Canadian nutrition</button>' : ""}${(member?.role === "admin" || member?.can_edit_recipes) ? '<button id="export-recipes" class="secondary">Export recipes</button></div></div>' : ""}<div class="kitchen-session"><button id="logout" class="secondary">Sign out</button></div></div>`,
    );
    $("#logout").onclick = async () => {
      await db.auth.signOut();
      await loadUser();
      collection = "all";
      render();
      closeAll();
    };
    $("#export-recipes")?.addEventListener("click", exportRecipes);
    $("#my-lists")?.addEventListener("click", manageLists);
    $("#family-directory")?.addEventListener("click", family.openFamily);
    $("#my-profile")?.addEventListener("click",()=>family.openProfile(family.myId()));
    $("#family-collections")?.addEventListener("click",()=>familyCollections());
    $("#members")?.addEventListener("click", manageMembers);
    $("#backfill-nutrition")?.addEventListener("click", backfillNutrition);
    return;
  }
  show(
    `<h2 id="dialog-title">Welcome to the kitchen</h2><p>Sign in to share recipes, rate favourites, and keep your own lists.</p><form id="auth" class="form"><label>Email<input name="email" type="email" required autocomplete="email"></label><label>Password<input name="password" type="password" required autocomplete="current-password"></label><p id="auth-message" class="error" role="alert"></p><button class="primary" type="submit">Sign in</button><p class="notice">New here? Ask Crystal for your private invitation link to set up your account.</p><button id="reset" class="text-btn" type="button">Forgot password?</button><p class="muted">Crystal needs to add your email to Family Kitchen before you can contribute. If you already use Stream North, use the same email and password.</p></form>`,
  );
  $("#auth").onsubmit = async (e) => {
    e.preventDefault();
    const button=e.target.querySelector('[type="submit"]');if(button.disabled)return;
    button.disabled=true;button.textContent="Signing in…";
    const f = new FormData(e.target);
    try{
      const {error}=await db.auth.signInWithPassword({email:f.get("email"),password:f.get("password")});
      if(error)throw error;
      await loadUser();render();closeAll();toast("Welcome back to the kitchen!");
    }catch(error){$("#auth-message").textContent=error.message||"Could not sign in.";button.disabled=false;button.textContent="Sign in";}
  };
  $("#reset").onclick = async () => {
    const form=$("#auth"),email=form.elements.namedItem("email"),button=$("#reset");
    if(!email.reportValidity()||button.disabled)return;
    button.disabled=true;button.textContent="Sending…";
    try{
      const {error}=await db.auth.resetPasswordForEmail(email.value,{redirectTo:location.origin+location.pathname});
      $("#auth-message").textContent=error?error.message:"Check your email for a password reset link.";
    }catch(error){$("#auth-message").textContent=error.message||"Could not send reset email.";}finally{button.disabled=false;button.textContent="Forgot password?";}
  };
}
$("#account").onclick = () => account({root:true});
$("#family-nav").onclick = () => {closeAll();family.openFamily();};
$("#family-all")?.addEventListener("click",family.openFamily);

function validBoxName(value, original="") {
 const name=String(value||"").trim().replace(/\s+/g," ");
 if(!name||name.length>60)throw Error("Use a name between 1 and 60 characters.");
 if(name.toLowerCase()==="starred")throw Error("Starred is reserved for favourites.");
 if(lists.some(l=>l.name.toLowerCase()===name.toLowerCase()&&l.name!==original))throw Error("A recipe box already has that name.");
 return name;
}
function manageLists({replace=false}={}) {
 if(!needMember())return;
 current=null;
 const rows=lists.map(l=>{
  const count=saved.filter(x=>x.list_name===l.name).length;
  return `<article class="recipe-box-row"><div class="recipe-box-info"><strong>${esc(l.name)}</strong><small>${count} ${count===1?"recipe":"recipes"}</small></div><div class="recipe-box-actions"><button class="secondary" type="button" data-view-list="${esc(l.name)}">View recipes</button><button class="secondary" type="button" data-rename-list="${esc(l.name)}">Rename</button><button class="text-btn" type="button" data-delete-list="${esc(l.name)}">Delete</button></div></article>`;
 }).join("");
 show(`<div class="recipe-box"><p class="eyebrow">JUST FOR YOU</p><h2 id="dialog-title">My Recipe Box</h2><p class="muted">Your private collections, saved across devices. Family collections are separate.</p><form id="new-list" class="form recipe-box-create"><label>New recipe box name<input name="name" maxlength="60" required placeholder="Weeknight dinners"></label><button class="primary" type="submit">Create recipe box</button><p class="error" id="list-create-error" role="alert"></p></form><div class="recipe-box-list">${rows||'<p class="notice">No collections yet. Create your first recipe box to get started.</p>'}</div></div>`,{replace});
 $("#new-list").onsubmit=async e=>{
  e.preventDefault();const b=e.target.querySelector('[type="submit"]');if(b.disabled)return;b.disabled=true;b.textContent="Creating…";
  try{
   const name=validBoxName(e.target.elements.name.value);
   const {error}=await db.from("fk_lists").insert({name});if(error)throw error;
   await loadUser();render();manageLists({replace:true});toast("Recipe box created.");
  }catch(error){$("#list-create-error").textContent=error.message;b.disabled=false;b.textContent="Create recipe box";}
 };
 $$("[data-view-list]").forEach(b=>b.onclick=()=>manageListDetail(b.dataset.viewList));
 $$("[data-rename-list]").forEach(b=>b.onclick=()=>renameList(b.dataset.renameList));
 $$("[data-delete-list]").forEach(b=>b.onclick=async()=>{
  const name=b.dataset.deleteList,count=saved.filter(x=>x.list_name===name).length;
  if(!confirm(`Delete "${name}" and remove ${count} saved ${count===1?"recipe":"recipes"} from this box? The original recipes stay in the cookbook.`))return;
  b.disabled=true;
  const {error}=await db.rpc("fk_delete_list",{p_name:name});
  if(error){toast(error.message);b.disabled=false;return;}
  if(collection==="list:"+name)collection="all";
  await loadUser();render();manageLists({replace:true});toast("Recipe box deleted; the original recipes remain.");
 });
}
function renameList(oldName) {
 show(`<div class="recipe-box"><h2 id="dialog-title">Rename recipe box</h2><p class="muted">All saved recipes will stay in this box.</p><form id="rename-list-form" class="form"><label>Recipe box name<input name="name" maxlength="60" required value="${esc(oldName)}"></label><div class="actions"><button class="primary" type="submit">Save name</button><button class="secondary" type="button" id="rename-cancel">Cancel</button></div><p class="error" role="alert" id="rename-list-error"></p></form></div>`);
 $("#rename-cancel").onclick=close;
 $("#rename-list-form").onsubmit=async e=>{
  e.preventDefault();const b=e.target.querySelector('[type="submit"]');if(b.disabled)return;b.disabled=true;b.textContent="Saving…";
  try{
   const name=validBoxName(e.target.elements.name.value,oldName);
   if(name!==oldName){
    const {error}=await db.rpc("fk_rename_list",{p_old_name:oldName,p_new_name:name});if(error)throw error;
    if(collection==="list:"+oldName)collection="list:"+name;
   }
   await loadUser();render();close();manageLists({replace:true});toast("Recipe box renamed.");
  }catch(error){$("#rename-list-error").textContent=error.message;b.disabled=false;b.textContent="Save name";}
 };
}
function manageListDetail(name,{replace=false}={}) {
 const chosen=saved.filter(x=>x.list_name===name).map(x=>recipes.find(r=>r.id===x.recipe_id)).filter(Boolean);
 show(`<div class="recipe-box"><button id="box-back" class="text-btn" type="button">← My Recipe Box</button><h2 id="dialog-title">${esc(name)}</h2><p class="muted">${chosen.length} ${chosen.length===1?"recipe":"recipes"} in this collection.</p>${chosen.length?'<div class="recipe-grid recipe-box-grid">'+chosen.map(card).join("")+'</div>':'<p class="notice">Nothing saved here yet. Open a recipe and choose Save to My Recipe Box.</p>'}${chosen.map(r=>`<div class="recipe-box-removal"><span>${esc(r.title)}</span><button class="text-btn" type="button" data-unbox-recipe="${esc(r.id)}">Remove from box</button></div>`).join("")}</div>`,{replace});
 $("#box-back").onclick=close;
 bindCards($("#dialog-body"));
 $$("[data-unbox-recipe]").forEach(b=>b.onclick=async()=>{
  const r=recipes.find(r=>r.id===b.dataset.unboxRecipe);
  if(!r||!confirm(`Remove "${r.title}" from "${name}"? It will stay in the shared cookbook.`))return;
  b.disabled=true;
  const {error}=await db.from("fk_saved").delete().eq("recipe_id",r.id).eq("list_name",name);
  if(error){toast(error.message);b.disabled=false;return;}
  await loadUser();render();manageListDetail(name,{replace:true});toast("Removed from My Recipe Box.");
 });
}
$("#lists").onclick=()=>manageLists();
function saveToList(r,{replace=false}={}) {
 if(!needMember())return;
 show(`<h2 id="dialog-title">Save ${esc(r.title)}</h2><p>Choose a collection in My Recipe Box.</p>${lists.length?lists.map(l=>`<div class="list-row"><span>${esc(l.name)}</span><button class="secondary" type="button" data-list="${esc(l.name)}">${saved.some(x=>x.recipe_id===r.id&&x.list_name===l.name)?"Remove":"Save"}</button></div>`).join(""):'<p>No collections yet. Create one to organize your favourites.</p>'}<p><button id="create-list" class="secondary" type="button">Manage My Recipe Box</button></p>`,{replace});
 $("#create-list").onclick=()=>manageLists();
 $$("[data-list]").forEach(b=>b.onclick=async()=>{
  if(b.disabled)return;const name=b.dataset.list,has=saved.some(x=>x.recipe_id===r.id&&x.list_name===name);b.disabled=true;
  const {error}=has?await db.from("fk_saved").delete().eq("recipe_id",r.id).eq("list_name",name):await db.from("fk_saved").insert({recipe_id:r.id,list_name:name});
  if(error){toast(error.message);b.disabled=false;return;}
  await loadUser();render();saveToList(r,{replace:true});toast(has?"Removed from My Recipe Box.":"Saved to My Recipe Box.");
 });
}
async function manageMembers() {
 if(!family.isManager())return toast("Family editor access required.");
 const {data,error}=await db.from("fk_members").select("*").order("created_at");
 if(error)return toast(error.message);
 const validName=m=>{
   const profile=family.profileForMember(m);
   const name=String(m.display_name||profile?.display_name||"").trim();
   return /^[A-ZÀ-ÖØ-Þ][a-zà-öø-ÿ'-]*(?:\s|$)/u.test(name)&&name.toLowerCase()!==m.email.split("@")[0].toLowerCase();
 };
 const named=(data||[]).filter(validName).sort((a,b)=>(a.display_name||family.profileForMember(a)?.display_name||"").localeCompare(b.display_name||family.profileForMember(b)?.display_name||""));
 const pending=(data||[]).filter(m=>!validName(m)).sort((a,b)=>a.email.localeCompare(b.email));
 const memberRow=m=>{
   const profile=family.profileForMember(m);
   const name=validName(m)?m.display_name||profile?.display_name:m.email.split("@")[0];
   const role=m.role==="admin"?"Owner":m.can_edit_recipes?"Editor":"Member";
   return '<article class="member-row"><div class="membership-identity">'+(profile?family.avatar(profile,"tiny"):'<span class="family-avatar placeholder tiny">?</span>')+'<div class="member-name"><div class="member-name-line"><strong>'+esc(name)+'</strong>'+(m.role==="admin"?'':'<button type="button" class="text-btn member-magic-link" data-invite-member="'+esc(m.email)+'" aria-label="Generate one-use magic link for '+esc(name)+'">Magic link</button>')+'</div><small>'+esc(m.email)+'</small><small>'+esc(family.foodieLabel(profile?.id))+'</small></div></div><div class="member-controls">'+(m.role==="admin"?'<span class="member-owner">Owner · protected</span>':'<label class="role-label">Access<select data-member-role="'+esc(m.email)+'" aria-label="Change access for '+esc(name)+'"><option value="member" '+(!m.can_edit_recipes?"selected":"")+'>Member</option><option value="editor" '+(m.can_edit_recipes?"selected":"")+'>Editor</option></select></label><button class="secondary" data-remove-member="'+esc(m.email)+'">Remove access</button>')+(profile?'<button class="secondary" data-member-profile="'+esc(profile.id)+'">View profile</button>':"")+'</div></article>';
 };
 show('<h2 id="dialog-title">Manage family</h2><p class="muted">Editors can invite members, change access and manage family profiles. Owner access is protected.</p><form id="member-form" class="form member-invite"><label>Member email<input name="email" type="email" required autocomplete="off"></label><label>Name (optional)<input name="display_name" maxlength="120" placeholder="They can fill this out later"></label><button type="submit" class="primary">Add member & generate link</button></form><div id="invite-result" role="status" aria-live="polite"></div><div class="member-list">'+named.map(memberRow).join("")+'</div><details class="pending-members"><summary>Profiles awaiting setup ('+pending.length+')</summary><p class="muted">These members will appear in the family directory after adding their first name.</p><div class="member-list">'+pending.map(memberRow).join("")+'</div></details>');
 const result=$("#invite-result");
 function displayLink(link,message,email=""){
  const scope=result.querySelector(".invite-result-card");
  if(scope)scope.remove();
  if(!link){result.textContent=message||"Member updated.";return;}
  const emailLabel=email?'<p class="muted">For: '+esc(email)+'</p>':"";
  result.innerHTML='<div class="invite-result-card"><p class="notice">'+esc(message||"Share this private, one-use link promptly. Never post it publicly.")+'</p>'+emailLabel+'<label>Private sign-in link<input id="invite-link" type="text" readonly autocomplete="off" value="'+esc(link)+'"></label><div class="actions"><button type="button" id="copy-invite" class="secondary">Copy link</button><button type="button" id="send-invite" class="secondary">Send by email</button></div><p id="invite-copy-status" role="status" aria-live="polite"></p></div>';
  const copy=$("#copy-invite"),status=$("#invite-copy-status");
  copy.onclick=async()=>{
   try{await navigator.clipboard.writeText(link);status.textContent="Link copied to clipboard.";copy.textContent="Copied!";}
   catch{const input=$("#invite-link");input.focus();input.select();status.textContent="Copy the selected link using your device's Copy command.";}
  };
  $("#send-invite").onclick=()=>{location.href="mailto:"+encodeURIComponent(email)+"?subject="+encodeURIComponent("Your Family Kitchen sign-in link")+"&body="+encodeURIComponent("Here is your private Family Kitchen sign-in link:\\n"+link+"\\n\\nPlease keep this link private.");};
 }
 async function invite(email,name=""){
  const {data,error}=await db.functions.invoke("fk-invite",{body:{email,display_name:name}});
  if(error||data?.error)throw Error(data?.error||error.message);
  displayLink(data?.link,data?.message,email);
  return data;
 }
 $("#member-form").onsubmit=async e=>{
  e.preventDefault();const b=e.target.querySelector('button[type="submit"]');if(b.disabled)return;b.disabled=true;b.textContent="Generating…";
  try{
   const email=e.target.elements.namedItem("email").value.trim().toLowerCase();
   const name=e.target.elements.namedItem("display_name").value.trim();
   await invite(email,name);toast("Invitation generated");await family.load();
  }catch(error){toast(error.message);}finally{b.disabled=false;b.textContent="Add member & generate link";}
 };
 document.querySelectorAll("[data-member-role]").forEach(el=>el.onchange=async()=>{
  const email=el.dataset.memberRole,previous=el.value==="editor"?"member":"editor";
  el.disabled=true;
  const {error}=await db.from("fk_members").update({can_edit_recipes:el.value==="editor"}).eq("email",email);
  if(error){el.value=previous;toast(error.message);el.disabled=false;return;}
  toast("Access level updated");await loadUser();await family.load();close();manageMembers();
 });
 document.querySelectorAll("[data-invite-member]").forEach(el=>el.onclick=async()=>{
  el.disabled=true;
  try{await invite(el.dataset.inviteMember);toast("Magic link ready to share");}catch(error){toast(error.message);}finally{el.disabled=false;}
 });
 document.querySelectorAll("[data-member-profile]").forEach(el=>el.onclick=()=>family.openProfile(el.dataset.memberProfile));
 document.querySelectorAll("[data-remove-member]").forEach(el=>el.onclick=async()=>{
  if(!confirm("Remove this family member's access? Their shared recipes will stay in the cookbook."))return;
  const {error}=await db.from("fk_members").delete().eq("email",el.dataset.removeMember);
  if(error)return toast(error.message);
  await family.load();close();manageMembers();
 });
}
let submission = {};
$("#add").onclick = () => {
  if (!needMember()) return;
  submission = {};
  submissionForm("manual");
};
function contributorName(){return family.displayName(family.myId(),member?.display_name||session?.user?.email?.split("@")[0]||"");}
function submissionForm(mode,{replace=false}={}) {
  current = null;
  show(
    `<h2 id="dialog-title">Add to the recipe box</h2><p>A new favourite, an old family classic—there's room for both.</p><div class="tabs" role="group" aria-label="Submission type">${[
      ["manual", "Write a recipe"],
      ["url", "Import a URL"],
      ["file", "Upload a file"],
    ]
      .map(
        ([m, l]) =>
          `<button data-mode="${m}" aria-pressed="${m === mode}">${l}</button>`,
      )
      .join(
        "",
      )}</div>${mode === "url" ? '<form id="import-form" class="form"><label>Recipe URL<input name="url" type="url" required placeholder="https://…"></label><button class="secondary">Pull recipe details</button><p class="muted">We look for recipe data provided by the website. Some sites block imports; you can always fill in the details below.</p></form>' : ""}${mode === "file" ? '<div class="form"><label>Screenshot, image or PDF (up to 10 MB)<input id="upload" type="file" accept="image/jpeg,image/png,image/webp,application/pdf"></label><p class="notice">Extract the text, then check the quantities and steps before sharing. Original uploads are kept with the recipe.</p><button id="extract" class="secondary">Read recipe text</button><label>Extracted text<textarea id="raw-text" rows="6" placeholder="Recognized text appears here for you to review"></textarea></label><button id="use-text" class="secondary">Use reviewed text in recipe</button><p id="file-status" role="status"></p></div>' : ""}<hr><form id="submission" class="form"><label>Title *<input name="title" maxlength="200" required value="${esc(submission.title || "")}"></label><label>Description *<textarea name="description" maxlength="10000" required>${esc(submission.description || "")}</textarea></label><div class="row"><label>Category<select name="category"><option value="Other">Other</option>${categories
      .filter((c) => c !== "Other")
      .map(
        (c) =>
          `<option ${submission.category === c ? "selected" : ""}>${esc(c)}</option>`,
      )
      .join(
        "",
      )}</select></label><label>Recipe contributor<input readonly value="${esc(contributorName())}"></label></div><label>Ingredients<small>One ingredient per line, including its quantity and unit.</small><textarea name="ingredients" maxlength="40000">${esc(submission.ingredients || "")}</textarea></label><label>Instructions<small>One step per line.</small><textarea name="steps" maxlength="60000">${esc(submission.steps || "")}</textarea></label><div class="row"><label>Servings<input name="servings" value="${esc(submission.servings || "")}" maxlength="100"></label><label>Prep time<input name="prep_time" value="${esc(submission.prep_time || "")}" maxlength="100"></label></div><label>Cook time<input name="cook_time" value="${esc(submission.cook_time || "")}" maxlength="100"></label><label>Family notes<textarea name="notes" maxlength="10000">${esc(submission.notes || "")}</textarea></label><label>Original recipe URL<input name="link" type="url" value="${esc(submission.link || "")}"></label><input type="hidden" name="image" value="${esc(submission.image || "")}">${submission.image?`<div class="imported-photo-preview"><img src="${esc(submission.image)}" alt="Photo provided by the original recipe website" referrerpolicy="no-referrer" loading="lazy"><div><strong>Recipe image found</strong><small>From the original website. Your family photos remain separate.</small><button id="remove-import-photo" type="button" class="secondary">Remove imported image</button></div></div>`:""}<p id="submit-message" role="alert" class="error"></p><button id="publish" class="primary">Share recipe</button><p class="muted">Your recipe will appear immediately. Please check the details before sharing.</p></form>`,
  {replace});
  $$("[data-mode]").forEach(
    (b) =>
      (b.onclick = () => {
        submission = {
          ...submission,
          ...Object.fromEntries(new FormData($("#submission"))),
        };
        submissionForm(b.dataset.mode,{replace:true});
      }),
  );
  $("#import-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const b = e.target.querySelector("button");
    b.disabled = true;
    b.textContent = "Reading recipe…";
    try {
      const {
        data: { session: s },
      } = await db.auth.getSession();
      const resp = await fetch(config.apiBase + "/api/import", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + s.access_token,
        },
        body: JSON.stringify({ url: e.target.url.value }),
      });
      const data = await resp.json();
      if (!resp.ok) throw Error(data.error || "Import unavailable");
      submission = {
        ...Object.fromEntries(new FormData($("#submission"))),
        ...data,
      };
      submissionForm("url",{replace:true});
      toast("Details imported. Review them before sharing.");
    } catch (err) {
      toast(err.message);
      b.disabled = false;
      b.textContent = "Pull recipe details";
    }
  });
  $("#remove-import-photo")?.addEventListener("click",()=>{submission.image="";$("#submission").elements.namedItem("image").value="";$("#remove-import-photo").closest(".imported-photo-preview").remove();toast("Imported photo removed.");});
   $("#upload")?.addEventListener("change", (e) => {
    submission.file = e.target.files[0];
    $("#file-status").textContent = submission.file
      ? "Selected: " + submission.file.name
      : "";
  });
  $("#extract")?.addEventListener("click", async () => {
    const file = submission.file;
    if (!file) return toast("Choose a screenshot or PDF first");
    if (file.size > 10485760) return toast("Please choose a file under 10 MB");
    const b = $("#extract");
    b.disabled = true;
    $("#file-status").textContent =
      "Reading text… this may take a minute on your device.";
    try {
      let text = "";
      if (file.type === "application/pdf") {
        const pdfjs = await import(
          "https://cdn.jsdelivr.net/npm/pdfjs-dist@5.4.449/build/pdf.min.mjs"
        );
        pdfjs.GlobalWorkerOptions.workerSrc =
          "https://cdn.jsdelivr.net/npm/pdfjs-dist@5.4.449/build/pdf.worker.min.mjs";
        const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() })
          .promise;
        if (pdf.numPages > 15)
          throw Error("Please split PDFs longer than 15 pages.");
        for (let n = 1; n <= pdf.numPages; n++) {
          const page = await pdf.getPage(n);
          const content = await page.getTextContent();
          const typed = content.items
            .map((x) => x.str + (x.hasEOL ? "\n" : " "))
            .join("");
          if (typed.trim().length > 30) text += typed + "\n";
          else {
            const canvas = document.createElement("canvas"),
              vp = page.getViewport({ scale: 1.5 });
            canvas.width = vp.width;
            canvas.height = vp.height;
            await page.render({
              canvasContext: canvas.getContext("2d"),
              viewport: vp,
            }).promise;
            text += await ocr(canvas);
          }
        }
      } else text = await ocr(file);
      $("#raw-text").value = text;
      $("#file-status").textContent =
        "Text extracted. Review it, then copy the ingredients and instructions into the fields below.";
      if (!$("#submission").elements.title.value)
        $("#submission").elements.title.value = file.name.replace(
          /\.[^.]+$/,
          "",
        );
    } catch (err) {
      $("#file-status").textContent =
        "Text recognition failed: " +
        err.message +
        ". You can still enter the recipe manually.";
    } finally {
      b.disabled = false;
    }
  });
  $("#use-text")?.addEventListener("click", () => {
    const raw = $("#raw-text").value.trim();
    if (!raw) return toast("Extract or paste some recipe text first.");
    const parts = parseRecognizedText(raw),
      form = $("#submission");
    for (const field of ["ingredients", "steps", "notes"])
      if (parts[field]) form.elements[field].value = parts[field];
    if (!form.elements.description.value)
      form.elements.description.value =
        "A family recipe shared from " +
        (submission.file?.name || "an uploaded file") +
        ".";
    toast(
      parts.ingredients || parts.steps
        ? "Text placed in the recipe fields. Please check every quantity and step."
        : "No section headings found. The text is preserved in Family notes for you to organize.",
    );
  });
  $("#submission").onsubmit = async (e) => {
    e.preventDefault();
    const b = $("#publish");
    if (b.disabled) return;
    b.disabled = true;
    b.textContent="Sharing…";
    let attachment_path = null, persisted=false;
    try {
      const data = Object.fromEntries(new FormData(e.target));
      data.author = contributorName();
      data.contributor_id=family.myId();
      data.title = data.title.trim();
      data.description = data.description.trim();
      if (!data.title || !data.description)
        throw Error("Title and description are required.");
      if (submission.file) {
        if (submission.file.size > 10485760)
          throw Error("The file must be under 10 MB.");
        const ext = {
          "image/jpeg": "jpg",
          "image/png": "png",
          "image/webp": "webp",
          "application/pdf": "pdf",
        }[submission.file.type];
        if (!ext) throw Error("Choose a JPEG, PNG, WebP or PDF.");
        attachment_path =
          session.user.id + "/" + crypto.randomUUID() + "." + ext;
        const { error } = await db.storage
          .from("family-kitchen-uploads")
          .upload(attachment_path, submission.file);
        if (error) throw error;
      }
      const { data: result, error } = await db
        .from("fk_recipes")
        .insert({
          ...data,
          attachment_path,
          created_by: session.user.id,
          created_at: new Date().toISOString(),
        })
        .select()
        .single();
      if (error) throw error;
      persisted=true;
      recipes.unshift(result);
      nutrition.calculate(result).catch(error=>console.warn("Nutrition calculation unavailable:",error.message));
      await Promise.allSettled([family.load()]);
      render();
      closeAll();
      toast("Your recipe has been added!");

    } catch (err) {
      if (attachment_path && !persisted)
        await db.storage
          .from("family-kitchen-uploads")
          .remove([attachment_path]);
      $("#submit-message").textContent = err.message;
      b.disabled = false;
      b.textContent="Share recipe";
    }
  };
}
let ocrWorker;
async function ocr(input) {
  if (!window.Tesseract) {
    await new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src =
        "https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/tesseract.min.js";
      s.onload = resolve;
      s.onerror = reject;
      document.head.append(s);
    });
  }
  if (!ocrWorker) ocrWorker = await window.Tesseract.createWorker("eng");
  return (await ocrWorker.recognize(input)).data.text;
}
db.auth.onAuthStateChange((event) => {
  if (event === "PASSWORD_RECOVERY")
    setTimeout(() => {
      show(
        '<h2 id="dialog-title">Choose a new password</h2><form id="password-form" class="form"><label>New password<input name="password" type="password" minlength="8" required autocomplete="new-password"></label><button class="primary">Save password</button></form>',
      );
      $("#password-form").onsubmit = async (e) => {
        e.preventDefault();const form=e.target,button=form.querySelector('[type="submit"]');if(button.disabled)return;
        button.disabled=true;button.textContent="Saving…";
        try{const {error}=await db.auth.updateUser({password:form.elements.namedItem("password").value});
          if(error)throw error;closeAll();toast("Password updated");
        }catch(error){toast(error.message||"Could not update password");button.disabled=false;button.textContent="Save password";}
      };
    }, 0);
});
load()
  .then(acceptInvite)
  .catch((e) => {
    $("#grid").setAttribute("aria-busy","false");
    $("#featured").setAttribute("aria-busy","false");
    $("#grid").innerHTML='<p class="notice" role="alert">Could not load recipes. Please refresh to try again.</p>';
    $("#featured").replaceChildren();
    $("#count").textContent =
      "The recipe box could not load. Please refresh to try again.";
    toast(e.message);
  });

async function acceptInvite() {
  const {token,type:inviteType}=incomingInvite;
  if(!token)return;
  const { error } = await db.auth.verifyOtp({
    token_hash: token,
    type: inviteType,
  });
  if (error) {
    toast("Invitation unavailable or expired. Ask Crystal for a new link.");
    return;
  }
  await loadUser();
  render();
  if(inviteType==="magiclink"){toast("Signed in to Family Kitchen");return;}
  show(
    '<h2 id="dialog-title">Welcome to Family Kitchen</h2><p>Choose your password to finish setting up your account.</p><form id="set-password" class="form"><label>Password<input type="password" name="password" required minlength="8" autocomplete="new-password"></label><button class="primary">Save password</button></form>',
  );
  $("#set-password").onsubmit = async (e) => {
    e.preventDefault();const form=e.target,button=form.querySelector('[type="submit"]');if(button.disabled)return;
    button.disabled=true;button.textContent="Saving…";
    try{const {error}=await db.auth.updateUser({password:form.elements.namedItem("password").value});
      if(error)throw error;closeAll();toast("Your kitchen is ready!");
    }catch(error){toast(error.message||"Could not set password");button.disabled=false;button.textContent="Save password";}
  };
}
