import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseServings,parseIngredient,formatIngredient} from '../public/measurements.js';
test('serving counts only scale when clearly defined',()=>{assert.equal(parseServings('4 servings'),4);assert.equal(parseServings('Serves 6'),6);assert.equal(parseServings('24 squares'),24);assert.equal(parseServings('6, About 1.5 cups each'),6);assert.equal(parseServings('4–6 servings'),null);assert.equal(parseServings(''),null);});
test('preserves original recipe text and quantities',()=>{assert.equal(formatIngredient('1 ½ cups | Water',{servings:4,baseServings:4}),'1 ½ cups Water');assert.equal(formatIngredient('a pinch of salt',{servings:8,baseServings:4}),'a pinch of salt');});
test('scales fractions, counts and quantity ranges',()=>{assert.equal(formatIngredient('2 eggs',{servings:8,baseServings:4}),'4 eggs');assert.equal(formatIngredient('3–4 cloves garlic',{servings:8,baseServings:4}),'6–8 cloves garlic');assert.equal(formatIngredient('½ cup | Sugar',{servings:8,baseServings:4}),'1 cup Sugar');});
test('applies ingredient-aware metric measurements',()=>{assert.equal(formatIngredient('1 ½ cups | All purpose flour',{servings:8,baseServings:4,unitMode:'metric'}),'360 g All purpose flour');assert.equal(formatIngredient('1 ½ cups | Water',{servings:4,baseServings:4,unitMode:'metric'}),'360 mL Water');assert.equal(formatIngredient('2 tbsp soy sauce',{servings:6,baseServings:4,unitMode:'metric'}),'45 mL soy sauce');assert.equal(formatIngredient('½ cup | Sugar',{servings:4,baseServings:4,unitMode:'metric'}),'100 g Sugar');});
test('keeps unknown density in original units instead of inventing weights',()=>{assert.equal(formatIngredient('2 cups butterscotch chips',{unitMode:'metric'}),'2 cups butterscotch chips');assert.equal(formatIngredient('1 cup peanut butter',{unitMode:'metric'}),'258 g peanut butter');assert.equal(formatIngredient('1 cup crispy rice cereal',{unitMode:'metric'}),'1 cup crispy rice cereal');assert.equal(formatIngredient('1 cup chopped tomatoes',{servings:4,baseServings:4,unitMode:'metric'}),'1 cup chopped tomatoes');});
test('converts known gram weights to cups',()=>{assert.equal(formatIngredient('120 g flour',{servings:4,baseServings:4,unitMode:'cups'}),'1 cup flour');});

test('normalizes duplicated yield descriptions without inventing a count', async()=>{
 const {formatServingCount,formatDuration}=await import('../public/measurements.js');
 assert.equal(parseServings('4, 4 servings'),4);
 assert.equal(formatServingCount('4, 4 servings'),'4');
 assert.equal(formatServingCount('6, About 1.5 cups each'),'6');
 assert.equal(formatServingCount('4–6 servings'),'4–6 servings');
 assert.equal(formatDuration('PT10M'),'10 minutes');
 assert.equal(formatDuration('PT1H30M'),'1 hour 30 minutes');
 assert.equal(formatDuration('PT1H'),'1 hour');
 assert.equal(formatDuration('P1DT2H'),'1 day 2 hours');
 assert.equal(formatDuration('20 minutes'),'20 minutes');
 assert.equal(formatDuration(''),'');
});
