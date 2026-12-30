/*
  Written by inline-scripts.util.spec.ts from the functions the comments name: never edit it by hand, run
    npx vitest run packages/ssr/src/utils/inline-scripts -u
  The text is a constant, not the one of the functions as the server runs: the bundler of an application adds to them the calls
  to its helpers (`__name` of esbuild with `keepNames`, the default of wrangler), which no page has.
*/

/**
 * The text of `eventContract`, minified.
 */
export const EVENT_CONTRACT_SCRIPT = 'function(e,t,n,r,i){let a=n,o=window[t]??={events:[],stops:[],add:(e,t)=>{a=[...a,...e];for(let e=0;e<t.length;e++)t[e].nodeType===1&&(c(t[e]),l(t[e]))}},s=e=>{let{events:t}=o,n=e.composedPath();t.at(-1)?.event!==e&&t.length<i&&t.push({event:e,target:n[0],path:n}),e.type===`submit`&&n.some(e=>e instanceof Element&&Element.prototype.hasAttribute.call(e,r))&&e.preventDefault()},c=e=>{for(let t=0;t<a.length;t++){let n=a[t];e.addEventListener(n,s,!0),o.stops.push(()=>e.removeEventListener(n,s,!0))}},l=e=>{let{shadowRoot:t}=e;t&&(c(t),u(t)),u(e)},u=e=>{for(let t=e.firstElementChild;t;t=t.nextElementSibling)l(t)};c(e),l(e)}';

/**
 * The text of `createSwap`, minified.
 */
export const CREATE_SWAP_SCRIPT = 'function(e,t,n,r){let i,a=t=>{let n=document.createTreeWalker(t,129);for(let t=n.nextNode();t;t=n.nextNode())if(t.nodeType===8){let{data:n}=t;n.startsWith(`${e}:1:`)&&i.set(n,t)}else t.shadowRoot&&a(t.shadowRoot)};return(o,s,c,l)=>{let u=o.previousElementSibling,d=`${e}:1:${s}`,f;s&&(i||(i=new Map,a(document.body)),a(u.content),f=i.get(d),i.delete(d));let p;if(f?.isConnected&&f.data===d){let t=[],i=0;for(let n=f.nextSibling;n;n=n.nextSibling){let r=n.nodeType===8?n.data:``;if(r===`/${e}`){if(!i)break;i--}else(r===e||r.startsWith(`${e}:`))&&i++;t.push(n)}let a=f.getRootNode(),{content:o}=u,s=o.firstElementChild;s?.localName===`style`&&s.hasAttribute(n)&&a.prepend(s);let d=Array.from(o.childNodes);for(let e=0;e<t.length;e++)t[e].remove();f.data=c?`${e}:${c}`:e,f.after(o),window[r]?.add(l,d),p={marker:f,removed:t,added:d}}document.dispatchEvent(new CustomEvent(t,{detail:p})),o.remove(),s&&setTimeout(()=>u.remove())}}';
