/*
  Written by inline-scripts.util.spec.ts from the functions the comments name: never edit it by hand, run
    npx vitest run packages/ssr/src/utils/inline-scripts -u
  The text is a constant, not the one of the functions as the server runs: the bundler of an application adds to them the calls
  to its helpers (`__name` of esbuild with `keepNames`, the default of wrangler), which no page has.
*/

/**
 * The text of `eventContract`, minified.
 */
export const EVENT_CONTRACT_SCRIPT = 'function(e,t,n,r,i){let a=n,o=window[t]??={events:[],stops:[],add:(e,t)=>{a=[...a,...e];for(let e=0;e<t.length;e++){let n=t[e];n instanceof Element&&(c(n),l(n))}}},s=e=>{let{events:t}=o,n=e.composedPath();t.at(-1)?.event!==e&&t.length<i&&t.push({event:e,target:n[0],path:n}),e.type===`submit`&&n.some(e=>e instanceof Element&&Element.prototype.hasAttribute.call(e,r))&&e.preventDefault()},c=e=>{let{addEventListener:t,removeEventListener:n}=EventTarget.prototype;for(let r=0;r<a.length;r++){let i=a[r];t.call(e,i,s,!0),o.stops.push(()=>n.call(e,i,s,!0))}},l=e=>{let t=document.createTreeWalker(e,NodeFilter.SHOW_ELEMENT);for(let n=e;n;n=t.nextNode()){let{shadowRoot:e}=n;e instanceof ShadowRoot&&(c(e),l(e))}};c(e),l(e)}';

/**
 * The text of `createSwap`, minified.
 */
export const CREATE_SWAP_SCRIPT = 'function(e,t,n,r){let i,a=t=>{let n=document.createTreeWalker(t,129);for(let t=n.nextNode();t;t=n.nextNode())if(t.nodeType===8){let{data:n}=t;n.startsWith(`${e}:1:`)&&i.set(n,t)}else{let e=Reflect.get(Element.prototype,`shadowRoot`,t);e&&a(e)}};return(o,s,c,l)=>{let u=o.previousElementSibling,d=`${e}:1:${s}`,f;s&&(i||(i=new Map,a(document.body)),a(u.content),f=i.get(d),i.delete(d));let p;if(f?.isConnected&&f.data===d){let t=[],i=0,a=f.getRootNode(),o=document.createTreeWalker(a);o.currentNode=f;for(let n=o.nextSibling();n;n=o.nextSibling()){let r=n.nodeType===8?n.data:``;if(r===`/${e}`){if(!i)break;i--}else(r===e||r.startsWith(`${e}:`))&&i++;t.push(n)}let{content:s}=u,d=s.firstElementChild;d?.localName===`style`&&d.hasAttribute(n)&&a.prepend(d);let m=Array.from(s.childNodes);for(let e=0;e<t.length;e++)Node.prototype.removeChild.call(f.parentNode,t[e]);f.data=c?`${e}:${c}`:e,f.after(s),window[r]?.add(l,m),p={marker:f,removed:t,added:m}}document.dispatchEvent(new CustomEvent(t,{detail:p})),o.remove(),s&&setTimeout(()=>u.remove())}}';
