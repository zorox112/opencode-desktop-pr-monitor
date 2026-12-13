"use strict";Object.defineProperties(exports,{__esModule:{value:!0},[Symbol.toStringTag]:{value:"Module"}});const e=require("solid-js/web"),I=require("@opencode/plugin/gui"),J=require("effect"),s=require("solid-js"),Y=require("@opencode/plugin/rpc"),ee=["bad","issues","running","unknown","ok"],W={type:"string",maxLength:256},te=Y.Rpc.define({id:"opencode-desktop-pr-monitor",methods:{sync:{input:{type:"object",properties:{window:W,active:W,refresh:W,language:W},required:["window","active"],additionalProperties:!1},output:{type:"object",properties:{now:{type:"number"},chats:{type:"array",items:{type:"object"}}},required:["now","chats"],additionalProperties:!1}}},events:{changed:{schema:{type:"object",properties:{},additionalProperties:!1}}}});function ne(t){const o=crypto.randomUUID(),[l,m]=s.createSignal(!document.hidden),[c,A]=s.createSignal({}),$=new Map,M=()=>m(!document.hidden);return document.addEventListener("visibilitychange",M),s.onCleanup(()=>document.removeEventListener("visibilitychange",M)),s.createEffect(()=>{for(const y of t.servers.list()){const p=t.servers.get(y);if(!(p!=null&&p.connected))continue;const u=p.client.rpc(te);let h=0,v=!1,n=0,r;const g=b=>A(w=>({...w,[y]:b})),d=async b=>{const w=++h,C=t.sessions.current(),_=l()&&(C==null?void 0:C.server.id)===y?C.id:"",j=t.locale.locale().startsWith("ru")?"ru":"en";try{const q=await u.sync({window:o,active:_,language:j,...b&&{refresh:b}});if(v||h!==w)return;n=0,clearTimeout(r);const Z=Date.now()-q.now;g(new Map(q.chats.map(f=>[f.id,{...f,next:f.next+Z}])))}catch{if(v||h!==w)return;clearTimeout(r),++n<=4?r=setTimeout(a,200*2**(n-1)):g(new Map)}},a=()=>{s.untrack(()=>d())},i=u.events.on("changed",a);$.set(y,d),s.createEffect(()=>{d()});const k=setInterval(a,2e4);s.onCleanup(()=>{v=!0,i(),clearTimeout(r),clearInterval(k),$.delete(y),g(new Map),u.sync({window:o,active:""}).catch(()=>{})})}}),{get:(y,p)=>{var u;return(u=c()[y])==null?void 0:u.get(p)},refresh:(y,p)=>{var u;return(u=$.get(y))==null?void 0:u(p)}}}var re=e.template('<svg aria-hidden=true viewBox="0 0 24 24"fill=none stroke=currentColor stroke-width=1.8 stroke-linejoin=round stroke-linecap=round><path>');const ie={pr:"M5 8v12M14 5h1a4 4 0 0 1 4 4v7M14 2l-3 3 3 3M5 2a3 3 0 1 0 .01 6A3 3 0 0 0 5 2ZM5 16a3 3 0 1 0 .01 6A3 3 0 0 0 5 16ZM19 16a3 3 0 1 0 .01 6A3 3 0 0 0 19 16Z",bad:"M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM8.5 8.5l7 7m0-7-7 7",ok:"M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM7.5 12l3 3 6-6",issues:"M6 4h12a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3h-7l-5 4v-4a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3ZM12 8v3m0 3h.01",running:"M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 6v6l4 2",unknown:"M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM8 12h8",spin:"M21.5 12A9.5 9.5 0 1 1 12 2.5",refresh:"M20 9a8.6 8.6 0 0 0-14.4-3L3 9m0-6v6h6m-5 6a8.6 8.6 0 0 0 14.4 3l2.6-3m0 6v-6h-6",close:"M6 6l12 12M6 18 18 6",up:"m6 15 6-6 6 6",down:"m6 9 6 6 6-6",spark:"M10 3c1 6 2 8 8 9-6 1-7 3-8 9-1-6-2-8-8-9 6-1 7-3 8-9ZM19 2v6m-3-3h6"};function z(t){return(()=>{var o=re(),l=o.firstChild;return e.effect(m=>{var c=t.size??15,A=t.size??15,$=!!t.spin,M=ie[t.name];return c!==m.e&&e.setAttribute(o,"width",m.e=c),A!==m.t&&e.setAttribute(o,"height",m.t=A),$!==m.a&&o.classList.toggle("prm-spin",m.a=$),M!==m.o&&e.setAttribute(l,"d",m.o=M),m},{e:void 0,t:void 0,a:void 0,o:void 0}),o})()}const oe={title:"PRs in this chat",name:"Title",state:"Status",refresh:"Refresh pull requests",close:"Close",loading:"Refreshing…",prefix:"Refresh ",after:"in ",m:"m",s:"s",processing:"Agent is processing",agent:"Agent",unavailable:"Comment unavailable",stale:"Status unavailable · showing last known result",position:"PR Monitor: switch between composer and header",bad:"CI failed",issues:"Open issues",running:"CI running",unknown:"Unknown",ok:"All clear"},ae={title:"PR этого чата",name:"Название",state:"Статус",refresh:"Обновить статусы PR",close:"Закрыть",loading:"Обновляю…",prefix:"Обновление ",after:"через ",m:"мин",s:"с",processing:"Агент обрабатывает",agent:"Агент",unavailable:"Комментарий недоступен",stale:"Нет связи · показан последний известный статус",position:"PR Monitor: переместить между полем ввода и шапкой",bad:"CI упал",issues:"Есть ишью",running:"CI идёт",unknown:"Нет данных",ok:"Всё чисто"};function N(t){return ee.map(o=>({state:o,count:t.rows.filter(l=>l.state===o).length})).filter(o=>o.count>0)}function D(t,o){return[`${t.rows.length} PR`,...N(t).map(l=>`${o[l.state]}: ${l.count}`),...t.rows.some(l=>l.stale)?[o.stale]:[]].join(" · ")}function Q(t,o,l){const m=Math.max(1,Math.ceil((t.next-o)/1e3)),c=Math.floor(m/60);return(c?`${c} ${l.m} ${String(m%60).padStart(2,"0")}`:String(m))+` ${l.s}`}var se=e.template("<span><strong>:</strong> "),le=e.template("<span class=prm-note role=status aria-atomic=true>"),de=e.template("<span class=prm-prefix>"),ce=e.template('<div class="prm prm-dialog"role=dialog tabindex=-1><div class=prm-top><strong></strong><span class=prm-total></span><span role=timer class=prm-timer></span><button type=button></button><button type=button></button></div><div class=prm-scroll><table><thead><tr><th>PR</th><th></th><th></th></tr></thead><tbody></tbody></table></div><div role=tooltip class=prm-tooltip hidden>'),pe=e.template("<tr><td><span class=prm-ref><span></span></span></td><td><span class=prm-title dir=auto></span></td><td><span class=prm-state>");function G(){return[...document.querySelectorAll('form[data-component="composer"]')].find(t=>t.getClientRects().length&&t.getBoundingClientRect().width>0)}function me(t){const o=()=>t.row.note,l=()=>{const m=o();return(m==null?void 0:m.phase)==="ready"?m.text:""};return(()=>{var m=le();return e.insert(m,e.createComponent(s.Switch,{get children(){return[e.createComponent(s.Match,{get when(){var c;return((c=o())==null?void 0:c.phase)==="processing"},get children(){return[e.createComponent(z,{name:"spin",size:14,spin:!0}),e.memo(()=>t.labels.processing)]}}),e.createComponent(s.Match,{get when(){return l()},get children(){return[e.createComponent(z,{name:"spark",size:14}),(()=>{var c=se(),A=c.firstChild,$=A.firstChild;return A.nextSibling,e.insert(A,()=>t.labels.agent,$),e.insert(c,l,null),c})()]}}),e.createComponent(s.Match,{get when(){var c;return((c=o())==null?void 0:c.phase)==="unavailable"},get children(){return[e.createComponent(z,{name:"spark",size:14}),e.memo(()=>t.labels.unavailable)]}})]}})),e.effect(()=>{var c;return e.setAttribute(m,"data-phase",(c=o())==null?void 0:c.phase)}),m})()}function ue(t){let o,l;const[m,c]=s.createSignal(Date.now()),A=p=>t.chat.rows.find(u=>u.key===p),$=()=>{l.hidden=!0};function M(p){if(p.tabIndex!==0)return;const u=p.getBoundingClientRect(),h=o.getBoundingClientRect();l.textContent=p.textContent,l.style.maxWidth=`${Math.min(390,h.width-16)}px`,l.hidden=!1,l.style.left=`${Math.max(h.left+8,Math.min(u.left-10,h.right-l.offsetWidth-8))}px`;const v=u.top-l.offsetHeight-8;l.style.top=`${v>8?v:Math.min(u.bottom+8,innerHeight-l.offsetHeight-8)}px`}function y(){var b;const{element:p,kind:u}=t.anchor;if(!p.isConnected||!p.getClientRects().length)return t.close();const h=p.getBoundingClientRect(),v=(b=G())==null?void 0:b.getBoundingClientRect(),n=Math.min((v==null?void 0:v.width)??700,innerWidth-16),r=u==="tree"&&innerWidth-h.right>=n+18,g=u==="composer"||u==="tree"&&h.top>innerHeight/2,d=r?h.right+10:u==="header"?h.right-n:(v==null?void 0:v.left)??(innerWidth-n)/2,a=r?innerHeight:g?h.top:innerHeight-h.bottom;o.style.width=`${n}px`,o.style.left=`${Math.max(8,Math.min(innerWidth-n-8,d))}px`,o.style.maxHeight=`${Math.min(550,innerHeight-16,Math.max(130,a-16))}px`;const i=o.getBoundingClientRect().height,k=r?h.top-10:g?h.top-i-8:h.bottom+8;o.style.top=`${Math.max(8,Math.min(innerHeight-i-8,k))}px`;for(const w of o.querySelectorAll(".prm-title"))w.scrollHeight>w.clientHeight+1?w.tabIndex=0:w.removeAttribute("tabindex")}return s.createEffect(()=>{t.chat.rows.map(p=>p.title),queueMicrotask(()=>{o.isConnected&&y()})}),s.onMount(()=>{const p=new AbortController,u={capture:!0,signal:p.signal},h=new ResizeObserver(y);h.observe(o),h.observe(t.anchor.element);const v=G();v&&h.observe(v);const n=setInterval(()=>c(Date.now()),500);window.addEventListener("resize",y,u),document.addEventListener("keydown",r=>{r.key==="Escape"&&(r.preventDefault(),r.stopPropagation(),l.hidden?t.close(!0):$())},u),document.addEventListener("pointerdown",r=>{!o.contains(r.target)&&!t.anchor.element.contains(r.target)&&t.close()},u),document.addEventListener("scroll",r=>{$(),r.target instanceof Element&&r.target.contains(t.anchor.element)&&y()},u),y(),o.focus({preventScroll:!0}),s.onCleanup(()=>{h.disconnect(),p.abort(),clearInterval(n)})}),(()=>{var p=ce(),u=p.firstChild,h=u.firstChild,v=h.nextSibling,n=v.nextSibling,r=n.nextSibling,g=r.nextSibling,d=u.nextSibling,a=d.firstChild,i=a.firstChild,k=i.firstChild,b=k.firstChild,w=b.nextSibling,C=w.nextSibling,_=i.nextSibling,j=d.nextSibling,q=o;typeof q=="function"?e.use(q,p):o=p,e.insert(u,e.createComponent(z,{name:"pr"}),h),e.insert(h,()=>t.anchor.title||t.labels.title),e.insert(v,()=>t.chat.rows.length),e.insert(n,e.createComponent(s.Show,{get when(){return!t.chat.refreshing},get fallback(){return t.labels.loading},get children(){return[(()=>{var f=de();return e.insert(f,()=>t.labels.prefix),f})(),e.memo(()=>t.labels.after),e.memo(()=>Q(t.chat,m(),t.labels))]}})),e.addEventListener(r,"click",t.refresh,!0),e.insert(r,e.createComponent(z,{name:"refresh",get spin(){return t.chat.refreshing}})),g.$$click=()=>t.close(!0),e.insert(g,e.createComponent(z,{name:"close",size:17})),e.insert(w,()=>t.labels.name),e.insert(C,()=>t.labels.state),e.insert(_,e.createComponent(s.For,{get each(){return t.chat.rows.map(f=>f.key)},children:f=>{const S=()=>A(f);return(()=>{var E=pe(),L=E.firstChild,P=L.firstChild,H=P.firstChild,T=L.nextSibling,R=T.firstChild,X=T.nextSibling,B=X.firstChild;return e.insert(P,e.createComponent(z,{name:"pr",size:14}),H),e.insert(H,()=>S().number),R.$$click=x=>{"pointerType"in x&&x.pointerType==="touch"&&!l.hidden?$():M(x.currentTarget)},R.addEventListener("blur",$),R.addEventListener("focus",x=>{x.currentTarget.matches(":focus-visible")&&M(x.currentTarget)}),R.$$pointerout=x=>{x.pointerType==="mouse"&&$()},R.$$pointerover=x=>{x.pointerType==="mouse"&&M(x.currentTarget)},e.insert(R,()=>S().title),e.insert(T,e.createComponent(me,{get row(){return S()},get labels(){return t.labels}}),null),e.insert(B,e.createComponent(z,{get name(){return S().state}}),null),e.insert(B,()=>t.labels[S().state],null),e.insert(B,()=>S().stale?" ⚠":"",null),e.effect(x=>{var U=S().state,F=`${S().instance} · ${S().scope} · ${S().number}`,K=S().state,V=S().stale?t.labels.stale:void 0;return U!==x.e&&e.setAttribute(E,"data-state",x.e=U),F!==x.t&&e.setAttribute(P,"title",x.t=F),K!==x.a&&e.setAttribute(B,"data-tone",x.a=K),V!==x.o&&e.setAttribute(B,"title",x.o=V),x},{e:void 0,t:void 0,a:void 0,o:void 0}),E})()}}));var Z=l;return typeof Z=="function"?e.use(Z,j):l=j,e.effect(f=>{var S=t.anchor.title||t.labels.title,E=t.chat.refreshing,L=t.labels.refresh,P=t.labels.refresh,H=t.chat.refreshing,T=t.labels.close,R=t.labels.close;return S!==f.e&&e.setAttribute(p,"aria-label",f.e=S),E!==f.t&&e.setAttribute(p,"aria-busy",f.t=E),L!==f.a&&e.setAttribute(r,"aria-label",f.a=L),P!==f.o&&e.setAttribute(r,"title",f.o=P),H!==f.i&&(r.disabled=f.i=H),T!==f.n&&e.setAttribute(g,"aria-label",f.n=T),R!==f.s&&e.setAttribute(g,"title",f.s=R),f},{e:void 0,t:void 0,a:void 0,o:void 0,i:void 0,n:void 0,s:void 0}),p})()}e.delegateEvents(["click","pointerover","pointerout"]);const he=`.prm {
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
.prm-top > svg, .prm-ref > svg { color: var(--prm-mid); }
.prm-top strong, .prm-ref span { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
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
`;var ge=e.template('<span class="prm prm-metrics"> PR<span class=prm-divider>'),fe=e.template("<span>"),ve=e.template('<button type=button class="prm prm-badge"aria-haspopup=dialog>'),be=e.template('<button type=button class="prm prm-header"aria-haspopup=dialog>');const xe=I.Registry.define("opencode-desktop-projects-sidebar.chat-badges.v1"),we='button[data-slot="session-plugin-pill"][aria-label^="PR Monitor · "]',O=()=>[...document.querySelectorAll(we)].find(t=>t.getClientRects().length),ye=I.Plugin.define({stores:{position:I.Store.global(J.Schema.Struct({header:J.Schema.Boolean}),{header:!1})},setup(t){t.add(I.Style,he);const o=()=>t.locale.locale().startsWith("ru")?ae:oe,l=ne(t),m=()=>t.stores.position.value.header,[c,A]=s.createSignal(),$=()=>{const n=c();return n&&l.get(n.server,n.sessionID)},M=(n=!1)=>{const r=c();A(void 0),n&&(r==null||r.element.focus({preventScroll:!0}))};function y(n){var r;if(((r=c())==null?void 0:r.element)===n.element)return M(!0);A(n)}const p=s.createMemo(()=>{var n;return(n=t.sessions.current())==null?void 0:n.key});s.createEffect(s.on(p,()=>M(),{defer:!0})),s.createEffect(()=>{c()&&!$()&&M()}),t.add(I.Command,()=>({id:"position",title:o().position,run(){M(),t.stores.position.set({header:!m()})}}));function u(n){return(()=>{var r=ge(),g=r.firstChild;return g.nextSibling,e.insert(r,e.createComponent(z,{name:"pr",size:14}),g),e.insert(r,()=>n.chat.rows.length,g),e.insert(r,e.createComponent(s.For,{get each(){return N(n.chat)},children:d=>(()=>{var a=fe();return e.insert(a,e.createComponent(z,{get name(){return d.state},size:14}),null),e.insert(a,()=>d.count,null),e.effect(i=>{var k=d.state,b=o()[d.state];return k!==i.e&&e.setAttribute(a,"data-tone",i.e=k),b!==i.t&&e.setAttribute(a,"title",i.t=b),i},{e:void 0,t:void 0}),a})()}),null),e.insert(r,e.createComponent(z,{size:12,get name(){return e.memo(()=>!!n.chat.refreshing)()?"spin":m()!==n.expanded?"down":"up"},get spin(){return n.chat.refreshing}}),null),r})()}t.add(xe,{Badge:I.bindPlugin(n=>{const r=()=>l.get(n.server,n.sessionID),g=()=>{var d,a,i;return((d=c())==null?void 0:d.kind)==="tree"&&((a=c())==null?void 0:a.sessionID)===n.sessionID&&((i=c())==null?void 0:i.server)===n.server};return s.onCleanup(()=>{g()&&M()}),e.createComponent(s.Show,{get when(){return r()},children:d=>(()=>{var a=ve();return a.$$click=i=>{i.stopPropagation(),y({kind:"tree",element:i.currentTarget,server:n.server,sessionID:n.sessionID,title:n.title})},e.insert(a,e.createComponent(z,{name:"pr",size:14}),null),e.insert(a,(()=>{var i=e.memo(()=>d().rows.length>1);return()=>i()?d().rows.length:""})(),null),e.effect(i=>{var _;var k=D(d(),o()),b=`${n.title} · ${D(d(),o())}`,w=g(),C=(_=N(d())[0])==null?void 0:_.state;return k!==i.e&&e.setAttribute(a,"title",i.e=k),b!==i.t&&e.setAttribute(a,"aria-label",i.t=b),w!==i.a&&e.setAttribute(a,"aria-expanded",i.a=w),C!==i.o&&e.setAttribute(a,"data-tone",i.o=C),i},{e:void 0,t:void 0,a:void 0,o:void 0}),a})()})})}),t.add(I.Slot,{at:"session.header",render(n){const r=()=>n.active&&m()&&l.get(n.session.server.id,n.session.id),g=()=>{var d;return((d=c())==null?void 0:d.kind)==="header"};return e.createComponent(s.Show,{get when(){return r()},children:d=>(()=>{var a=be();return a.$$click=i=>y({kind:"header",element:i.currentTarget,server:n.session.server.id,sessionID:n.session.id}),e.insert(a,e.createComponent(s.Show,{get when(){return!n.compact},get fallback(){return[e.createComponent(z,{name:"pr"}),e.memo(()=>d().rows.length)]},get children(){return e.createComponent(u,{get chat(){return d()},get expanded(){return g()}})}})),e.effect(i=>{var k=D(d(),o()),b=D(d(),o()),w=g();return k!==i.e&&e.setAttribute(a,"aria-label",i.e=k),b!==i.t&&e.setAttribute(a,"title",i.t=b),w!==i.a&&e.setAttribute(a,"aria-expanded",i.a=w),i},{e:void 0,t:void 0,a:void 0}),a})()})}}),t.add(I.ComposerPill,{id:"reviews",show({session:n}){if(m())return;const r=l.get(n.server.id,n.id);if(!r)return;const g=D(r,o());return{label:g,title:`PR Monitor · ${g}`,run(){const d=O();d&&y({kind:"composer",element:d,server:n.server.id,sessionID:n.id})}}}});const h=s.createMemo(()=>{const n=t.sessions.current();return n&&!m()?l.get(n.server.id,n.id):void 0}),v=s.createMemo(()=>h()&&p());s.createEffect(s.on(v,n=>{if(!n)return;const[r,g]=s.createSignal(O()),d=new MutationObserver(()=>{var a,i;(!((a=r())!=null&&a.isConnected)||!((i=r())!=null&&i.getClientRects().length))&&g(O())});d.observe(document.body,{childList:!0,subtree:!0}),s.onCleanup(()=>d.disconnect()),s.createEffect(()=>{const a=r();if(!a)return;const i=document.createElement("span");i.className="prm-pill",a.append(i),a.setAttribute("aria-haspopup","dialog");const k=()=>{var C;return((C=c())==null?void 0:C.element)===a};s.createEffect(()=>a.setAttribute("aria-expanded",String(k()))),e.insert(i,e.createComponent(s.Show,{get when(){return h()},children:C=>e.createComponent(u,{get chat(){return C()},get expanded(){return k()}})}));const b=()=>{const C=h();if(!C)return;const _=o();a.title=`${D(C,_)} · ${C.refreshing?_.loading:_.prefix+_.after+Q(C,Date.now(),_)}`};s.createEffect(b);const w=setInterval(b,1e3);s.onCleanup(()=>{clearInterval(w),i.remove(),a.removeAttribute("aria-expanded"),a.removeAttribute("aria-haspopup"),a.removeAttribute("title"),k()&&M()})})})),t.add(I.Slot,{at:"window.bottom",render:()=>e.createComponent(s.Show,{get when(){return c()},keyed:!0,children:n=>e.createComponent(e.Portal,{get children(){return e.createComponent(s.Show,{get when(){return $()},children:r=>e.createComponent(ue,{anchor:n,get chat(){return r()},get labels(){return o()},close:M,refresh:()=>l.refresh(n.server,n.sessionID)})})}})})})}});e.delegateEvents(["click"]);exports.default=ye;
