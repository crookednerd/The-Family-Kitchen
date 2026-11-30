import test from "node:test";
import assert from "node:assert/strict";
import {createNutrition} from "../public/nutrition.js";

function setup(){
 const previous=globalThis.fetch;
 let calls=0, stored=null;
 globalThis.fetch=async url=>{
  calls++;
  const path=String(url);
  let result;
  if(path.includes("/api/cnf/food"))result=[{food_code:109,food_description:"Cheese, gouda"}];
  else if(path.includes("/api/cnf/nutrientamount"))result=[
   {nutrient_name_id:208,nutrient_value:356},
   {nutrient_name_id:203,nutrient_value:25},
   {nutrient_name_id:204,nutrient_value:27},
   {nutrient_name_id:205,nutrient_value:2},
   {nutrient_name_id:307,nutrient_value:819}
  ];
  else if(path.includes("/api/cnf/servingsize"))result=[{measure_name:"250ml",conversion_factor_value:2.5}];
  else throw Error("Unexpected URL "+path);
  return {ok:true,json:async()=>result};
 };
 const db={from:table=>{assert.equal(table,"fk_recipe_nutrition");return {upsert:async row=>{stored=row;return {error:null};}}}};
 const nutrition=createNutrition({db,getUserId:()=> "test-account",onSaved:()=>{}});
 return {nutrition,restore:()=>globalThis.fetch=previous,stored:()=>stored,calls:()=>calls};
}
test("Canadian nutrient estimate uses source values and divides by servings",async()=>{
 const {nutrition,restore,stored}=setup();
 try{
  const result=await nutrition.calculate({id:"example",ingredients:"100 g cheese gouda",servings:"2"});
  assert.equal(result.status,"estimated");
  assert.equal(result.values_per_serving.calories,178);
  assert.equal(result.values_per_serving.protein,12.5);
  assert.equal(result.values_per_serving.sodium,410);
  assert.equal(result.coverage,1);
  assert.equal(stored().source,"Health Canada Canadian Nutrient File 2015");
 }finally{restore();}
});
test("Missing serving counts are marked incomplete, not invented",async()=>{
 const {nutrition,restore,calls}=setup();
 try{
  const result=await nutrition.calculate({id:"legacy",ingredients:"100 g cheese gouda",servings:""});
  assert.equal(result.status,"incomplete");
  assert.deepEqual(result.values_per_serving,{});
  assert.equal(calls(),0);
 }finally{restore();}
});
test("Ambiguous ingredient quantities cannot be fully estimated",async()=>{
 const {nutrition,restore}=setup();
 try{
  const result=await nutrition.calculate({id:"ambiguous",ingredients:"a handful of cheese",servings:"2"});
  assert.equal(result.status,"incomplete");
  assert.equal(result.coverage,0);
  assert.equal(result.missing_ingredients.length,1);
 }finally{restore();}
});
test("Serving labels are accepted when a clear single number is present",async()=>{
 const {nutrition,restore}=setup();
 try{
  const result=await nutrition.calculate({id:"squares",ingredients:"100 g cheese gouda",servings:"32 squares"});
  assert.equal(result.status,"estimated");
  assert.equal(result.values_per_serving.calories,11);
 }finally{restore();}
});
