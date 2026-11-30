/*
 * Canadian nutrition estimates for The Family Kitchen.
 * Live API: Health Canada's Canadian Nutrient File (2015 API, official);
 * 2026 CNF downloadable data can replace the source adapter later.
 * Never manufacture nutrient values for missing/uncertain quantities.
 */
const numberPattern=/^(\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?)\s*/;
const unitPattern=/^(kilograms?|kg|grams?|g|ounces?|oz|pounds?|lbs?|lb|millilit(?:re|er)s?|ml|lit(?:re|er)s?|l|cups?|tablespoons?|tbsp|tbsps|teaspoons?|tsp|tsps|cloves?|whole|each|large|medium|small|cans?|packages?)\b/i;
const scale={kg:1000,kilogram:1000,kilograms:1000,g:1,gram:1,grams:1,lb:453.592,lbs:453.592,pound:453.592,pounds:453.592,oz:28.3495,ounce:28.3495,ounces:28.3495};
const measureTokens={cup:["250ml","250 ml","1 cup","1cup"],tbsp:["15ml","15 ml","1 tbsp","1tbsp"],tsp:["5ml","5 ml","1 tsp","1tsp"],ml:["1ml","1 ml"],l:["1000ml","1000 ml","1 litre","1 liter"],each:["1 medium","1 large","1 each","1 small","1 unit","1 piece"],clove:["1 clove"]};
const stop=new Set(["and","or","of","the","a","an","fresh","chopped","diced","minced","sliced","crushed","peeled","finely","roughly","optional","raw","for","to","taste","with","pieces","piece","large","medium","small","ground","cooked","uncooked","dry","dried","white","whole"]);
const nutrientMap={208:"calories",203:"protein",204:"fat",205:"carbs",291:"fibre",269:"sugar",606:"saturatedFat",307:"sodium",601:"cholesterol"};
const fixUnit=u=>({cups:"cup",tablespoon:"tbsp",tablespoons:"tbsp",tbsps:"tbsp",teaspoon:"tsp",teaspoons:"tsp",tsps:"tsp",cloves:"clove",whole:"each",large:"each",medium:"each",small:"each"}[u]||u);
const normalize=text=>String(text||"").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/\([^)]*\)/g," ").replace(/[^a-z0-9\s]/g," ").replace(/\s+/g," ").trim();
const terms=text=>normalize(text).split(" ").filter(t=>t.length>1&&!stop.has(t)).map(t=>t.replace(/ies$/,"y").replace(/s$/,""));
function quantity(text){
 const raw=String(text||"").replace(/\s*\|\s*/g," ").trim().replace(/½/g," 1/2").replace(/¼/g," 1/4").replace(/¾/g," 3/4");
 const match=raw.match(numberPattern);if(!match)return null;
 const nums=match[1].split(/\s+/).map(part=>part.includes("/")?part.split("/").reduce((a,b)=>Number(a)/Number(b)):Number(part));
 const qty=nums.reduce((a,b)=>a+b,0);
 if(!Number.isFinite(qty)||qty<=0||qty>10000)return null;
 let tail=raw.slice(match[0].length).replace(/^[-–]\s*\d+(?:\.\d+)?\s*/,"").trim();
 const unitMatch=tail.match(unitPattern);
 let unit=unitMatch?fixUnit(unitMatch[1].toLowerCase()):"each";
 if(unitMatch)tail=tail.slice(unitMatch[0].length).trim();
 tail=tail.replace(/^of\s+/i,"").replace(/\([^)]*\)/g,"").trim();
 if(!tail)return null;
 return {qty,unit,food:tail};
}
function foodMatch(name,foods){
 const tokens=terms(name);if(!tokens.length)return null;
 let best=null,bestScore=0,second=0;
 for(const item of foods){
  const desc=String(item.food_description||"");
  const dt=terms(desc);if(!dt.length)continue;
  const hits=tokens.filter(t=>dt.includes(t)).length;
  if(!hits)continue;
  let score=hits/tokens.length;
  const lead=normalize(desc.split(",")[0]);
  if(tokens.some(t=>lead.includes(t)))score+=.15;
  if(/raw|uncooked/i.test(name) && /cooked|boiled|roasted|fried/i.test(desc))score-=.3;
  if(/cooked|boiled|roasted|fried/i.test(name)&&/raw/i.test(desc))score-=.3;
  if(/sweetened/i.test(desc)&&!/sweetened/i.test(name))score-=.1;
  score-=Math.min(0.14,Math.max(0,dt.length-tokens.length)*.012);
  if(score>bestScore){second=bestScore;bestScore=score;best=item;}
  else second=Math.max(second,score);
 }
 if(bestScore<.78)return null;
 // Low-confidence ties are flagged instead of selecting an arbitrary food.
 if(bestScore-second<.035 && bestScore<1.05)return null;
 return best;
}
async function getJson(url){
 const response=await fetch(url,{headers:{Accept:"application/json"}});
 if(!response.ok)throw Error("Canadian nutrition lookup is unavailable ("+response.status+").");
 const data=await response.json();const rows=Array.isArray(data)?data:(data&&typeof data==="object"?[data]:null);if(!rows)throw Error("Invalid Canadian nutrition response");
 return rows;
}
export function createNutrition({db,getUserId,onSaved}){
 const records=new Map(), nutrientCache=new Map(),measureCache=new Map();
 let foodsPromise;
 const foodList=()=>foodsPromise??=getJson("/api/cnf/food").catch(error=>{foodsPromise=undefined;throw error;});
 async function nutrients(code){
  if(!nutrientCache.has(code))nutrientCache.set(code,getJson("/api/cnf/nutrientamount?id="+encodeURIComponent(code)).catch(error=>{nutrientCache.delete(code);throw error;}));
  return nutrientCache.get(code);
 }
 async function measures(code){
  if(!measureCache.has(code))measureCache.set(code,getJson("/api/cnf/servingsize?id="+encodeURIComponent(code)).catch(error=>{measureCache.delete(code);throw error;}));
  return measureCache.get(code);
 }
 async function gramsFor(part,code){
  if(scale[part.unit])return part.qty*scale[part.unit];
  const rows=await measures(code),unit=part.unit;
  const aliases=measureTokens[unit]|| (unit==="cups"?measureTokens.cup:[]);
  if(!aliases.length)return null;
  const selected=rows.find(m=>aliases.some(x=>normalize(m.measure_name).startsWith(normalize(x))));
  const factor=Number(selected?.conversion_factor_value);
  if(!Number.isFinite(factor)||factor<=0)return null;
  if(unit==="ml")return part.qty*factor*100;
  if(unit==="l")return part.qty*factor*100;
  return part.qty*factor*100;
 }
 async function load(){
  const {data,error}=await db.from("fk_recipe_nutrition").select("*").range(0,999);
  if(error){console.warn("Nutrition cache unavailable:",error.message);return;}
  records.clear();for(const row of data||[])records.set(row.recipe_id,row);
 }
 function get(recipe){return records.get(recipe.id)||null;}
 function display(recipe,esc){
  const item=get(recipe);
  if(!item)return '<section class="recipe-nutrition"><h3>Estimated nutrition</h3><p class="muted">Nutrition has not been calculated for this recipe yet.</p></section>';
  if(item.status!=="estimated"){
   const message=item.status==="stale"?"Ingredients changed — nutrition needs recalculating.":item.status==="pending"?"Nutrition calculation is pending.":item.status==="error"?"Calculation unavailable at the moment.":item.missing_ingredients?.[0]||"Some ingredients or serving sizes could not be reliably measured.";
   return '<section class="recipe-nutrition"><h3>Estimated nutrition</h3><p class="muted">'+esc(message)+'</p><small>Source: Health Canada CNF (2015 API). We never guess missing ingredient amounts.</small></section>';
  }
  const v=item.values_per_serving||{};
  const line=(label,key,unit)=>v[key]==null?'':'<div class="nutrition-line"><span>'+label+'</span><strong>'+esc(v[key])+unit+'</strong></div>';
  return '<section class="recipe-nutrition"><h3>Estimated nutrition per serving</h3><div class="nutrition-calories">'+esc(v.calories)+' kcal</div><div class="nutrition-lines">'+line("Protein","protein"," g")+line("Carbohydrates","carbs"," g")+line("Fat","fat"," g")+line("Fibre","fibre"," g")+line("Sugar","sugar"," g")+line("Saturated fat","saturatedFat"," g")+line("Sodium","sodium"," mg")+line("Cholesterol","cholesterol"," mg")+'</div><p class="muted nutrition-note">Calculated from Health Canada CNF (2015 reference data). Estimates only; preparation and portions vary.</p></section>';
 }
 const signature=r=>r.ingredients+"|"+r.servings;
 async function estimate(recipe){
  const lines=String(recipe.ingredients||"").split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
  const servingsText=String(recipe.servings||"").trim();
  const servingsMatch=servingsText.match(/^([1-9]\d{0,2})(?:\s+(?:servings?|people|portions?|pieces?|squares?))?$/i);
  const servings=servingsMatch?Number(servingsMatch[1]):NaN;
  if(!lines.length||!Number.isInteger(servings)||servings<1||servings>100)
   return {status:"incomplete",values_per_serving:{},coverage:0,missing_ingredients:lines.length?["Servings must be a single number, such as 4."]:["Ingredients are missing."]};
  const foods=await foodList();
  const total={};const missing=[];let matched=0;
  for(const line of lines){
   const part=quantity(line);
   if(!part){missing.push(line);continue;}
   const found=foodMatch(part.food,foods);
   if(!found){missing.push(line);continue;}
   try{
    const grams=await gramsFor(part,found.food_code);
    if(!grams||grams>100000){missing.push(line);continue;}
    const rows=await nutrients(found.food_code);
    const byCode=new Map(rows.map(n=>[Number(n.nutrient_name_id),Number(n.nutrient_value)]));
    if(!byCode.has(208)||!byCode.has(203)||!byCode.has(204)||!byCode.has(205)){missing.push(line);continue;}
    for(const [code,key] of Object.entries(nutrientMap)){
      if(!byCode.has(Number(code)))continue;
      total[key]=(total[key]||0)+byCode.get(Number(code))*grams/100;
    }
    matched++;
   }catch(error){throw error;}
  }
  const coverage=matched/lines.length;
  const values={};
  if(matched){
   for(const [key,value] of Object.entries(total))
    values[key]=Math.round(value/servings*(["calories","sodium","cholesterol"].includes(key)?1:10))/(["calories","sodium","cholesterol"].includes(key)?1:10);
  }
  return {status:coverage===1?"estimated":"incomplete",values_per_serving:values,coverage,missing_ingredients:missing.slice(0,80)};
 }
 async function calculate(recipe){
  if(!getUserId())return null;
  let result;
  try{result=await estimate(recipe);}
  catch(error){result={status:"error",values_per_serving:{},coverage:0,missing_ingredients:[String(error.message||error).slice(0,200)]};}
  const value={recipe_id:recipe.id,source:"Health Canada Canadian Nutrient File 2015",ingredient_signature:signature(recipe),calculated_by:getUserId(),...result};
  const {error}=await db.from("fk_recipe_nutrition").upsert(value,{onConflict:"recipe_id"});
  if(error)throw error;
  records.set(recipe.id,value);onSaved?.(recipe);
  return value;
 }
 async function backfill(recipes,progress){
  let done=0,failed=0,skipped=0;
  for(const recipe of recipes){
   if(!getUserId())break;
   const existing=get(recipe);
   if(existing&&existing.ingredient_signature===signature(recipe)&&existing.status==="estimated"){skipped++;continue;}
   try{const result=await calculate(recipe);if(result?.status==="error")failed++;}catch(error){failed++;console.warn("Nutrition calculation failed",error.message);}
   done++;progress?.({done,failed,skipped,total:recipes.length});
  }
  return {done,failed,skipped};
 }
 return {load,get,display,calculate,backfill};
}
