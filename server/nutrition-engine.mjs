/* Health Canada Canadian Nutrient File 2026. Missing values are not zero. */
export function createEngine(foods){
 const normalize=s=>String(s||"").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9%]+/g," ").trim();
 const clean=s=>normalize(s).replace(/\b(chopped|diced|minced|sliced|peeled|finely|roughly|softened|melted|divided|packed|sifted)\b/g," ").replace(/\s+/g," ").trim();
 const aliases={"butter":118,"salted butter":118,"unsalted butter":92,"sugar":4318,"white sugar":4318,"granulated sugar":4318,"egg":125,"eggs":125,"large egg":125,"large eggs":125,"egg white":126,"egg whites":126,"egg yolk":127,"egg yolks":127,"salt":214,"table salt":214,"water":2933,"vanilla":216,"vanilla extract":216,"baking soda":4005,"baking powder":4002,"cream of tartar":4006,"canola oil":451,"olive oil":422,"cornstarch":4419,"corn starch":4419,"onion":2401,"onions":2401,"garlic":2394,"whole milk":113,"2% milk":61,"1% milk":63,"skim milk":114};
 const byCode=new Map(foods.map(x=>[x.food_code,x]));
 const index=new Map();
 const add=(s,f)=>{const k=clean(s);if(!k)return;const a=index.get(k)||new Set();a.add(f);index.set(k,a);};
 for(const f of foods){add(f.food_description,f);for(const s of String(f.alternate_description||"").split(/[;,]/))add(s,f);const parts=f.food_description.split(",").map(x=>x.trim());if(parts.length===2)add(parts.reverse().join(" "),f);}
 const mapping={208:"calories",203:"protein",204:"fat",205:"carbs",291:"fibre",269:"sugar",606:"saturatedFat",307:"sodium",601:"cholesterol"};
 const volume={cup:250,tbsp:15,tsp:5,ml:1,l:1000};
 const weights={g:1,kg:1000,oz:28.349523125,lb:453.59237};
 const units={cups:"cup",c:"cup",tablespoon:"tbsp",tablespoons:"tbsp",tbsps:"tbsp",tb:"tbsp",teaspoon:"tsp",teaspoons:"tsp",tsps:"tsp",grams:"g",gram:"g",kilogram:"kg",kilograms:"kg",ounces:"oz",ounce:"oz",pound:"lb",pounds:"lb",lbs:"lb",litre:"l",liter:"l",litres:"l",liters:"l",cloves:"clove",slices:"slice",large:"large",medium:"medium",small:"small"};
 const frac={"½":"1/2","¼":"1/4","¾":"3/4","⅓":"1/3","⅔":"2/3","⅛":"1/8","⅜":"3/8","⅝":"5/8","⅞":"7/8"};
 function parse(s){
  let raw=s.trim().replace(/[½¼¾⅓⅔⅛⅜⅝⅞]/g,x=>" "+frac[x]).replace(/\|/g," ").trim();
  const m=raw.match(/^(\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?|\.\d+)\s*/);if(!m)return null;
  const qty=m[1].split(/\s+/).reduce((v,n)=>v+(n.includes("/")?Number(n.split("/")[0])/Number(n.split("/")[1]):Number(n)),0);
  let tail=raw.slice(m[0].length).trim();if(!Number.isFinite(qty)||qty<=0||qty>10000||/^[-–—]/.test(tail)||/[?]/.test(tail))return null;
  const u=tail.match(/^(kg|grams?|g|kilograms?|ounces?|oz|pounds?|lbs?|millilitres?|ml|litres?|liters?|l|cups?|c|tablespoons?|tbsps?|tb|teaspoons?|tsps?|cloves?|slices?|large|medium|small)\b\.?\s*/i);
  let unit="each";if(u){unit=units[u[1].toLowerCase()]||u[1].toLowerCase();tail=tail.slice(u[0].length);}
  const food=clean(tail.replace(/^of\s+/i,""));if(!food)return null;
  return {qty,unit,food};
 }
 function match(p){
  const direct=byCode.get(aliases[p.food]);if(direct)return direct;
  const exact=index.get(p.food);if(exact?.size===1)return [...exact][0];
  return null;
 }
 function grams(p,f){
  if(weights[p.unit])return p.qty*weights[p.unit];
  const ms=f.measures||[];
  if(volume[p.unit]){
   const wanted=volume[p.unit];const candidates=ms.map(([label,g])=>({label:normalize(label),g})).filter(x=>/^\d+(?:\.\d+)?\s*ml(?: |$)/.test(x.label)&&Number.isFinite(x.g)&&x.g>0).map(x=>({...x,ml:Number(x.label.match(/^\d+(?:\.\d+)?/)[0])}));
   const plain=candidates.filter(x=>/^\d+(?:\.\d+)?\s*ml$/.test(x.label));
   const chosen=(plain.length?plain:candidates.length===1?candidates:[]).sort((a,b)=>Math.abs(a.ml-wanted)-Math.abs(b.ml-wanted))[0];
   return chosen?p.qty*wanted*chosen.g/chosen.ml:null;
  }
  let names=p.unit==="each"?["1 medium","1 large","1 each","1 unit","1 piece"]:["1 "+p.unit];
  for(const n of names){const m=ms.find(([label,g])=>normalize(label)===n&&Number.isFinite(g)&&g>0);if(m)return p.qty*m[1];}
  return null;
 }
 return function estimate(recipe){
  const lines=String(recipe.ingredients||"").replace(/\\n/g,"\n").split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
  const sm=String(recipe.servings||"").trim().match(/^([1-9]\d{0,2})(?:\s+(?:servings?|people|portions?|pieces?|squares?))?$/i);
  const servings=sm&&Number(sm[1])<=100?Number(sm[1]):null;
  const total={},counts={},missing=[];let matched=0;
  for(const line of lines){
   const p=parse(line),f=p&&match(p),g=f&&grams(p,f);
   if(!g||g>100000||![208,203,204,205].every(k=>Number.isFinite(f.nutrients[k]))){missing.push(line);continue;}
   matched++;
   for(const [code,key] of Object.entries(mapping)){const n=f.nutrients[code];if(!Number.isFinite(n))continue;total[key]=(total[key]||0)+n*g/100;counts[key]=(counts[key]||0)+1;}
  }
  const all={},per={};
  const round=(v,k)=>Math.round(v*(["calories","sodium","cholesterol"].includes(k)?1:10))/(["calories","sodium","cholesterol"].includes(k)?1:10);
  for(const [k,v] of Object.entries(total))if(counts[k]===matched){all[k]=round(v,k);if(servings)per[k]=round(v/servings,k);}
  const coverage=lines.length?matched/lines.length:0;
  return {status:coverage===1?"estimated":"incomplete",values_per_recipe:all,values_per_serving:per,coverage,missing_ingredients:lines.length?missing.slice(0,80):["Ingredients are missing."]};
 };
}
