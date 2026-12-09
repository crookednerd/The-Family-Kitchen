export function createFamily({db,show,toast,esc,getMember,getSession,getRecipes,onChanged,onRecipeSelected,onManageMembers,onBack}) {
  let profiles=[],results=[],stats=[],myId=null,emailMap=new Map(),urls=new Map(),pending=new Set();
  const personality={
    comfort:["Comfort Food Connoisseur","🧡","Your love language is a second helping. Give you a hearty classic and a familiar seat at the table.","Try cosy casseroles, soups and passed-down favourites."],
    explorer:["Culinary Explorer","🧭","You read a menu like a treasure map. New flavours are your favourite souvenirs.","Try a new cuisine or an unfamiliar ingredient."],
    snack:["Snack Goblin","🍿","Your ideal meal is an inspired collection of little bites. Grazing is a lifestyle.","Try shareable appetizers, wraps and snack plates."],
    sauce:["Sauce Boss","🥫","You know the secret to a good dinner lives in the dressing, dip or finishing drizzle.","Try bold sauces, marinades and deeply flavoured dishes."],
    habit:["Creature of Habit","🏡","You know what you love, and you have excellent reasons for ordering it again.","Try family staples and make one tiny twist at a time."],
    sweet:["Sweet Tooth Society President","🧁","You'd like to see the dessert menu before committing to the main course.","Try cookies, cakes, bakes and sweet breakfast treats."],
    minimal:["Kitchen Minimalist","⚡","Less fuss, more food. Your best dinner involves few dishes and a fast cleanup.","Try one-pan meals, short ingredient lists and easy lunches."],
    fresh:["Fresh Food Fanatic","🌿","Crunchy, colourful and bright: your plate looks like a garden party.","Try vibrant salads, veggie dishes and zippy dressings."]
  };
  const questions=[
    ["It's Friday dinner. What's the move?",["A cosy family favourite, please","Book the place with a cuisine I've never tried","A table covered in little snacks","Whatever is fastest, I'm hungry","Something colourful and fresh"]],
    ["You spot an unfamiliar dish on a menu. You…",["Order it immediately","Ask a friend to describe it first","Try a few bites from someone else's plate","Stick to what you know","Check whether it's packed with fresh ingredients"]],
    ["Pick your perfect flavour mood.",["Mild and comforting","Bring on the sauce","Bold, fiery and layered","A little of everything","Clean, bright and crisp"]],
    ["A meal you will never forget?",["Grandma's famous Sunday dinner","That glorious dipping sauce","A picnic with 12 tiny dishes","The freshest farm-to-table plate","An unforgettable dessert"]],
    ["Dinner preparation ideally looks like…",["Nibbling while assembling a plate","One pan, done in 20 minutes","A slow-simmered family classic","A delicious experiment with new ingredients","Can we just bake something sweet?"]],
    ["What are you bringing to the family potluck?",["The classic everyone requests","Something nobody's tried before","A giant snack board","A fresh, colourful salad","A showstopping dessert"]],
    ["How do you approach a recipe?",["Follow the family original","Double the seasonings and add sauce","Simplify every possible step","Swap ingredients to explore new flavours","I always read the dessert section first"]],
    ["What's your ultimate food weakness?",["Hot buttery comfort food","Cake or cookies, no contest","Anything I can snack on","A knockout dip, gravy or sauce","Fresh berries, herbs and bright flavours"]]
  ];
  const $=s=>document.querySelector(s);
  const $$=s=>[...document.querySelectorAll(s)];
  function me(){return getMember();}
  function isManager(){return !!(me()&&(me().role==="admin"||me().can_edit_recipes));}
  function canEdit(p){return !!p&&(isManager()||p.id===myId);}
  function profileById(id){return profiles.find(p=>p.id===id);}
  function displayName(id,fallback=""){return profileById(id)?.display_name||fallback;}
  function avatar(p,size="normal"){
    if(!p)return '<span class="family-avatar placeholder" aria-hidden="true">🍽️</span>';
    const source=(p.photo_path?urls.get("photo:"+p.photo_path):null)||(p.portrait_key?urls.get("portrait:"+p.portrait_key):null);
    const symbol=(p.display_name||"F").trim().charAt(0).toUpperCase();
    return source?`<img class="family-avatar ${esc(size)}" src="${esc(source)}" alt="" loading="lazy">`:`<span class="family-avatar placeholder ${esc(size)}" aria-hidden="true">${esc(symbol)}</span>`;
  }
  function recipeAuthor(r){
    const p=profileById(r?.contributor_id);
    const name=p?.display_name||r?.author||"";
    return name?`<span class="attribution-inner">${p?`<button type="button" class="attribution-profile" data-family-profile="${esc(p.id)}" aria-label="View ${esc(name)} family profile">${avatar(p,"tiny")}<span>From ${esc(name)}</span></button>`:`<span>From ${esc(name)}</span>`}</span>`:"";
  }
  function countStat(id,key){return Number(stats.find(s=>s.profile_id===id)?.[key]||0);}
  function badges(id){
    const x=[];
    if(countStat(id,"recipes_submitted")>0)x.push("📖 Recipe Sharer");
    if(countStat(id,"recipes_submitted")>=10)x.push("🏆 Recipe Box Legend");
    if(countStat(id,"recipes_made")>0)x.push("🥄 Made It!");
    if(countStat(id,"photos_uploaded")>0)x.push("📸 Food Paparazzi");
    if(countStat(id,"ratings_contributed")>0)x.push("⭐ Taste Tester");
    return x;
  }
  async function photoUrl(p){
    if(p.photo_path){
      const key="photo:"+p.photo_path;
      if(urls.has(key)||pending.has(key))return;
      pending.add(key);
      try{
        const token=getSession()?.access_token;
        if(!token)return;
        const response=await fetch("/api/profile-photo/"+p.id,{headers:{Authorization:"Bearer "+token},cache:"no-store"});
        if(response.ok){const blob=await response.blob();urls.set(key,URL.createObjectURL(blob));}
      }finally{pending.delete(key);}
    }else if(p.portrait_key&&/^(erykah|vanessa|crystal|trisha|caroline|donna|lorraine)$/.test(p.portrait_key)){
      const key="portrait:"+p.portrait_key;
      if(urls.has(key)||pending.has(key))return;
      pending.add(key);
      try{
        const token=getSession()?.access_token;
        if(!token)return;
        const response=await fetch("/api/portrait/"+p.portrait_key,{headers:{Authorization:"Bearer "+token},cache:"no-store"});
        if(response.ok){
          const blob=await response.blob();
          urls.set(key,URL.createObjectURL(blob));
        }
      }catch(e){console.warn("Family portrait unavailable",e);}finally{pending.delete(key);}
    }
  }
  function reset(){
    for(const v of urls.values())if(v.startsWith("blob:"))URL.revokeObjectURL(v);
    urls.clear();profiles=[];results=[];stats=[];myId=null;emailMap=new Map();
    const section=$("#family-section");if(section)section.hidden=true;
    const nav=$("#family-nav");if(nav)nav.hidden=true;
  }
  async function load(){
    if(!me()){reset();return;}
    const [p,r,s,m,e]=await Promise.all([
      db.from("fk_profiles").select("*").order("display_name"),
      db.from("fk_foodie_results").select("*"),
      db.rpc("fk_family_stats"),
      db.rpc("fk_my_profile_id"),
      isManager()?db.from("fk_profile_emails").select("email,profile_id"):Promise.resolve({data:[]})
    ]);
    if(p.error){toast("Family profiles unavailable: "+p.error.message);reset();return;}
    for(const result of [r,s,m])if(result.error)console.warn("Family Kitchen private data unavailable",result.error.message);
    for(const value of urls.values())if(value.startsWith("blob:"))URL.revokeObjectURL(value);
    urls.clear();
    profiles=p.data||[];results=r.data||[];stats=s.data||[];myId=m.data||null;
    emailMap=new Map((e.data||[]).map(v=>[v.email.toLowerCase(),v.profile_id]));
    await Promise.all(profiles.map(photoUrl));
    const nav=$("#family-nav");if(nav)nav.hidden=false;
    const section=$("#family-section");if(section)section.hidden=false;
    renderHome();onChanged?.();
  }
  function profileForMember(m){return profileById(emailMap.get(String(m.email||"").toLowerCase()));}
  function foodieLabel(id){const result=results.find(r=>r.profile_id===id),type=result&&personality[result.personality];return type?type[1]+" "+type[0]:"Foodie quiz not taken";}
  function card(p){
    const result=results.find(r=>r.profile_id===p.id);
    const type=result?personality[result.personality]:null;
    return `<button class="family-card" data-family-profile="${esc(p.id)}">${avatar(p)}<span class="family-card-body"><strong>${esc(p.display_name)}</strong><span>${type?esc(type[1]+" "+type[0]):"🧩 Discover my foodie type"}</span><small>${countStat(p.id,"recipes_credited")} credited recipes · ${countStat(p.id,"recipes_made")} made</small></span></button>`;
  }
  const hasName=p=>/^[A-ZÀ-ÖØ-Þ][a-zà-öø-ÿ\x27-]*(?:\s|$)/u.test((p.display_name||"").trim());
  function renderHome(){
    const home=$("#family-grid");if(!home)return;
    home.innerHTML=profiles.filter(hasName).length?profiles.filter(hasName).map(card).join(""):'<p class="muted">No family profiles yet.</p>';
    home.querySelectorAll("[data-family-profile]").forEach(b=>b.onclick=()=>openProfile(b.dataset.familyProfile));
  }
  function openFamily(){
    if(!me()){toast("Sign in to meet the family.");return;}
    show(`<div class="family-directory"><p class="eyebrow">THE PEOPLE BEHIND THE RECIPES</p><h2 id="dialog-title">Meet the family</h2><p class="muted">Favourite foods, food sensitivities and a little friendly kitchen rivalry — visible to signed-in family members only.</p><div class="family-grid">${profiles.filter(hasName).map(card).join("")}</div>${isManager()?'<p><button id="invite-family" class="primary">Invite a family member</button></p>':""}<h3>🏆 Around the family table</h3>${leaderboard()}<p class="muted">Stats come from real submissions, ratings and cooking posts. Nothing is counted until it has been saved.</p></div>`);
    document.querySelectorAll("[data-family-profile]").forEach(b=>b.onclick=()=>openProfile(b.dataset.familyProfile));
    $("#invite-family")?.addEventListener("click",()=>onManageMembers?.());
  }
  function leaderboard(){
    const ranking=profiles.filter(hasName).sort((a,b)=>countStat(b.id,"recipes_submitted")-countStat(a.id,"recipes_submitted")||a.display_name.localeCompare(b.display_name)).slice(0,8);
    return `<ol class="family-leaderboard">${ranking.map(p=>`<li><button data-family-profile="${esc(p.id)}">${avatar(p,"tiny")}<span>${esc(p.display_name)}</span><strong>${countStat(p.id,"recipes_submitted")} shared</strong><small>${countStat(p.id,"recipes_made")} made · ${countStat(p.id,"photos_uploaded")} photos</small></button></li>`).join("")}</ol>`;
  }
  function fact(label,value){return value?`<div class="family-fact"><strong>${esc(label)}</strong><p>${esc(value)}</p></div>`:"";}
  function allergyBlock(p){
    const allergies=(p.food_allergies||[]).join(", ");
    const intolerances=(p.food_intolerances||[]).join(", ");
    return `<section class="family-allergies"><h3>Important when cooking for ${esc(p.display_name)}</h3>${p.allergy_status==="none_confirmed"?'<p class="muted">This family member has marked no known food allergies.</p>':p.allergy_status==="provided"&&allergies?`<p><strong>Food allergies / foods to avoid:</strong> ${esc(allergies)}</p>`:'<p class="muted">Allergy information has not been confirmed yet.</p>'}${intolerances?`<p><strong>Intolerances or sensitivities:</strong> ${esc(intolerances)}</p>`:""}${p.allergy_notes?`<p><strong>Extra notes:</strong> ${esc(p.allergy_notes)}</p>`:""}<p class="muted">Check directly with the person before cooking. This list is family-provided, not a safety or allergen guarantee.</p></section>`;
  }
  function suggestedRecipes(key){
    const terms={comfort:/casserole|stew|soup|potato|bread|macaroni|roast|pie/i,explorer:/curry|taco|thai|indian|korean|mexican|spicy|noodle/i,snack:/snack|dip|appetizer|wrap|bite|finger food/i,sauce:/sauce|marinade|gravy|dressing|dip/i,habit:/classic|traditional|family|old.fashioned|homemade/i,sweet:/cake|cookie|dessert|brownie|muffin|sweet/i,minimal:/easy|quick|one.pan|simple|sheet.pan/i,fresh:/salad|vegetable|fresh|herb|lemon|greens/i};
    const re=terms[key];return (getRecipes()||[]).filter(r=>re?.test([r.title,r.category,r.description].join(" "))).slice(0,3);
  }
  function openProfile(id,{replace=false}={}){
    const p=profileById(id);if(!p)return toast("Family profile unavailable.");
    const r=results.find(x=>x.profile_id===id),type=r?personality[r.personality]:null;
    const values=[["Favourite cuisines",p.favourite_cuisines],["Favourite dishes",p.favourite_dishes],["Flavours I love",p.favourite_flavours],["Spice comfort",p.spice_tolerance],["Foods I skip",p.food_dislikes],["Trying new foods",p.adventurousness]];
    show(`<article class="family-profile"><div class="family-profile-head">${avatar(p,"large")}<div><p class="eyebrow">FAMILY RECIPE BOX</p><h2 id="dialog-title">${esc(p.display_name)}</h2><p>${esc(p.bio||"This family story is just getting started.")}</p></div></div><section class="foodie-panel">${type?`<div class="foodie-icon">${esc(type[1])}</div><div><strong>${esc(type[0])}</strong><p>${esc(type[2])}</p><p class="muted">${esc(type[3])}</p></div>`:'<div class="foodie-icon">🧩</div><div><strong>Foodie type: a delicious mystery</strong><p>Take the eight-question quiz to find out what kind of eater you are!</p></div>'}</section>${id===myId?`<p><button class="secondary" id="foodie-start">${r?"Retake my foodie quiz":"Discover my foodie type"}</button></p>`:""}<div class="family-facts">${values.map(v=>fact(v[0],v[1])).join("")}</div>${allergyBlock(p)}${type?'<section class="foodie-recs"><h3>Recipes to try</h3><p class="muted">Picked from our real recipe box based on this playful foodie type. Always check ingredients and allergies separately.</p>'+ (suggestedRecipes(r.personality).map(x=>'<button type="button" class="secondary" data-suggested-recipe="'+esc(x.id)+'">'+esc(x.title)+'</button>').join("") || '<p class="muted">More matching recipes are coming to the recipe box.</p>')+'</section>':""}<div class="scorecard-heading"><div><p class="eyebrow">THE FAMILY COOKBOOK CLUB</p><h3>Kitchen scorecard</h3></div><span class="scorecard-sparkle" aria-hidden="true">✨</span></div><div class="stat-grid">${[["📖","Recipes shared","recipes_submitted","terra"],["💌","Recipes credited","recipes_credited","honey"],["🍳","Made it! posts","recipes_made","olive"],["📸","Photos shared","photos_uploaded","blue"],["⭐","Ratings given","ratings_contributed","plum"]].map(([symbol,label,key,tone])=>`<div class="stat-tile stat-${tone}"><span class="stat-emoji" aria-hidden="true">${symbol}</span><strong>${countStat(id,key)}</strong><span class="stat-label">${esc(label)}</span></div>`).join("")}</div><p class="family-badges">${badges(id).map(x=>`<span>${esc(x)}</span>`).join("")||"The first achievement is waiting to be unlocked."}</p><div class="actions">${canEdit(p)?'<button id="profile-edit" class="primary">Edit profile & allergies</button>':""}<button id="profile-back" class="secondary">Back</button></div></article>`,{replace});
    $("#profile-back").onclick=()=>onBack?.();
    $("#profile-edit")?.addEventListener("click",()=>editProfile(id));
    $("#foodie-start")?.addEventListener("click",()=>takeQuiz());
    $$("[data-suggested-recipe]").forEach(b=>b.onclick=()=>{const found=getRecipes().find(r=>r.id===b.dataset.suggestedRecipe);if(found)onRecipeSelected?.(found);});
  }
  function parseLines(value){return [...new Set(String(value||"").split(/\r?\n/).map(x=>x.trim()).filter(Boolean))].slice(0,30);}
  async function editProfile(id){
    const p=profileById(id);if(!canEdit(p))return toast("You can only edit your own profile.");
    const fields=[["bio","A little about me","textarea",500],["favourite_cuisines","Favourite cuisines","text",300],["favourite_dishes","Favourite dishes","text",300],["favourite_flavours","Favourite flavours","text",300],["spice_tolerance","My spice comfort level","text",120],["food_dislikes","Foods I don't enjoy","text",500],["adventurousness","How adventurous am I?","text",120],["food_allergies","Food allergies / foods to avoid (one per line)","textarea",600],["food_intolerances","Intolerances or sensitivities (one per line)","textarea",600],["allergy_notes","Allergy details / cooking precautions","textarea",800]];
    show(`<div class="family-editor"><h2 id="dialog-title">Edit ${esc(p.display_name)}'s profile</h2><p class="muted">Changes are visible to signed-in family members. Only you and the owner can update this profile.</p><form id="family-profile-form" class="form"><label>Display name<input name="display_name" maxlength="120" required value="${esc(p.display_name)}"></label><label>Profile photo (JPEG, PNG or WebP; 5 MB max)<input name="avatar" type="file" accept="image/jpeg,image/png,image/webp"></label>${fields.map(([k,label,kind,max])=>`<label>${esc(label)}${kind==="textarea"?`<textarea name="${k}" maxlength="${max}" rows="3">${esc(Array.isArray(p[k])?p[k].join("\n"):p[k]||"")}</textarea>`:`<input name="${k}" maxlength="${max}" value="${esc(Array.isArray(p[k])?p[k].join(", "):p[k]||"")}">`}</label>`).join("")}<label>Food allergy information<select name="allergy_status"><option value="unknown" ${p.allergy_status==="unknown"?"selected":""}>Not confirmed yet</option><option value="provided" ${p.allergy_status==="provided"?"selected":""}>I've provided my allergy details</option><option value="none_confirmed" ${p.allergy_status==="none_confirmed"?"selected":""}>I confirm no known food allergies</option></select></label><p class="notice">Allergy information is family-provided and should be confirmed before anyone cooks for you.</p><div class="actions"><button class="primary" type="submit">Save profile</button><button id="profile-cancel" class="secondary" type="button">Cancel</button></div><p role="alert" id="profile-error" class="error"></p></form></div>`);
    $("#profile-cancel").onclick=()=>onBack?.();
    $("#family-profile-form").onsubmit=async e=>{
      e.preventDefault();const submit=e.target.querySelector("button");submit.disabled=true;
      const fd=new FormData(e.target),avatarFile=fd.get("avatar"),changes={};
      for(const [k] of fields)changes[k]=fd.get(k)?.toString().trim()||"";
      for(const k of ["food_allergies","food_intolerances"])changes[k]=parseLines(changes[k]);
      changes.display_name=fd.get("display_name").trim();
      changes.allergy_status=fd.get("allergy_status");
      try{
        if(changes.allergy_status==="none_confirmed"&&changes.food_allergies.length)throw Error("Remove listed allergens before confirming no known food allergies.");
        if(avatarFile?.size){
          if(avatarFile.size>5*1024*1024)throw Error("Choose a photo under 5 MB.");
          if(!["image/jpeg","image/png","image/webp"].includes(avatarFile.type))throw Error("Choose a JPEG, PNG or WebP image.");
          const bitmap=await createImageBitmap(avatarFile);
          const scale=Math.min(1,640/Math.max(bitmap.width,bitmap.height));
          const canvas=document.createElement("canvas");canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
          canvas.getContext("2d").drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
          const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/jpeg",.84));
          if(!blob)throw Error("Could not process photo.");
          const path=getSession().user.id+"/avatars/"+crypto.randomUUID()+".jpg";
          const up=await db.storage.from("family-kitchen-uploads").upload(path,blob,{contentType:"image/jpeg",upsert:false});
          if(up.error)throw up.error;
          changes.photo_path=path;
        }
        const {error}=await db.from("fk_profiles").update(changes).eq("id",id).select().single();
        if(error)throw error;
        await load();onBack?.();openProfile(id,{replace:true});toast("Profile saved for the family.");
      }catch(error){$("#profile-error").textContent=error.message;submit.disabled=false;}
    };
  }
  function takeQuiz(){
    if(!myId)return toast("Sign in to take your own quiz.");
    let index=0,answers=Array(8).fill(null),quizStarted=false;
    const prior=results.find(r=>r.profile_id===myId);
    if(Array.isArray(prior?.answers)&&prior.answers.length===8)answers=[...prior.answers];
    function draw(){
      const [title,options]=questions[index];
      show(`<div class="foodie-quiz"><p class="eyebrow">THE FOODIE FILES</p><h2 id="dialog-title">What's your foodie type?</h2><p class="muted">Question ${index+1} of 8 · just for fun</p><div class="quiz-progress" role="progressbar" aria-valuenow="${index+1}" aria-valuemin="1" aria-valuemax="8" aria-label="Quiz progress"><span style="width:${Math.round((index+1)/8*100)}%"></span></div><fieldset class="quiz-options"><legend>${esc(title)}</legend>${options.map((a,i)=>`<label class="quiz-option"><input type="radio" name="foodie-answer" value="${i}" ${answers[index]===i?"checked":""}><span>${esc(a)}</span></label>`).join("")}</fieldset><div class="quiz-actions"><button id="quiz-back" class="secondary" ${index===0?"disabled":""}>Back</button><button id="quiz-next" class="primary" ${answers[index]===null?"disabled":""}>${index===7?"See my foodie type ✨":"Next →"}</button></div><p class="muted quiz-footnote">A playful family quiz inspired by food-choice research — not a psychological or dietary assessment.</p></div>`,{replace:quizStarted});
      quizStarted=true;
      $$("input[name=foodie-answer]").forEach(input=>input.onchange=()=>{answers[index]=Number(input.value);$("#quiz-next").disabled=false;});
      $("#quiz-back").onclick=()=>{if(index>0){index--;draw();}};
      $("#quiz-next").onclick=async()=>{
        if(answers[index]===null)return;
        if(index<7){index++;draw();return;}
        const b=$("#quiz-next");b.disabled=true;b.textContent="Saving…";
        const {data,error}=await db.rpc("fk_save_foodie_result",{p_answers:answers});
        if(error){toast(error.message);b.disabled=false;b.textContent="See my foodie type ✨";return;}
        await load();onBack?.();openProfile(myId,{replace:true});toast("Your foodie personality is ready!");
      };
    }
    draw();
  }
  return {load,reset,profiles:()=>profiles,profileById,profileForMember,displayName,foodieLabel,avatar,recipeAuthor,openFamily,openProfile,editProfile,takeQuiz,isManager,myId:()=>myId};
}
