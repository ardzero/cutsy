export const contrastProbe = `
const canvas = document.createElement('canvas');
canvas.width=canvas.height=1;
const context=canvas.getContext('2d',{willReadFrequently:true});
const rgba=color=>{context.clearRect(0,0,1,1);context.fillStyle=color;context.fillRect(0,0,1,1);return [...context.getImageData(0,0,1,1).data].map((v,i)=>i===3?v/255:v);};
const over=(a,b)=>a.slice(0,3).map((v,i)=>v*a[3]+b[i]*(1-a[3])).concat(1);
const luminance=c=>c.slice(0,3).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
const results=[];
for(const button of document.querySelectorAll('button,input,textarea,[data-slot="select-trigger"],[data-slot="field-label"],.ot,.range label,.sub,.du,.badge,.veil span')){
 if(!button.getClientRects().length)continue;
 const chain=[];for(let node=button;node;node=node.parentElement)chain.unshift(node);
 let background=rgba(getComputedStyle(document.documentElement).getPropertyValue('--bg-base'));
 for(const node of chain)background=over(rgba(getComputedStyle(node).backgroundColor),background);
 for(const state of ['normal','focus']){
  if(state==='focus'&&!button.disabled&&button.matches('button,input'))button.focus();
  const style=getComputedStyle(button);
  const foreground=over(rgba(style.color),background);
  const [lo,hi]=[luminance(foreground),luminance(background)].sort((a,b)=>a-b);
  results.push({label:button.getAttribute('aria-label')||button.textContent.trim()||button.getAttribute('placeholder')||button.tagName,state:button.disabled?'disabled':state,ratio:(hi+.05)/(lo+.05),disabled:Boolean(button.disabled)});
 }
}
return results;
`;
