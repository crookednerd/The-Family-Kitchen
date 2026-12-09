// Ingredient text remains the source of truth. Scaling is display-only.
const fractions={'¼':.25,'½':.5,'¾':.75,'⅓':1/3,'⅔':2/3,'⅛':.125,'⅜':.375,'⅝':.625,'⅞':.875};
const marks=Object.keys(fractions).join('');
const number='(?:\\d+(?:\\.\\d+)?(?:\\s+(?:\\d+\\/\\d+|['+marks+']))?|\\d+\\/\\d+|['+marks+'])';
const quantity=new RegExp('^\\s*('+number+')(?:\\s*(?:-|–|to)\\s*('+number+'))?\\s*(.*)$','i');
const unit=/^(fl\.?\s*oz\.?|fluid ounces?|tablespoons?|tbsp\.?|tbsps?|teaspoons?|tsp\.?|cups?|c\.|millilit(?:er|re)s?|ml|lit(?:er|re)s?|kilograms?|kg|grams?|g|ounces?|oz\.?|pounds?|lbs?\.?)(?=\s|$)/i;
const volume={cup:240,tbsp:15,tsp:5,ml:1,l:1000,floz:29.5735};
const densities=[
 [/\bbrown sugar\b/i,220],[/\b(?:powdered|icing|confectioners)\s+sugar\b/i,120],[/\bpeanut butter\b/i,258],
 [/\bsugar\b/i,200],[/\bflour\b/i,120],[/\b(?:butter|margarine)\b/i,227],[/\bcocoa\b/i,85],
 [/\b(?:rolled oats|oatmeal|oats)\b/i,80],[/\b(?:uncooked|dry|white|brown)\s+rice\b/i,185],
 [/\b(?:honey|maple syrup)\b/i,340],[/\b(?:shredded|grated) cheese\b/i,113],[/\bblueberries\b/i,148]
];
const liquids=/\b(water|milk|cream|broth|stock|juice|vinegar|oil|sauce|coffee|tea)\b/i;
function unitName(u){const s=u.toLowerCase().replace(/\./g,'').replace(/\s+/g,'');if(['cup','cups','c'].includes(s))return 'cup';if(['tablespoon','tablespoons','tbsp','tbsps'].includes(s))return 'tbsp';if(['teaspoon','teaspoons','tsp'].includes(s))return 'tsp';if(['milliliter','milliliters','millilitre','millilitres','ml'].includes(s))return 'ml';if(['liter','liters','litre','litres','l'].includes(s))return 'l';if(['fluidounce','fluidounces','floz'].includes(s))return 'floz';if(['gram','grams','g'].includes(s))return 'g';if(['kilogram','kilograms','kg'].includes(s))return 'kg';if(['ounce','ounces','oz'].includes(s))return 'oz';if(['pound','pounds','lb','lbs'].includes(s))return 'lb';return null;}
function parseNumber(s){return s.trim().replace(/(\d)([¼½¾⅓⅔⅛⅜⅝⅞])/g,'$1 $2').split(/\s+/).reduce((sum,p)=>{if(p in fractions)return sum+fractions[p];if(/^\d+\/\d+$/.test(p)){const [n,d]=p.split('/').map(Number);return d?sum+n/d:NaN;}return /^\d+(?:\.\d+)?$/.test(p)?sum+Number(p):NaN;},0);}
export function parseServings(value){const raw=String(value||'').trim();const s=raw.replace(/,\s*(?:(?:about|approximately|roughly)\b.*|\d+(?:\.\d+)?\s*(?:servings?|people|portions?|pieces?|cookies?|muffins?|slices?|squares?|bars?)\b.*)$/i,'').trim();if(!s||/\d\s*[-–]\s*\d/.test(s))return null;const m=s.match(/^(?:(?:serves?|makes?|yield:?|servings?:?)\s*)?(\d+(?:\.\d+)?)(?:\s*(?:servings?|people|portions?|pieces?|cookies?|muffins?|slices?|squares?|bars?))?\s*$/i);if(!m)return null;const v=Number(m[1]);return Number.isFinite(v)&&v>0&&v<=500?v:null;}
export function parseIngredient(line){const raw=String(line??'');const pos=raw.indexOf('|');const head=(pos>=0?raw.slice(0,pos):raw).trim();const tail=pos>=0?raw.slice(pos+1).trim():'';const m=head.replace(/(\d)([¼½¾⅓⅔⅛⅜⅝⅞])/g,'$1 $2').match(quantity);if(!m)return null;const first=parseNumber(m[1]),last=m[2]?parseNumber(m[2]):null;if(!Number.isFinite(first)||(last!==null&&!Number.isFinite(last)))return null;const remainder=m[3].trim();if(/^["'”]/.test(remainder))return null;const found=remainder.match(unit);return {raw,first,last,unit:found?unitName(found[1]):null,rawUnit:found?found[1]:'',name:pos>=0?tail:remainder.slice(found?found[0].length:0).trim()};}
function pretty(n,integer=false){if(!Number.isFinite(n))return '';if(integer||n>=100)return String(Math.round(n));const v=Math.round(n*8)/8;let whole=Math.floor(v),part=Math.round((v-whole)*8);if(part===8){whole++;part=0;}const f={1:'⅛',2:'¼',3:'⅜',4:'½',5:'⅝',6:'¾',7:'⅞'};return String(whole||'')+(part?(whole?' ':'')+f[part]:'')||'0';}
function values(p,formatter){const a=formatter(p.first);return p.last===null?a:a+'–'+formatter(p.last);}
function finish(p,n,u){const chosen=u==='cups'&&n==='1'?'cup':u;return n+(chosen?' '+chosen:'')+(p.name?' '+p.name:'');}
function original(p,m){if(m===1)return p.raw.replace(/\s*\|\s*/,' ');return finish(p,values(p,n=>pretty(n*m)),p.rawUnit);}
export function formatIngredient(line,{servings=null,baseServings=null,unitMode='original'}={}){
 const p=parseIngredient(line);if(!p)return String(line??'').replace(/\s*\|\s*/,' ');
 const factor=baseServings&&servings?servings/baseServings:1;
 if(!Number.isFinite(factor)||factor<=0||unitMode==='original'||!p.unit)return original(p,factor);
 const u=p.unit,density=densities.find(([regex])=>regex.test(p.name))?.[1]||null;
 if(unitMode==='metric'){
  if(u in volume){const ml=volume[u];if(liquids.test(p.name))return finish(p,values(p,n=>pretty(n*factor*ml,true)),'mL');if(density)return finish(p,values(p,n=>pretty(n*factor*ml/240*density,true)),'g');}
  if(['g','kg','oz','lb'].includes(u)){const g={g:1,kg:1000,oz:28.349523125,lb:453.59237}[u];return finish(p,values(p,n=>pretty(n*factor*g,true)),'g');}
  return original(p,factor);
 }
 if(unitMode==='cups'){
  if(['cup','tbsp','tsp'].includes(u))return original(p,factor);
  if(u in volume)return finish(p,values(p,n=>pretty(n*factor*volume[u]/240)),'cups');
  if(density&&['g','kg','oz','lb'].includes(u)){const g={g:1,kg:1000,oz:28.349523125,lb:453.59237}[u];return finish(p,values(p,n=>pretty(n*factor*g/density)),'cups');}
 }
 return original(p,factor);
}

/** Human-friendly metadata; never guesses when the source is ambiguous. */
export function formatServingCount(value){
 const count=parseServings(value);
 return count===null?String(value??"").trim():String(count);
}
export function formatDuration(value){
 const original=String(value??"").trim();
 if(!original)return "";
 const match=original.match(/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/i);
 if(!match||!match.slice(1).some(x=>x!==undefined))return original;
 const parts=[["day",match[1]],["hour",match[2]],["minute",match[3]],["second",match[4]]]
  .filter(([,n])=>n!==undefined&&Number(n)>0)
  .map(([unit,n])=>Number(n)+" "+unit+(Number(n)===1?"":"s"));
 return parts.join(" ")||"0 minutes";
}
