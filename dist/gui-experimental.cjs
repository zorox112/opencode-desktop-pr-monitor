"use strict";Object.defineProperties(exports,{__esModule:{value:!0},[Symbol.toStringTag]:{value:"Module"}});const e=require("solid-js/web"),E=require("@opencode/plugin/gui"),K=require("effect"),l=require("solid-js"),G=require("@opencode/plugin/rpc"),Q=["bad","issues","running","unknown","ok"],W={type:"string",maxLength:256},X=G.Rpc.define({id:"opencode-desktop-pr-monitor",methods:{sync:{input:{type:"object",properties:{window:W,active:W,refresh:W,language:W},required:["window","active"],additionalProperties:!1},output:{type:"object",properties:{now:{type:"number"},chats:{type:"array",items:{type:"object"}}},required:["now","chats"],additionalProperties:!1}}},events:{changed:{schema:{type:"object",properties:{},additionalProperties:!1}}}});function Y(t){const r=crypto.randomUUID(),[d,c]=l.createSignal(!document.hidden),[s,S]=l.createSignal({}),g=new Map,y=()=>c(!document.hidden);return document.addEventListener("visibilitychange",y),l.onCleanup(()=>document.removeEventListener("visibilitychange",y)),l.createEffect(()=>{for(const b of t.servers.list()){const p=t.servers.get(b);if(!(p!=null&&p.connected))continue;const m=p.client.rpc(X);let h=0,x=!1,n=0,i;const f=w=>S(C=>({...C,[b]:w})),u=async w=>{const C=++h,k=t.sessions.current(),z=d()&&(k==null?void 0:k.server.id)===b?k.id:"",H=t.locale.locale().startsWith("ru")?"ru":"en";try{const L=await m.sync({window:r,active:z,language:H,...w&&{refresh:w}});if(x||h!==C)return;n=0,clearTimeout(i);const B=Date.now()-L.now;f(new Map(L.chats.map(v=>[v.id,{...v,next:v.next+B}])))}catch{if(x||h!==C)return;clearTimeout(i),++n<=4?i=setTimeout(a,200*2**(n-1)):f(new Map)}},a=()=>{l.untrack(()=>u())},o=m.events.on("changed",a);g.set(b,u),l.createEffect(()=>{u()});const M=setInterval(a,2e4);l.onCleanup(()=>{x=!0,o(),clearTimeout(i),clearInterval(M),g.delete(b),f(new Map),m.sync({window:r,active:""}).catch(()=>{})})}}),{get:(b,p)=>{var m;return(m=s()[b])==null?void 0:m.get(p)},refresh:(b,p)=>{var m;return(m=g.get(b))==null?void 0:m(p)}}}var ee=e.template('<svg aria-hidden=true viewBox="0 0 24 24"fill=none stroke=currentColor stroke-width=1.8 stroke-linejoin=round stroke-linecap=round><path>');const te={pr:"M5 8v12M14 5h1a4 4 0 0 1 4 4v7M14 2l-3 3 3 3M5 2a3 3 0 1 0 .01 6A3 3 0 0 0 5 2ZM5 16a3 3 0 1 0 .01 6A3 3 0 0 0 5 16ZM19 16a3 3 0 1 0 .01 6A3 3 0 0 0 19 16Z",external:"M14 3h7v7m0-7L10 14M10 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5",bad:"M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM8.5 8.5l7 7m0-7-7 7",ok:"M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM7.5 12l3 3 6-6",issues:"M6 4h12a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3h-7l-5 4v-4a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3ZM12 8v3m0 3h.01",running:"M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 6v6l4 2",unknown:"M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM8 12h8",spin:"M21.5 12A9.5 9.5 0 1 1 12 2.5",refresh:"M20 9a8.6 8.6 0 0 0-14.4-3L3 9m0-6v6h6m-5 6a8.6 8.6 0 0 0 14.4 3l2.6-3m0 6v-6h-6",close:"M6 6l12 12M6 18 18 6",up:"m6 15 6-6 6 6",down:"m6 9 6 6 6-6",spark:"M10 3c1 6 2 8 8 9-6 1-7 3-8 9-1-6-2-8-8-9 6-1 7-3 8-9ZM19 2v6m-3-3h6"};function A(t){return(()=>{var r=ee(),d=r.firstChild;return e.effect(c=>{var s=t.size??15,S=t.size??15,g=!!t.spin,y=te[t.name];return s!==c.e&&e.setAttribute(r,"width",c.e=s),S!==c.t&&e.setAttribute(r,"height",c.t=S),g!==c.a&&r.classList.toggle("prm-spin",c.a=g),y!==c.o&&e.setAttribute(d,"d",c.o=y),c},{e:void 0,t:void 0,a:void 0,o:void 0}),r})()}const ne={title:"PRs in this chat",name:"Title",state:"Status",refresh:"Refresh pull requests",open:"Open in browser",close:"Close",loading:"Refreshing…",prefix:"Refresh ",after:"in ",m:"m",s:"s",processing:"Agent is processing",agent:"Agent",unavailable:"Comment unavailable",stale:"Status unavailable · showing last known result",position:"PR Monitor: switch between composer and header",bad:"CI failed",issues:"Open issues",running:"CI running",unknown:"Unknown",ok:"All clear"},re={title:"PR этого чата",name:"Название",state:"Статус",refresh:"Обновить статусы PR",open:"Открыть в браузере",close:"Закрыть",loading:"Обновляю…",prefix:"Обновление ",after:"через ",m:"мин",s:"с",processing:"Агент обрабатывает",agent:"Агент",unavailable:"Комментарий недоступен",stale:"Нет связи · показан последний известный статус",position:"PR Monitor: переместить между полем ввода и шапкой",bad:"CI упал",issues:"Есть ишью",running:"CI идёт",unknown:"Нет данных",ok:"Всё чисто"};function O(t){return Q.map(r=>({state:r,count:t.rows.filter(d=>d.state===r).length})).filter(r=>r.count>0)}function D(t,r){return[`${t.rows.length} PR`,...O(t).map(d=>`${r[d.state]}: ${d.count}`),...t.rows.some(d=>d.stale)?[r.stale]:[]].join(" · ")}function J(t,r,d){const c=Math.max(1,Math.ceil((t.next-r)/1e3)),s=Math.floor(c/60);return(s?`${s} ${d.m} ${String(c%60).padStart(2,"0")}`:String(c))+` ${d.s}`}const ie=/^[\w.-]+\/[\w.-]+$/,oe=/^[1-9]\d*$/;function ae({scope:t,id:r}){if(ie.test(t)&&oe.test(r))return`https://github.com/${t}/pull/${r}`}var se=e.template("<span><strong>:</strong> "),le=e.template("<span class=prm-note role=status aria-atomic=true>"),de=e.template("<span class=prm-ref><span>"),ce=e.template('<a class=prm-ref target=_blank rel="noopener noreferrer"><span>'),pe=e.template("<span class=prm-prefix>"),ue=e.template('<div class="prm prm-dialog"role=dialog tabindex=-1><div class=prm-top><strong></strong><span class=prm-total></span><span role=timer class=prm-timer></span><button type=button></button><button type=button></button></div><div class=prm-scroll><table><thead><tr><th>PR</th><th></th><th></th></tr></thead><tbody></tbody></table></div><div role=tooltip class=prm-tooltip hidden>'),me=e.template("<tr><td></td><td><span class=prm-title dir=auto></span></td><td><span class=prm-state>");function V(){return[...document.querySelectorAll('form[data-component="composer"]')].find(t=>t.getClientRects().length&&t.getBoundingClientRect().width>0)}function he(t){const r=()=>t.row.note,d=()=>{const c=r();return(c==null?void 0:c.phase)==="ready"?c.text:""};return(()=>{var c=le();return e.insert(c,e.createComponent(l.Switch,{get children(){return[e.createComponent(l.Match,{get when(){var s;return((s=r())==null?void 0:s.phase)==="processing"},get children(){return[e.createComponent(A,{name:"spin",size:14,spin:!0}),e.memo(()=>t.labels.processing)]}}),e.createComponent(l.Match,{get when(){return d()},get children(){return[e.createComponent(A,{name:"spark",size:14}),(()=>{var s=se(),S=s.firstChild,g=S.firstChild;return S.nextSibling,e.insert(S,()=>t.labels.agent,g),e.insert(s,d,null),s})()]}}),e.createComponent(l.Match,{get when(){var s;return((s=r())==null?void 0:s.phase)==="unavailable"},get children(){return[e.createComponent(A,{name:"spark",size:14}),e.memo(()=>t.labels.unavailable)]}})]}})),e.effect(()=>{var s;return e.setAttribute(c,"data-phase",(s=r())==null?void 0:s.phase)}),c})()}function ge(t){if(t.instance==="github.com"&&t.number.startsWith("#"))return ae({scope:t.scope,id:t.number.slice(1)});if(t.url)try{const r=new URL(t.url);if(["https:","http:"].includes(r.protocol)&&!r.username&&!r.password)return r.href}catch{}}function fe(t){const r=()=>`${t.row.instance} · ${t.row.scope} · ${t.row.number}`,d=()=>`${t.labels.open}: ${r()}`;return e.createComponent(l.Show,{get when(){return ge(t.row)},get fallback(){return(()=>{var c=de(),s=c.firstChild;return e.insert(c,e.createComponent(A,{name:"pr",size:14}),s),e.insert(s,()=>t.row.number),e.effect(()=>e.setAttribute(c,"title",r())),c})()},children:c=>(()=>{var s=ce(),S=s.firstChild;return e.addEventListener(s,"click",g=>{g.preventDefault(),g.stopPropagation(),t.open(c())}),e.insert(S,()=>t.row.number),e.insert(s,e.createComponent(A,{name:"external",size:13}),null),e.effect(g=>{var y=c(),b=d(),p=d();return y!==g.e&&e.setAttribute(s,"href",g.e=y),b!==g.t&&e.setAttribute(s,"aria-label",g.t=b),p!==g.a&&e.setAttribute(s,"title",g.a=p),g},{e:void 0,t:void 0,a:void 0}),s})()})}function ve(t){let r,d;const[c,s]=l.createSignal(Date.now()),S=p=>t.chat.rows.find(m=>m.key===p),g=()=>{d.hidden=!0};function y(p){if(p.tabIndex!==0)return;const m=p.getBoundingClientRect(),h=r.getBoundingClientRect();d.textContent=p.textContent,d.style.maxWidth=`${Math.min(390,h.width-16)}px`,d.hidden=!1,d.style.left=`${Math.max(h.left+8,Math.min(m.left-10,h.right-d.offsetWidth-8))}px`;const x=m.top-d.offsetHeight-8;d.style.top=`${x>8?x:Math.min(m.bottom+8,innerHeight-d.offsetHeight-8)}px`}function b(){var w;const{element:p,kind:m}=t.anchor;if(!p.isConnected||!p.getClientRects().length)return t.close();const h=p.getBoundingClientRect(),x=(w=V())==null?void 0:w.getBoundingClientRect(),n=Math.min((x==null?void 0:x.width)??700,innerWidth-16),i=m==="tree"&&innerWidth-h.right>=n+18,f=m==="composer"||m==="tree"&&h.top>innerHeight/2,u=i?h.right+10:m==="header"?h.right-n:(x==null?void 0:x.left)??(innerWidth-n)/2,a=i?innerHeight:f?h.top:innerHeight-h.bottom;r.style.width=`${n}px`,r.style.left=`${Math.max(8,Math.min(innerWidth-n-8,u))}px`,r.style.maxHeight=`${Math.min(550,innerHeight-16,Math.max(130,a-16))}px`;const o=r.getBoundingClientRect().height,M=i?h.top-10:f?h.top-o-8:h.bottom+8;r.style.top=`${Math.max(8,Math.min(innerHeight-o-8,M))}px`;for(const C of r.querySelectorAll(".prm-title"))C.scrollHeight>C.clientHeight+1?C.tabIndex=0:C.removeAttribute("tabindex")}return l.createEffect(()=>{t.chat.rows.map(p=>p.title),queueMicrotask(()=>{r.isConnected&&b()})}),l.onMount(()=>{const p=new AbortController,m={capture:!0,signal:p.signal},h=new ResizeObserver(b);h.observe(r),h.observe(t.anchor.element);const x=V();x&&h.observe(x);const n=setInterval(()=>s(Date.now()),500);window.addEventListener("resize",b,m),document.addEventListener("keydown",i=>{i.key==="Escape"&&(i.preventDefault(),i.stopPropagation(),d.hidden?t.close(!0):g())},m),document.addEventListener("pointerdown",i=>{!r.contains(i.target)&&!t.anchor.element.contains(i.target)&&t.close()},m),document.addEventListener("scroll",i=>{g(),i.target instanceof Element&&i.target.contains(t.anchor.element)&&b()},m),b(),r.focus({preventScroll:!0}),l.onCleanup(()=>{h.disconnect(),p.abort(),clearInterval(n)})}),(()=>{var p=ue(),m=p.firstChild,h=m.firstChild,x=h.nextSibling,n=x.nextSibling,i=n.nextSibling,f=i.nextSibling,u=m.nextSibling,a=u.firstChild,o=a.firstChild,M=o.firstChild,w=M.firstChild,C=w.nextSibling,k=C.nextSibling,z=o.nextSibling,H=u.nextSibling,L=r;typeof L=="function"?e.use(L,p):r=p,e.insert(m,e.createComponent(A,{name:"pr"}),h),e.insert(h,()=>t.anchor.title||t.labels.title),e.insert(x,()=>t.chat.rows.length),e.insert(n,e.createComponent(l.Show,{get when(){return!t.chat.refreshing},get fallback(){return t.labels.loading},get children(){return[(()=>{var v=pe();return e.insert(v,()=>t.labels.prefix),v})(),e.memo(()=>t.labels.after),e.memo(()=>J(t.chat,c(),t.labels))]}})),e.addEventListener(i,"click",t.refresh,!0),e.insert(i,e.createComponent(A,{name:"refresh",get spin(){return t.chat.refreshing}})),f.$$click=()=>t.close(!0),e.insert(f,e.createComponent(A,{name:"close",size:17})),e.insert(C,()=>t.labels.name),e.insert(k,()=>t.labels.state),e.insert(z,e.createComponent(l.For,{get each(){return t.chat.rows.map(v=>v.key)},children:v=>{const _=()=>S(v);return(()=>{var P=me(),q=P.firstChild,T=q.nextSibling,R=T.firstChild,j=T.nextSibling,I=j.firstChild;return e.insert(q,e.createComponent(fe,{get row(){return _()},get labels(){return t.labels},get open(){return t.open}})),R.$$click=$=>{"pointerType"in $&&$.pointerType==="touch"&&!d.hidden?g():y($.currentTarget)},R.addEventListener("blur",g),R.addEventListener("focus",$=>{$.currentTarget.matches(":focus-visible")&&y($.currentTarget)}),R.$$pointerout=$=>{$.pointerType==="mouse"&&g()},R.$$pointerover=$=>{$.pointerType==="mouse"&&y($.currentTarget)},e.insert(R,()=>_().title),e.insert(T,e.createComponent(he,{get row(){return _()},get labels(){return t.labels}}),null),e.insert(I,e.createComponent(A,{get name(){return _().state}}),null),e.insert(I,()=>t.labels[_().state],null),e.insert(I,()=>_().stale?" ⚠":"",null),e.effect($=>{var U=_().state,N=_().state,F=_().stale?t.labels.stale:void 0;return U!==$.e&&e.setAttribute(P,"data-state",$.e=U),N!==$.t&&e.setAttribute(I,"data-tone",$.t=N),F!==$.a&&e.setAttribute(I,"title",$.a=F),$},{e:void 0,t:void 0,a:void 0}),P})()}}));var B=d;return typeof B=="function"?e.use(B,H):d=H,e.effect(v=>{var _=t.anchor.title||t.labels.title,P=t.chat.refreshing,q=t.labels.refresh,T=t.labels.refresh,R=t.chat.refreshing,j=t.labels.close,I=t.labels.close;return _!==v.e&&e.setAttribute(p,"aria-label",v.e=_),P!==v.t&&e.setAttribute(p,"aria-busy",v.t=P),q!==v.a&&e.setAttribute(i,"aria-label",v.a=q),T!==v.o&&e.setAttribute(i,"title",v.o=T),R!==v.i&&(i.disabled=v.i=R),j!==v.n&&e.setAttribute(f,"aria-label",v.n=j),I!==v.s&&e.setAttribute(f,"title",v.s=I),v},{e:void 0,t:void 0,a:void 0,o:void 0,i:void 0,n:void 0,s:void 0}),p})()}e.delegateEvents(["click","pointerover","pointerout"]);const be=`.prm {
  --prm-bg: var(--v2-background-bg-base, light-dark(#fff, #242425));
  --prm-fg: var(--v2-text-text-base, light-dark(#252529, #f3f3f3));
  --prm-mid: var(--v2-text-text-muted, light-dark(#68686d, #b3b3b8));
  --prm-line: var(--v2-border-border-muted, #8884);
  --prm-hover: var(--v2-overlay-simple-overlay-hover, #8882);
  --prm-agent: light-dark(#694bc2, #b9a7ff);
  font-variant-numeric: tabular-nums;
  -webkit-app-region: no-drag;
}
.prm svg { flex: none; }
.prm [data-tone], .prm[data-tone] { --tone: var(--prm-mid); color: var(--tone); }
.prm [data-tone="bad"], .prm[data-tone="bad"] { --tone: var(--v2-state-fg-danger, light-dark(#c43239, #ff8785)); }
.prm [data-tone="issues"], .prm[data-tone="issues"] { --tone: light-dark(#9e5e00, #ebbc69); }
.prm [data-tone="ok"], .prm[data-tone="ok"] { --tone: var(--v2-state-fg-success, light-dark(#177349, #63d89c)); }
.prm-header, .prm-metrics, .prm-metrics > span, .prm-top, .prm-state, .prm-ref, .prm-top button {
  display: flex;
  align-items: center;
  gap: 5px;
}
button[data-slot="session-plugin-pill"]:has(> .prm-pill) > :not(.prm-pill) { display: none; }
.prm-header, button[data-slot="session-plugin-pill"]:has(> .prm-pill) {
  height: 28px;
  min-width: 0;
  padding: 0 9px;
  background: var(--v2-background-bg-raised, #8881);
  border: 1px solid var(--v2-border-border-muted, #8884);
  border-radius: 9px;
  cursor: pointer;
  color: var(--v2-text-text-base, CanvasText);
}
.prm-header:is(:hover, [aria-expanded=true]), button[data-slot]:has(> .prm-pill):is(:hover, [aria-expanded=true]) {
  background: var(--v2-overlay-simple-overlay-hover, #8882);
}
.prm-pill { display: block; min-width: 0; overflow-x: auto; scrollbar-width: none; }
.prm-metrics { font-size: 12px; line-height: 16px; font-weight: 530; gap: 7px; white-space: nowrap; }
.prm-metrics > span { gap: 3px; }
.prm-metrics > svg { color: var(--prm-mid); }
.prm-divider { height: 13px; border-left: 1px solid var(--prm-line); }
.ocft-extras button.prm-badge {
  display: inline-flex;
  align-items: center;
  flex: none;
  padding-inline: 5px;
  height: 24px;
  gap: 3px;
  font-size: 11px;
  font-weight: 550;
  color: var(--tone);
  border-radius: 6px;
}
.prm-badge:is(:hover, [aria-expanded=true]) { background: color-mix(in srgb, currentColor 12%, transparent); }
.prm-dialog {
  position: fixed;
  z-index: 1100;
  box-sizing: border-box;
  container: prm / inline-size;
  display: flex;
  flex-direction: column;
  min-width: 0;
  background: var(--prm-bg);
  color: var(--prm-fg);
  font-size: 12.5px;
  line-height: 1.45;
  box-shadow: 0 14px 40px #0002, 0 3px 8px #0001;
  border: 1px solid var(--prm-line);
  border-radius: 14px;
  outline: none;
  overflow: hidden;
  pointer-events: auto;
  user-select: text;
}
.prm-dialog * { box-sizing: border-box; }
.prm-top { flex: none; height: 48px; padding: 0 10px 0 18px; gap: 8px; border-bottom: 1px solid var(--prm-line); }
.prm-top > svg, span.prm-ref > svg { color: var(--prm-mid); }
.prm-top strong, .prm-ref span { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.prm-dialog a.prm-ref {
  width: fit-content;
  max-width: 100%;
  min-height: 24px;
  margin-block: -3px;
  gap: 4px;
  border-radius: 3px;
  color: light-dark(#245abb, #91baff);
  font-weight: 540;
  cursor: pointer;
  text-decoration: none;
}
.prm-ref:is(:hover, :focus-visible) span { text-decoration: underline; text-underline-offset: 2px; }
.prm-ref:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
.prm-top strong { font-size: 13.5px; letter-spacing: -.02em; font-weight: 590; }
.prm-total { padding: 1px 5px; border-radius: 5px; background: var(--prm-hover); font-size: 11px; }
.prm-timer { margin-inline-start: auto; white-space: nowrap; color: var(--prm-mid); font-size: 11.5px; }
.prm-top button {
  width: 27px;
  height: 27px;
  padding: 0;
  border: 0;
  flex: none;
  justify-content: center;
  border-radius: 6px;
  color: var(--prm-mid);
  background: transparent;
  cursor: pointer;
}
.prm-top button + button { margin-left: -5px; }
.prm-top button:hover { background: var(--prm-hover); color: var(--prm-fg); }
.prm-top button:disabled, .prm-dialog[aria-busy=true] .prm-timer { color: light-dark(#315fc6, #8eb7ff); cursor: progress; }
.prm-spin { animation: prm-spin .95s linear infinite; }
@keyframes prm-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .prm-spin { animation: none; } }
.prm-scroll { min-height: 0; overflow: auto; padding: 0 8px 7px; overscroll-behavior: contain; }
.prm-dialog table { width: 100%; text-align: start; table-layout: fixed; border-collapse: separate; border-spacing: 0; }
.prm-dialog th {
  position: sticky;
  top: 0;
  background: var(--prm-bg);
  height: 35px;
  font-size: 11.5px;
  font-weight: 480;
  text-align: start;
  padding: 4px 0 0;
  color: var(--prm-mid);
  z-index: 1;
}
.prm-dialog th:first-child { width: 96px; }
.prm-dialog th:last-child { width: 113px; }
.prm-dialog td { padding: 9px 0; vertical-align: top; }
.prm-dialog :is(th,td):first-child { padding-inline: 10px 5px; }
.prm-dialog td:nth-child(2) { padding-inline-end: 18px; }
.prm-title { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; overflow-wrap: anywhere; }
.prm-title[tabindex] { cursor: help; }
.prm-tooltip {
  position: fixed;
  z-index: 2;
  width: max-content;
  pointer-events: none;
  overflow-wrap: anywhere;
  background: var(--prm-bg);
  padding: 9px 12px;
  border: 1px solid var(--prm-line);
  border-radius: 9px;
  box-shadow: 0 5px 24px #0003;
}
.prm-state { white-space: nowrap; font-size: 12px; font-weight: 500; }
.prm-note { display: flex; align-items: flex-start; gap: 5px; margin-top: 5px; font-size: 12px; overflow-wrap: anywhere; color: var(--prm-mid); }
.prm-note:empty { display: none; }
.prm-note svg { margin-top: 2px; }
.prm-note strong { font-weight: 550; }
.prm-note[data-phase="processing"], .prm-note strong, .prm-note svg { color: var(--prm-agent); }
@container prm (width < 460px) {
  .prm-top { height: 44px; padding: 0 8px 0 12px; gap: 6px; }
  .prm-prefix { display: none; }
  .prm-timer { font-size: 11px; }
  .prm-timer::first-letter { text-transform: uppercase; }
  .prm-dialog th:first-child { width: 84px; }
}
@container prm (width < 415px) {
  .prm-scroll { padding: 0 13px 2px; }
  .prm-dialog thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  .prm-dialog table, .prm-dialog tbody { display: block; }
  .prm-dialog tbody tr { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 5px 8px; padding: 10px 0; }
  .prm-dialog tbody tr + tr { border-top: 1px solid var(--prm-line); }
  .prm-dialog td, .prm-dialog td:first-child { padding: 0; }
  .prm-dialog td:nth-child(2) { grid-area: 2/1/3/3; padding: 0; }
  .prm-state { font-size: 11.5px; }
}
`;var xe=e.template('<span class="prm prm-metrics"> PR<span class=prm-divider>'),we=e.template("<span>"),ye=e.template('<button type=button class="prm prm-badge"aria-haspopup=dialog>'),Ce=e.template('<button type=button class="prm prm-header"aria-haspopup=dialog>');const ke=E.Registry.define("opencode-desktop-projects-sidebar.chat-badges.v1"),$e='button[data-slot="session-plugin-pill"][aria-label^="PR Monitor · "]',Z=()=>[...document.querySelectorAll($e)].find(t=>t.getClientRects().length),Me=E.Plugin.define({stores:{position:E.Store.global(K.Schema.Struct({header:K.Schema.Boolean}),{header:!1})},setup(t){t.add(E.Style,be);const r=()=>t.locale.locale().startsWith("ru")?re:ne,d=Y(t),c=()=>t.stores.position.value.header,[s,S]=l.createSignal(),g=()=>{const n=s();return n&&d.get(n.server,n.sessionID)},y=(n=!1)=>{const i=s();S(void 0),n&&(i==null||i.element.focus({preventScroll:!0}))};function b(n){var i;if(((i=s())==null?void 0:i.element)===n.element)return y(!0);S(n)}const p=l.createMemo(()=>{var n;return(n=t.sessions.current())==null?void 0:n.key});l.createEffect(l.on(p,()=>y(),{defer:!0})),l.createEffect(()=>{s()&&!g()&&y()}),t.add(E.Command,()=>({id:"position",title:r().position,run(){y(),t.stores.position.set({header:!c()})}}));function m(n){return(()=>{var i=xe(),f=i.firstChild;return f.nextSibling,e.insert(i,e.createComponent(A,{name:"pr",size:14}),f),e.insert(i,()=>n.chat.rows.length,f),e.insert(i,e.createComponent(l.For,{get each(){return O(n.chat)},children:u=>(()=>{var a=we();return e.insert(a,e.createComponent(A,{get name(){return u.state},size:14}),null),e.insert(a,()=>u.count,null),e.effect(o=>{var M=u.state,w=r()[u.state];return M!==o.e&&e.setAttribute(a,"data-tone",o.e=M),w!==o.t&&e.setAttribute(a,"title",o.t=w),o},{e:void 0,t:void 0}),a})()}),null),e.insert(i,e.createComponent(A,{size:12,get name(){return e.memo(()=>!!n.chat.refreshing)()?"spin":c()!==n.expanded?"down":"up"},get spin(){return n.chat.refreshing}}),null),i})()}t.add(ke,{Badge:E.bindPlugin(n=>{const i=()=>d.get(n.server,n.sessionID),f=()=>{var u,a,o;return((u=s())==null?void 0:u.kind)==="tree"&&((a=s())==null?void 0:a.sessionID)===n.sessionID&&((o=s())==null?void 0:o.server)===n.server};return l.onCleanup(()=>{f()&&y()}),e.createComponent(l.Show,{get when(){return i()},children:u=>(()=>{var a=ye();return a.$$click=o=>{o.stopPropagation(),b({kind:"tree",element:o.currentTarget,server:n.server,sessionID:n.sessionID,title:n.title})},e.insert(a,e.createComponent(A,{name:"pr",size:14}),null),e.insert(a,(()=>{var o=e.memo(()=>u().rows.length>1);return()=>o()?u().rows.length:""})(),null),e.effect(o=>{var z;var M=D(u(),r()),w=`${n.title} · ${D(u(),r())}`,C=f(),k=(z=O(u())[0])==null?void 0:z.state;return M!==o.e&&e.setAttribute(a,"title",o.e=M),w!==o.t&&e.setAttribute(a,"aria-label",o.t=w),C!==o.a&&e.setAttribute(a,"aria-expanded",o.a=C),k!==o.o&&e.setAttribute(a,"data-tone",o.o=k),o},{e:void 0,t:void 0,a:void 0,o:void 0}),a})()})})}),t.add(E.Slot,{at:"session.header",render(n){const i=()=>n.active&&c()&&d.get(n.session.server.id,n.session.id),f=()=>{var u;return((u=s())==null?void 0:u.kind)==="header"};return e.createComponent(l.Show,{get when(){return i()},children:u=>(()=>{var a=Ce();return a.$$click=o=>b({kind:"header",element:o.currentTarget,server:n.session.server.id,sessionID:n.session.id}),e.insert(a,e.createComponent(l.Show,{get when(){return!n.compact},get fallback(){return[e.createComponent(A,{name:"pr"}),e.memo(()=>u().rows.length)]},get children(){return e.createComponent(m,{get chat(){return u()},get expanded(){return f()}})}})),e.effect(o=>{var M=D(u(),r()),w=D(u(),r()),C=f();return M!==o.e&&e.setAttribute(a,"aria-label",o.e=M),w!==o.t&&e.setAttribute(a,"title",o.t=w),C!==o.a&&e.setAttribute(a,"aria-expanded",o.a=C),o},{e:void 0,t:void 0,a:void 0}),a})()})}}),t.add(E.ComposerPill,{id:"reviews",show({session:n}){if(c())return;const i=d.get(n.server.id,n.id);if(!i)return;const f=D(i,r());return{label:f,title:`PR Monitor · ${f}`,run(){const u=Z();u&&b({kind:"composer",element:u,server:n.server.id,sessionID:n.id})}}}});const h=l.createMemo(()=>{const n=t.sessions.current();return n&&!c()?d.get(n.server.id,n.id):void 0}),x=l.createMemo(()=>h()&&p());l.createEffect(l.on(x,n=>{if(!n)return;const[i,f]=l.createSignal(Z()),u=new MutationObserver(()=>{var a,o;(!((a=i())!=null&&a.isConnected)||!((o=i())!=null&&o.getClientRects().length))&&f(Z())});u.observe(document.body,{childList:!0,subtree:!0}),l.onCleanup(()=>u.disconnect()),l.createEffect(()=>{const a=i();if(!a)return;const o=document.createElement("span");o.className="prm-pill",a.append(o),a.setAttribute("aria-haspopup","dialog");const M=()=>{var k;return((k=s())==null?void 0:k.element)===a};l.createEffect(()=>a.setAttribute("aria-expanded",String(M()))),e.insert(o,e.createComponent(l.Show,{get when(){return h()},children:k=>e.createComponent(m,{get chat(){return k()},get expanded(){return M()}})}));const w=()=>{const k=h();if(!k)return;const z=r();a.title=`${D(k,z)} · ${k.refreshing?z.loading:z.prefix+z.after+J(k,Date.now(),z)}`};l.createEffect(w);const C=setInterval(w,1e3);l.onCleanup(()=>{clearInterval(C),o.remove(),a.removeAttribute("aria-expanded"),a.removeAttribute("aria-haspopup"),a.removeAttribute("title"),M()&&y()})})})),t.add(E.Slot,{at:"window.bottom",render:()=>e.createComponent(l.Show,{get when(){return s()},keyed:!0,children:n=>e.createComponent(e.Portal,{get children(){return e.createComponent(l.Show,{get when(){return g()},children:i=>e.createComponent(ve,{anchor:n,get chat(){return i()},get labels(){return r()},close:y,open:f=>t.system.openExternal(f),refresh:()=>d.refresh(n.server,n.sessionID)})})}})})})}});e.delegateEvents(["click"]);exports.default=Me;
