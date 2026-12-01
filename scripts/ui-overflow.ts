export const overflowProbe = `
const failures=[];
const scope=document.querySelector('[data-slot="dialog-content"]') ?? document.querySelector('.composer');
const canvas=document.createElement('canvas');
const context=canvas.getContext('2d');
for(const control of scope.querySelectorAll('button,input,textarea,[data-slot="field-label"],.range label,.nstep .ctl')){
 if(!control.getClientRects().length)continue;
 if(control instanceof HTMLInputElement && ['hidden','checkbox','radio'].includes(control.type))continue;
 const bounds=control.getBoundingClientRect();
 const style=getComputedStyle(control);
 if(control.matches('[data-slot="number-input-increment"],[data-slot="number-input-decrement"]')){
  const generated=getComputedStyle(control,'::before');
  const mask=generated.maskImage || generated.webkitMaskImage;
  if(mask && mask!=='none' && /[+−-]/.test(control.textContent))failures.push({name:control.getAttribute('aria-label'),reason:'duplicate stepper symbol'});
  if(bounds.width<28 || bounds.height<28)failures.push({name:control.getAttribute('aria-label'),reason:'stepper button is undersized'});
 }
 const name=control.getAttribute('aria-label') || control.textContent.trim() || control.placeholder;
 if(control instanceof HTMLInputElement && control.type!=='hidden'){
  context.font=style.fontWeight+' '+style.fontSize+' '+style.fontFamily;
  const text=control.value || control.placeholder;
  const available=control.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight);
  if(context.measureText(text).width>available+1)failures.push({name,reason:'input text exceeds control width',available});
 }else{
  const walker=document.createTreeWalker(control,NodeFilter.SHOW_TEXT);
  while(walker.nextNode()){
   const child=walker.currentNode;
   if(!child.textContent.trim())continue;
   const range=document.createRange();range.selectNodeContents(child);
   for(const rect of range.getClientRects()){
    if(rect.left<bounds.left-1||rect.right>bounds.right+1||rect.top<bounds.top-1||rect.bottom>bounds.bottom+1)failures.push({name,reason:'painted text exceeds control bounds'});
   }
  }
 }
}
return failures;
`;
