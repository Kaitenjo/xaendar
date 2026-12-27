/*
  Written by inline-scripts.util.spec.ts from the functions the comments name: never edit it by hand, run
    npx vitest run packages/ssr/src/utils/inline-scripts -u
  The text is a constant, not the one of the functions as the server runs: the bundler of an application adds to them the calls
  to its helpers (`__name` of esbuild with `keepNames`, the default of wrangler), which no page has.
*/

/**
 * The text of `eventContract`, minified.
 */
export const EVENT_CONTRACT_SCRIPT = 'function(e,t,n,r,i){let a=n,o=window[t]??={events:[],stops:[],add:(e,t)=>{a=[...a,...e];for(let e=0;e<t.length;e++)t[e].nodeType===1&&(c(t[e]),l(t[e]))}},s=e=>{let{events:t}=o,n=e.composedPath();t.at(-1)?.event!==e&&t.length<i&&t.push({event:e,target:n[0],path:n}),e.type===`submit`&&n.some(e=>e instanceof Element&&Element.prototype.hasAttribute.call(e,r))&&e.preventDefault()},c=e=>{for(let t=0;t<a.length;t++){let n=a[t];e.addEventListener(n,s,!0),o.stops.push(()=>e.removeEventListener(n,s,!0))}},l=e=>{let{shadowRoot:t}=e;t&&(c(t),u(t)),u(e)},u=e=>{let{children:t}=e;for(let e=0;e<t.length;e++)l(t[e])};c(e),l(e)}';

/**
 * The text of `createSwap`, minified.
 */
export const CREATE_SWAP_SCRIPT = 'function(e,t,n,r){let i=(e,t)=>{let n=document.createTreeWalker(e,129);for(let e=n.nextNode();e;e=n.nextNode())if(e.nodeType===8){if(e.data===t)return e}else if(e.shadowRoot){let n=i(e.shadowRoot,t);if(n)return n}};return(a,o,s,c)=>{let l=a.previousElementSibling,u=o?i(document.body,`${e}:1:${o}`):void 0,d;if(u){let t=[],i=0;for(let n=u.nextSibling;n;n=n.nextSibling){let r=n.nodeType===8?n.data:``;if(r===`/${e}`){if(!i)break;i--}else(r===e||r.startsWith(`${e}:`))&&i++;t.push(n)}let a=u.getRootNode(),{content:o}=l,f=o.firstElementChild;f?.localName===`style`&&f.hasAttribute(n)&&a.prepend(f);let p=Array.from(o.childNodes);for(let e=0;e<t.length;e++)t[e].remove();u.data=s?`${e}:${s}`:e,u.after(o),window[r]?.add(c,p),d={marker:u,removed:t,added:p}}document.dispatchEvent(new CustomEvent(t,{detail:d})),a.remove(),o&&setTimeout(()=>l.remove())}}';
