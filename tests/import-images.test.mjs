import {test} from 'node:test';
import assert from 'node:assert/strict';
import {extractRecipe,socialPreviewImage} from '../server/import.mjs';
test('social preview image wins over JSON-LD image',()=>{
 const data={"@type":"Recipe",name:"Family casserole",recipeIngredient:["1 cup rice"],image:"https://example.com/photo.jpg"};
 const html='<meta content="https://images.example.com/preview.jpg" property="og:image"><script type="application/ld+json">'+JSON.stringify(data)+'</script>';
 const result=extractRecipe(html,'https://example.com/casserole');
 assert.equal(result.image,'https://images.example.com/preview.jpg');
 assert.equal(result.ingredients,'1 cup rice');
});
test('JSON-LD image fallback works',()=>{
 const recipe={"@type":"Recipe",name:"Pie",image:[{"url":"https://example.com/pie.jpg"}]};
 const result=extractRecipe('<script type="application/ld+json">'+JSON.stringify(recipe)+'</script>','https://example.com/pie');
 assert.equal(result.image,'https://example.com/pie.jpg');
});
test('unsafe social image schemes are rejected',()=>{
 const html='<meta property="og:image" content="http://localhost/private"><meta name="twitter:image" content="javascript:alert(1)">';
 assert.equal(socialPreviewImage(html,'https://example.com'),'');
});
