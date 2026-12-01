// Runs only inside the opt-in packaged WebKit verification bridge.
export const popupProbe = `
const results = [];
const triggers = document.querySelectorAll('[data-slot="dialog-content"] [data-slot="select-trigger"]');
for (const trigger of triggers) {
 trigger.scrollIntoView({block:'center'});
 trigger.focus();
 trigger.dispatchEvent(new KeyboardEvent('keydown', {
  key:'ArrowDown', code:'ArrowDown', bubbles:true, cancelable:true
 }));
 await new Promise(resolve => setTimeout(resolve,150));
 if (trigger.getAttribute('aria-expanded') !== 'true') throw new Error('Select did not open');
 const popup = document.querySelector('[data-slot="select-content"][data-open]');
 if (!popup) throw new Error('Missing open select');
 const rect = popup.getBoundingClientRect();
 if (rect.width <= 0 || rect.height <= 0 || rect.x < 0 || rect.y < 0 || rect.right > innerWidth || rect.bottom > innerHeight) {
  throw new Error('Select popup out of bounds: ' + JSON.stringify({x:rect.x,y:rect.y,width:rect.width,height:rect.height}));
 }
 results.push({x:rect.x,y:rect.y,right:rect.right,bottom:rect.bottom});
 document.activeElement.dispatchEvent(new KeyboardEvent('keydown', {
  key:'Escape', code:'Escape', bubbles:true, cancelable:true
 }));
 await new Promise(resolve => setTimeout(resolve,100));
}
return results;
`;
