"use strict";Object.defineProperties(exports,{__esModule:{value:!0},[Symbol.toStringTag]:{value:"Module"}});const t=require("solid-js/web"),L=require("@opencode/plugin/gui"),Q=require("effect"),f=require("solid-js"),ie=require("@opencode/plugin/rpc"),oe=["conflict","bad","issues","draft","review","running","unknown","ok"],K=8,j={type:"string",maxLength:256},N={type:"integer",minimum:0},ee=ie.Rpc.define({id:"opencode-desktop-pr-monitor",methods:{historyTools:{input:{type:"object",additionalProperties:!1},output:{type:"object",properties:{tools:{type:"array",items:j},taskContext:{type:"boolean"}},required:["tools","taskContext"],additionalProperties:!1}},importHistory:{input:{type:"object",required:["sessionID","calls"],additionalProperties:!1,properties:{sessionID:j,calls:{type:"array",minItems:1,maxItems:K,items:{type:"object",required:["messageID","created","tool","input","result"],additionalProperties:!1,properties:{messageID:j,created:N,tool:j,input:{type:"object"},result:{type:"object"},task:{type:"string",maxLength:400}}}}}},output:{type:"object",required:["added","existing","closed","failed"],additionalProperties:!1,properties:{added:N,existing:N,closed:N,failed:N}}},sync:{input:{type:"object",properties:{window:j,active:j,refresh:j,language:j},required:["window","active"],additionalProperties:!1},output:{type:"object",properties:{now:{type:"number"},chats:{type:"array",items:{type:"object"}}},required:["now","chats"],additionalProperties:!1}}},events:{changed:{schema:{type:"object",properties:{},additionalProperties:!1}}}});function ae(e){const n=crypto.randomUUID(),[o,r]=f.createSignal(!document.hidden),[a,p]=f.createSignal({}),d=new Map,v=()=>r(!document.hidden);return document.addEventListener("visibilitychange",v),f.onCleanup(()=>document.removeEventListener("visibilitychange",v)),f.createEffect(()=>{for(const y of e.servers.list()){const u=e.servers.get(y);if(!(u!=null&&u.connected))continue;const c=u.client.rpc(ee);let s=0,w=!1,$=0,g;const i=l=>p(k=>({...k,[y]:l})),h=async l=>{const k=++s,S=e.sessions.current(),z=o()&&(S==null?void 0:S.server.id)===y?S.id:"",A=e.locale.locale().startsWith("ru")?"ru":"en";try{const R=await c.sync({window:n,active:z,language:A,...l&&{refresh:l}});if(w||s!==k)return;$=0,clearTimeout(g);const W=Date.now()-R.now;i(new Map(R.chats.map(C=>[C.id,{...C,next:C.next+W}])))}catch{if(w||s!==k)return;clearTimeout(g),++$<=4?g=setTimeout(x,200*2**($-1)):i(new Map)}},x=()=>{f.untrack(()=>h())},b=c.events.on("changed",x);d.set(y,h),f.createEffect(()=>{h()});const m=setInterval(x,2e4);f.onCleanup(()=>{w=!0,b(),clearTimeout(g),clearInterval(m),d.delete(y),i(new Map),c.sync({window:n,active:""}).catch(()=>{})})}}),{get:(y,u)=>{var c;return(c=a()[y])==null?void 0:c.get(u)},refresh:(y,u)=>{var c;return(c=d.get(y))==null?void 0:c(u)}}}var se=t.template('<svg aria-hidden=true viewBox="0 0 24 24"fill=none stroke=currentColor stroke-width=1.8 stroke-linejoin=round stroke-linecap=round><path>');const le={pr:"M5 8v12M14 5h1a4 4 0 0 1 4 4v7M14 2l-3 3 3 3M5 2a3 3 0 1 0 .01 6A3 3 0 0 0 5 2ZM5 16a3 3 0 1 0 .01 6A3 3 0 0 0 5 16ZM19 16a3 3 0 1 0 .01 6A3 3 0 0 0 19 16Z",external:"M14 3h7v7m0-7L10 14M10 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5",conflict:"M10.3 4a2 2 0 0 1 3.4 0l8.1 14a2 2 0 0 1-1.7 3H3.9a2 2 0 0 1-1.7-3ZM12 9v5m0 3h.01",bad:"M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM8.5 8.5l7 7m0-7-7 7",ok:"M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM7.5 12l3 3 6-6",issues:"M6 4h12a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3h-7l-5 4v-4a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3ZM12 8v3m0 3h.01",draft:"M3 21l1.3-5.3L16.8 3.2a2 2 0 0 1 2.8 0l1.2 1.2a2 2 0 0 1 0 2.8L8.3 19.7ZM14 6l4 4",review:"M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z",running:"M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 6v6l4 2",unknown:"M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM8 12h8",spin:"M21.5 12A9.5 9.5 0 1 1 12 2.5",refresh:"M20 9a8.6 8.6 0 0 0-14.4-3L3 9m0-6v6h6m-5 6a8.6 8.6 0 0 0 14.4 3l2.6-3m0 6v-6h-6",close:"M6 6l12 12M6 18 18 6",up:"m6 15 6-6 6 6",down:"m6 9 6 6 6-6",spark:"M10 3c1 6 2 8 8 9-6 1-7 3-8 9-1-6-2-8-8-9 6-1 7-3 8-9ZM19 2v6m-3-3h6"};function P(e){return(()=>{var n=se(),o=n.firstChild;return t.effect(r=>{var a=e.size??15,p=e.size??15,d=!!e.spin,v=le[e.name];return a!==r.e&&t.setAttribute(n,"width",r.e=a),p!==r.t&&t.setAttribute(n,"height",r.t=p),d!==r.a&&n.classList.toggle("prm-spin",r.a=d),v!==r.o&&t.setAttribute(o,"d",r.o=v),r},{e:void 0,t:void 0,a:void 0,o:void 0}),n})()}const ce={title:"PRs in this chat",name:"Title",state:"Status",refresh:"Refresh pull requests",open:"Open in browser",close:"Close",loading:"Refreshing…",prefix:"Refresh ",after:"in ",m:"m",s:"s",processing:"Agent is processing",agent:"Agent",unavailable:"Comment unavailable",stale:"Status unavailable · showing last known result",position:"PR Monitor: switch between composer and header",init:"PR Monitor: find PRs in unarchived chats",initHint:"Check all projects and forks. Add open PRs only to the chat that created them.",searching:"PR Monitor: scanning chat history…",stop:"Stop",stopped:"PR Monitor: scan stopped",complete:"PR Monitor: scan complete",partial:"PR Monitor: some checks failed",offline:"No connected servers",report:({chats:e,added:n,existing:o,closed:r,failed:a})=>`Chats checked: ${e} · PRs added: ${n} · Already tracked: ${o} · Closed or merged: ${r}`+(a?` · Errors: ${a}`:""),conflict:"Conflict",bad:"CI failed",issues:"Open issues",draft:"Draft",review:"Awaiting review",running:"CI running",unknown:"Unknown",ok:"All clear"},de={title:"PR этого чата",name:"Название",state:"Статус",refresh:"Обновить статусы PR",open:"Открыть в браузере",close:"Закрыть",loading:"Обновляю…",prefix:"Обновление ",after:"через ",m:"мин",s:"с",processing:"Агент обрабатывает",agent:"Агент",unavailable:"Комментарий недоступен",stale:"Нет связи · показан последний известный статус",position:"PR Monitor: переместить между полем ввода и шапкой",init:"PR Monitor: найти PR в неархивных чатах",initHint:"Проверить все проекты и форки. Добавить открытые PR только в чаты, где их создали.",searching:"PR Monitor: ищу PR в истории чатов…",stop:"Остановить",stopped:"PR Monitor: поиск остановлен",complete:"PR Monitor: поиск завершён",partial:"PR Monitor: не всё удалось проверить",offline:"Нет подключённых серверов",report:({chats:e,added:n,existing:o,closed:r,failed:a})=>`Проверено чатов: ${e} · Добавлено PR: ${n} · Уже отслеживаются: ${o} · Закрыты или смёржены: ${r}`+(a?` · Ошибок: ${a}`:""),conflict:"Конфликт",bad:"CI упал",issues:"Есть ишью",draft:"Черновик",review:"Ждёт код-ревью",running:"CI идёт",unknown:"Нет данных",ok:"Всё чисто"};function V(e){return oe.map(n=>({state:n,count:e.rows.filter(o=>o.state===n).length})).filter(n=>n.count>0)}function B(e,n){return[`${e.rows.length} PR`,...V(e).map(o=>`${n[o.state]}: ${o.count}`),...e.rows.some(o=>o.stale)?[n.stale]:[]].join(" · ")}function te(e,n,o){const r=Math.max(1,Math.ceil((e.next-n)/1e3)),a=Math.floor(r/60);return(a?`${a} ${o.m} ${String(r%60).padStart(2,"0")}`:String(r))+` ${o.s}`}const ne=/^[\w.-]+\/[\w.-]+$/,pe=/^[1-9]\d*$/;function ue({scope:e,id:n}){if(ne.test(e)&&pe.test(n))return`https://github.com/${e}/pull/${n}`}var me=t.template("<span><strong>:</strong> "),he=t.template("<span class=prm-note role=status aria-atomic=true>"),fe=t.template("<span class=prm-ref><span>"),ge=t.template('<a class=prm-ref target=_blank rel="noopener noreferrer"><span>'),be=t.template("<span class=prm-prefix>"),ve=t.template('<div class="prm prm-dialog"role=dialog tabindex=-1><div class=prm-top><strong></strong><span class=prm-total></span><span role=timer class=prm-timer></span><button type=button></button><button type=button></button></div><div class=prm-scroll><table><thead><tr><th>PR</th><th></th><th></th></tr></thead><tbody></tbody></table></div><div role=tooltip class=prm-tooltip hidden>'),we=t.template("<tr><td></td><td><span class=prm-title dir=auto></span></td><td><span class=prm-state>");function X(){return[...document.querySelectorAll('form[data-component="composer"]')].find(e=>e.getClientRects().length&&e.getBoundingClientRect().width>0)}function xe(e){const n=()=>e.row.note,o=()=>{const r=n();return(r==null?void 0:r.phase)==="ready"?r.text:""};return(()=>{var r=he();return t.insert(r,t.createComponent(f.Switch,{get children(){return[t.createComponent(f.Match,{get when(){var a;return((a=n())==null?void 0:a.phase)==="processing"},get children(){return[t.createComponent(P,{name:"spin",size:14,spin:!0}),t.memo(()=>e.labels.processing)]}}),t.createComponent(f.Match,{get when(){return o()},get children(){return[t.createComponent(P,{name:"spark",size:14}),(()=>{var a=me(),p=a.firstChild,d=p.firstChild;return p.nextSibling,t.insert(p,()=>e.labels.agent,d),t.insert(a,o,null),a})()]}}),t.createComponent(f.Match,{get when(){var a;return((a=n())==null?void 0:a.phase)==="unavailable"},get children(){return[t.createComponent(P,{name:"spark",size:14}),t.memo(()=>e.labels.unavailable)]}})]}})),t.effect(()=>{var a;return t.setAttribute(r,"data-phase",(a=n())==null?void 0:a.phase)}),r})()}function ye(e){if(e.instance==="github.com"&&e.number.startsWith("#"))return ue({scope:e.scope,id:e.number.slice(1)});if(e.url)try{const n=new URL(e.url);if(["https:","http:"].includes(n.protocol)&&!n.username&&!n.password)return n.href}catch{}}function Ce(e){const n=()=>`${e.row.instance} · ${e.row.scope} · ${e.row.number}`,o=()=>`${e.labels.open}: ${n()}`;return t.createComponent(f.Show,{get when(){return ye(e.row)},get fallback(){return(()=>{var r=fe(),a=r.firstChild;return t.insert(r,t.createComponent(P,{name:"pr",size:14}),a),t.insert(a,()=>e.row.number),t.effect(()=>t.setAttribute(r,"title",n())),r})()},children:r=>(()=>{var a=ge(),p=a.firstChild;return t.addEventListener(a,"click",d=>{d.preventDefault(),d.stopPropagation(),e.open(r())}),t.insert(p,()=>e.row.number),t.insert(a,t.createComponent(P,{name:"external",size:13}),null),t.effect(d=>{var v=r(),y=o(),u=o();return v!==d.e&&t.setAttribute(a,"href",d.e=v),y!==d.t&&t.setAttribute(a,"aria-label",d.t=y),u!==d.a&&t.setAttribute(a,"title",d.a=u),d},{e:void 0,t:void 0,a:void 0}),a})()})}function ke(e){let n,o;const[r,a]=f.createSignal(Date.now()),p=u=>e.chat.rows.find(c=>c.key===u),d=()=>{o.hidden=!0};function v(u){if(u.tabIndex!==0)return;const c=u.getBoundingClientRect(),s=n.getBoundingClientRect();o.textContent=u.textContent,o.style.maxWidth=`${Math.min(390,s.width-16)}px`,o.hidden=!1,o.style.left=`${Math.max(s.left+8,Math.min(c.left-10,s.right-o.offsetWidth-8))}px`;const w=c.top-o.offsetHeight-8;o.style.top=`${w>8?w:Math.min(c.bottom+8,innerHeight-o.offsetHeight-8)}px`}function y(){var l;const{element:u,kind:c}=e.anchor;if(!u.isConnected||!u.getClientRects().length)return e.close();const s=u.getBoundingClientRect(),w=(l=X())==null?void 0:l.getBoundingClientRect(),$=Math.min((w==null?void 0:w.width)??700,innerWidth-16),g=c==="tree"&&innerWidth-s.right>=$+18,i=c==="composer"||c==="tree"&&s.top>innerHeight/2,h=g?s.right+10:c==="header"?s.right-$:(w==null?void 0:w.left)??(innerWidth-$)/2,x=g?innerHeight:i?s.top:innerHeight-s.bottom;n.style.width=`${$}px`,n.style.left=`${Math.max(8,Math.min(innerWidth-$-8,h))}px`,n.style.maxHeight=`${Math.min(600,innerHeight-16,Math.max(130,x-16))}px`;const b=n.getBoundingClientRect().height,m=g?s.top-10:i?s.top-b-8:s.bottom+8;n.style.top=`${Math.max(8,Math.min(innerHeight-b-8,m))}px`;for(const k of n.querySelectorAll(".prm-title"))k.scrollHeight>k.clientHeight+1?k.tabIndex=0:k.removeAttribute("tabindex")}return f.createEffect(()=>{e.chat.rows.map(u=>u.title),queueMicrotask(()=>{n.isConnected&&y()})}),f.onMount(()=>{const u=new AbortController,c={capture:!0,signal:u.signal},s=new ResizeObserver(y);s.observe(n),s.observe(e.anchor.element);const w=X();w&&s.observe(w);const $=setInterval(()=>a(Date.now()),500);window.addEventListener("resize",y,c),document.addEventListener("keydown",g=>{g.key==="Escape"&&(g.preventDefault(),g.stopPropagation(),o.hidden?e.close(!0):d())},c),document.addEventListener("pointerdown",g=>{!n.contains(g.target)&&!e.anchor.element.contains(g.target)&&e.close()},c),document.addEventListener("scroll",g=>{d(),g.target instanceof Element&&g.target.contains(e.anchor.element)&&y()},c),y(),n.focus({preventScroll:!0}),f.onCleanup(()=>{s.disconnect(),u.abort(),clearInterval($)})}),(()=>{var u=ve(),c=u.firstChild,s=c.firstChild,w=s.nextSibling,$=w.nextSibling,g=$.nextSibling,i=g.nextSibling,h=c.nextSibling,x=h.firstChild,b=x.firstChild,m=b.firstChild,l=m.firstChild,k=l.nextSibling,S=k.nextSibling,z=b.nextSibling,A=h.nextSibling,R=n;typeof R=="function"?t.use(R,u):n=u,t.insert(c,t.createComponent(P,{name:"pr"}),s),t.insert(s,()=>e.anchor.title||e.labels.title),t.insert(w,()=>e.chat.rows.length),t.insert($,t.createComponent(f.Show,{get when(){return!e.chat.refreshing},get fallback(){return e.labels.loading},get children(){return[(()=>{var C=be();return t.insert(C,()=>e.labels.prefix),C})(),t.memo(()=>e.labels.after),t.memo(()=>te(e.chat,r(),e.labels))]}})),t.addEventListener(g,"click",e.refresh,!0),t.insert(g,t.createComponent(P,{name:"refresh",get spin(){return e.chat.refreshing}})),i.$$click=()=>e.close(!0),t.insert(i,t.createComponent(P,{name:"close",size:17})),t.insert(k,()=>e.labels.name),t.insert(S,()=>e.labels.state),t.insert(z,t.createComponent(f.For,{get each(){return e.chat.rows.map(C=>C.key)},children:C=>{const E=()=>p(C);return(()=>{var q=we(),Z=q.firstChild,H=Z.nextSibling,D=H.firstChild,O=H.nextSibling,T=O.firstChild;return t.insert(Z,t.createComponent(Ce,{get row(){return E()},get labels(){return e.labels},get open(){return e.open}})),D.$$click=M=>{"pointerType"in M&&M.pointerType==="touch"&&!o.hidden?d():v(M.currentTarget)},D.addEventListener("blur",d),D.addEventListener("focus",M=>{M.currentTarget.matches(":focus-visible")&&v(M.currentTarget)}),D.$$pointerout=M=>{M.pointerType==="mouse"&&d()},D.$$pointerover=M=>{M.pointerType==="mouse"&&v(M.currentTarget)},t.insert(D,()=>E().title),t.insert(H,t.createComponent(xe,{get row(){return E()},get labels(){return e.labels}}),null),t.insert(T,t.createComponent(P,{get name(){return E().state}}),null),t.insert(T,()=>e.labels[E().state],null),t.insert(T,()=>E().stale?" ⚠":"",null),t.effect(M=>{var J=E().state,Y=E().state,G=E().stale?e.labels.stale:void 0;return J!==M.e&&t.setAttribute(q,"data-state",M.e=J),Y!==M.t&&t.setAttribute(T,"data-tone",M.t=Y),G!==M.a&&t.setAttribute(T,"title",M.a=G),M},{e:void 0,t:void 0,a:void 0}),q})()}}));var W=o;return typeof W=="function"?t.use(W,A):o=A,t.effect(C=>{var E=e.anchor.title||e.labels.title,q=e.chat.refreshing,Z=e.labels.refresh,H=e.labels.refresh,D=e.chat.refreshing,O=e.labels.close,T=e.labels.close;return E!==C.e&&t.setAttribute(u,"aria-label",C.e=E),q!==C.t&&t.setAttribute(u,"aria-busy",C.t=q),Z!==C.a&&t.setAttribute(g,"aria-label",C.a=Z),H!==C.o&&t.setAttribute(g,"title",C.o=H),D!==C.i&&(g.disabled=C.i=D),O!==C.n&&t.setAttribute(i,"aria-label",C.n=O),T!==C.s&&t.setAttribute(i,"title",C.s=T),C},{e:void 0,t:void 0,a:void 0,o:void 0,i:void 0,n:void 0,s:void 0}),u})()}t.delegateEvents(["click","pointerover","pointerout"]);const _=e=>!!e&&typeof e=="object"&&!Array.isArray(e),I=e=>typeof e=="string"&&e.trim().length>0;function $e(e){var u;const{input:n,result:o}=e;if(!_(n)||!I(n.command)||n.background||_(o.metadata)&&o.metadata.truncated)return;const r=o.output;if(!_(r)||r.exitCode!==0||!I(r.output))return;const a=n.command.trim().replace(/\\\r?\n/g,""),p=[],d=/[ \t]+|'([^']*)'|"((?:\\.|[^"\\`$])*)"|([^ \t\r\n;&|<>()`$\\'"]+)/y;let v=!0;for(;d.lastIndex<a.length;){const c=d.exec(a);if(!c)return;const s=c[1]??c[2]??c[3];if(s===void 0){v=!0;continue}v?p.push(s):p[p.length-1]+=s,v=!1}if(((u=p.shift())==null?void 0:u.split("/").at(-1))!=="gh"||((p[0]==="--repo"||p[0]==="-R")&&p.splice(0,2),p.shift()!=="pr"||p.shift()!=="create"||p.some(c=>/^(?:--dry-run|--web|-w)(?:=|$)/.test(c))))return;const y=[...r.output.matchAll(/^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/pull\/([1-9]\d*)\/?\s*$/gm)];if(y.length===1)return{scope:y[0][1].toLowerCase(),id:y[0][2]}}function Me({input:e,result:n}){var c;if(!_(e)||!I(e.owner)||!I(e.repo)||!I(e.head)||!I(e.base))return;const o=`${e.owner}/${e.repo}`.toLowerCase();if(!ne.test(o))return;let r=n.output;if(r===void 0){const s=n.content;Array.isArray(s)&&s.length===1&&((c=s[0])==null?void 0:c.type)==="text"?r=s[0].text:I(s)&&(r=s)}if(I(r))try{r=JSON.parse(r)}catch{return}const a=s=>s.error||s.isError||s.created===!1||s.success===!1||s.existing===!0||s.outcome!==void 0&&String(s.outcome).toLowerCase()!=="created";if(!_(r)||a(r))return;const p=r.pull_request??r.pullRequest??r;if(!_(p)||a(p)||p.state!==void 0&&String(p.state).toLowerCase()!=="open")return;const[d,v]=e.head.includes(":")?e.head.split(":"):[e.owner,e.head];if(!d||!v)return;for(const s of[p,r]){const w=_(s.head)?s.head.ref:s.head??s.headRefName,$=_(s.base)?s.base.ref:s.base??s.baseRefName;if(w!==void 0&&w!==e.head&&w!==v||$!==void 0&&$!==e.base)return;if(_(s.head)){const{repo:g,label:i}=s.head;if(I(i)&&i!==`${d}:${v}`||_(g)&&(I(g.full_name)&&g.full_name.split("/")[0].toLowerCase()!==d.toLowerCase()||_(g.owner)&&I(g.owner.login)&&g.owner.login.toLowerCase()!==d.toLowerCase()))return}if(_(s.base)&&_(s.base.repo)&&I(s.base.repo.full_name)&&s.base.repo.full_name.toLowerCase()!==o)return}const y=p.html_url??p.url,u=I(y)&&/^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/pull\/([1-9]\d*)\/?$/.exec(y);if(!(!u||u[1].toLowerCase()!==o||p.number!==void 0&&String(p.number)!==u[2]))return{scope:o,id:u[2]}}function Se(e){if(e.tool==="github_create_pull_request")return Me(e);if(e.tool==="shell")return $e(e)}function F(e,n){return!e.fork||n>e.time.created}function*Ae(e,n){for(const o of n)if(!(o.type!=="assistant"||!F(e,o.time.created)))for(const r of o.content){if(r.type!=="tool"||r.state.status!=="completed")continue;const{input:a,content:p,metadata:d}=r.state;if(d!=null&&d.truncated||d!=null&&d.isError)continue;const v={messageID:o.id,created:o.time.created,tool:r.name,input:a};if(r.name==="shell"){if(a.background||(d==null?void 0:d.exit)!==0||p.length!==1||p[0].type!=="text")continue;yield{...v,result:{output:{exitCode:0,output:p[0].text},metadata:d}}}else yield{...v,result:{content:p,metadata:d}}}}function Re(e,n){const o=e.replace(/```[\s\S]*?(?:```|$)/g,"").replace(/-----BEGIN [^\n]*PRIVATE KEY-----[\s\S]*?(?:-----END [^\n]*PRIVATE KEY-----|$)/g,"").split(/\r?\n/).filter(a=>!/(?:password|secret|token|api[_-]?key|пароль|токен)\s*[:=]|Bearer\s+\S+/i.test(a));return(n||o.join(" ")).replace(/\s+/g," ").trim().slice(0,400)}async function*re(e,n,o,r){let a;do{r.throwIfAborted();const p=await e.message.list({sessionID:n.id,type:o,limit:32,...a?{cursor:a}:{order:"desc"}},{signal:r});if(!p.data.length||(yield p.data,!F(n,p.data.at(-1).time.created)||p.cursor.next===a))return;a=p.cursor.next??void 0}while(a)}async function*Pe(e,n,o){for await(const r of re(e,n,"user",o))for(const a of r)a.type==="user"&&F(n,a.time.created)&&(yield a)}async function Ie(e,n,o){const r=e.rpc(ee),{tools:a,taskContext:p}=await r.historyTools({},{signal:n}),d=new Set(a),v=new Set;async function y(c){const s=Pe(e,c,n);let w;for await(const $ of re(e,c,"assistant",n)){const g=[...Ae(c,$)].filter(i=>d.has(i.tool)||Se(i));if(p)for(const i of g){for(;!w||w.time.created>i.created;){const h=await s.next().catch(()=>{});if(w=(h==null?void 0:h.value)||void 0,!w)break}w&&(i.task=Re(w.text))}for(let i=0;i<g.length;i+=K){n.throwIfAborted();const h={sessionID:c.id,calls:g.slice(i,i+K)},x=await r.importHistory(h,{signal:n});o.added+=x.added,o.existing+=x.existing,o.closed+=x.closed,o.failed+=x.failed}}}let u;do{n.throwIfAborted();const c=await e.session.list({archived:!1,parentID:null,limit:100,cursor:u},{signal:n});for(const s of c.data)if(!(s.time.archived!==void 0||s.parentID||v.has(s.id))){v.add(s.id);try{await y(s),o.chats++}catch{n.throwIfAborted(),o.failed++}}if(!c.data.length||c.cursor.next===u)break;u=c.cursor.next??void 0}while(u)}async function _e(e,n){const o={chats:0,added:0,existing:0,closed:0,failed:0};for(const r of e)try{n.throwIfAborted(),await Ie(r,n,o)}catch{n.throwIfAborted(),o.failed++}return o}const Ee=`.prm {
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
.prm [data-tone="conflict"], .prm[data-tone="conflict"] { --tone: light-dark(#a11d83, #ff92da); }
.prm [data-tone="bad"], .prm[data-tone="bad"] { --tone: var(--v2-state-fg-danger, light-dark(#c43239, #ff8785)); }
.prm [data-tone="issues"], .prm[data-tone="issues"] { --tone: light-dark(#9e5e00, #ebbc69); }
.prm [data-tone="draft"], .prm[data-tone="draft"] { --tone: light-dark(#ba4708, #ff9b60); }
.prm [data-tone="review"], .prm[data-tone="review"] { --tone: light-dark(#205fbd, #8cbcff); }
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
@media (max-width: 370px) {
  .prm-metrics { gap: 4px; }
  .prm-metrics > span { gap: 2px; }
}
@media (max-width: 345px) {
  .prm-metrics { gap: 3px; }
  .prm-metrics > span { gap: 1px; }
  .prm-metrics svg { width: 12px; }
}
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
.prm-dialog table:has([data-state="review"]) th:last-child { width: 148px; }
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
`;var ze=t.template('<span class="prm prm-metrics"> PR<span class=prm-divider>'),Le=t.template("<span>"),De=t.template('<button type=button class="prm prm-badge"aria-haspopup=dialog>'),Te=t.template('<button type=button class="prm prm-header"aria-haspopup=dialog>');const je=L.Registry.define("opencode-desktop-projects-sidebar.chat-badges.v1"),qe='button[data-slot="session-plugin-pill"][aria-label^="PR Monitor · "]',U=()=>[...document.querySelectorAll(qe)].find(e=>e.getClientRects().length),He=L.Plugin.define({stores:{position:L.Store.global(Q.Schema.Struct({header:Q.Schema.Boolean}),{header:!1})},setup(e){e.add(L.Style,Ee);const n=()=>e.locale.locale().startsWith("ru")?de:ce,o=ae(e),r=()=>e.stores.position.value.header,[a,p]=f.createSignal(),d=()=>{const i=a();return i&&o.get(i.server,i.sessionID)},v=(i=!1)=>{const h=a();p(void 0),i&&(h==null||h.element.focus({preventScroll:!0}))};function y(i){var h;if(((h=a())==null?void 0:h.element)===i.element)return v(!0);p(i)}const u=f.createMemo(()=>{var i;return(i=e.sessions.current())==null?void 0:i.key});f.createEffect(f.on(u,()=>v(),{defer:!0})),f.createEffect(()=>{a()&&!d()&&v()}),e.add(L.Command,()=>({id:"position",title:n().position,run(){v(),e.stores.position.set({header:!r()})}}));const[c,s]=f.createSignal(!1);e.add(L.Command,()=>({id:"init",title:n().init,description:n().initHint,enabled:!c(),slash:{name:"pr-init"},keywords:"PR Monitor init scan import history поиск история форки",async run(){if(c())return;const i=e.servers.list().flatMap(m=>{const l=e.servers.get(m);return l!=null&&l.connected?[l.client]:[]});if(!i.length){e.toast.show({title:n().offline,variant:"error"});return}s(!0);const h=new AbortController,x=AbortSignal.any([e.signal,h.signal]),b=e.toast.show({title:n().searching,variant:"loading",persistent:!0,actions:[{label:n().stop,run:()=>h.abort()}]});try{const m=await _e(i,x);x.throwIfAborted(),e.toast.show({title:m.failed?n().partial:n().complete,description:n().report(m),variant:m.failed?"error":"success",duration:9e3})}catch{e.signal.aborted||e.toast.show({title:h.signal.aborted?n().stopped:n().partial})}finally{b.dismiss(),s(!1)}}}));function w(i){return(()=>{var h=ze(),x=h.firstChild;return x.nextSibling,t.insert(h,t.createComponent(P,{name:"pr",size:14}),x),t.insert(h,()=>i.chat.rows.length,x),t.insert(h,t.createComponent(f.For,{get each(){return V(i.chat)},children:b=>(()=>{var m=Le();return t.insert(m,t.createComponent(P,{get name(){return b.state},size:14}),null),t.insert(m,()=>b.count,null),t.effect(l=>{var k=b.state,S=n()[b.state];return k!==l.e&&t.setAttribute(m,"data-tone",l.e=k),S!==l.t&&t.setAttribute(m,"title",l.t=S),l},{e:void 0,t:void 0}),m})()}),null),t.insert(h,t.createComponent(P,{size:12,get name(){return t.memo(()=>!!i.chat.refreshing)()?"spin":r()!==i.expanded?"down":"up"},get spin(){return i.chat.refreshing}}),null),h})()}e.add(je,{Badge:L.bindPlugin(i=>{const h=()=>o.get(i.server,i.sessionID),x=()=>{var b,m,l;return((b=a())==null?void 0:b.kind)==="tree"&&((m=a())==null?void 0:m.sessionID)===i.sessionID&&((l=a())==null?void 0:l.server)===i.server};return f.onCleanup(()=>{x()&&v()}),t.createComponent(f.Show,{get when(){return h()},children:b=>(()=>{var m=De();return m.$$click=l=>{l.stopPropagation(),y({kind:"tree",element:l.currentTarget,server:i.server,sessionID:i.sessionID,title:i.title})},t.insert(m,t.createComponent(P,{name:"pr",size:14}),null),t.insert(m,(()=>{var l=t.memo(()=>b().rows.length>1);return()=>l()?b().rows.length:""})(),null),t.effect(l=>{var R;var k=B(b(),n()),S=`${i.title} · ${B(b(),n())}`,z=x(),A=(R=V(b())[0])==null?void 0:R.state;return k!==l.e&&t.setAttribute(m,"title",l.e=k),S!==l.t&&t.setAttribute(m,"aria-label",l.t=S),z!==l.a&&t.setAttribute(m,"aria-expanded",l.a=z),A!==l.o&&t.setAttribute(m,"data-tone",l.o=A),l},{e:void 0,t:void 0,a:void 0,o:void 0}),m})()})})}),e.add(L.Slot,{at:"session.header",render(i){const h=()=>i.active&&r()&&o.get(i.session.server.id,i.session.id),x=()=>{var b;return((b=a())==null?void 0:b.kind)==="header"};return t.createComponent(f.Show,{get when(){return h()},children:b=>(()=>{var m=Te();return m.$$click=l=>y({kind:"header",element:l.currentTarget,server:i.session.server.id,sessionID:i.session.id}),t.insert(m,t.createComponent(f.Show,{get when(){return!i.compact},get fallback(){return[t.createComponent(P,{name:"pr"}),t.memo(()=>b().rows.length)]},get children(){return t.createComponent(w,{get chat(){return b()},get expanded(){return x()}})}})),t.effect(l=>{var k=B(b(),n()),S=B(b(),n()),z=x();return k!==l.e&&t.setAttribute(m,"aria-label",l.e=k),S!==l.t&&t.setAttribute(m,"title",l.t=S),z!==l.a&&t.setAttribute(m,"aria-expanded",l.a=z),l},{e:void 0,t:void 0,a:void 0}),m})()})}}),e.add(L.ComposerPill,{id:"reviews",show({session:i}){if(r())return;const h=o.get(i.server.id,i.id);if(!h)return;const x=B(h,n());return{label:x,title:`PR Monitor · ${x}`,run(){const b=U();b&&y({kind:"composer",element:b,server:i.server.id,sessionID:i.id})}}}});const $=f.createMemo(()=>{const i=e.sessions.current();return i&&!r()?o.get(i.server.id,i.id):void 0}),g=f.createMemo(()=>$()&&u());f.createEffect(f.on(g,i=>{if(!i)return;const[h,x]=f.createSignal(U()),b=new MutationObserver(()=>{var m,l;(!((m=h())!=null&&m.isConnected)||!((l=h())!=null&&l.getClientRects().length))&&x(U())});b.observe(document.body,{childList:!0,subtree:!0}),f.onCleanup(()=>b.disconnect()),f.createEffect(()=>{const m=h();if(!m)return;const l=document.createElement("span");l.className="prm-pill",m.append(l),m.setAttribute("aria-haspopup","dialog");const k=()=>{var A;return((A=a())==null?void 0:A.element)===m};f.createEffect(()=>m.setAttribute("aria-expanded",String(k()))),t.insert(l,t.createComponent(f.Show,{get when(){return $()},children:A=>t.createComponent(w,{get chat(){return A()},get expanded(){return k()}})}));const S=()=>{const A=$();if(!A)return;const R=n();m.title=`${B(A,R)} · ${A.refreshing?R.loading:R.prefix+R.after+te(A,Date.now(),R)}`};f.createEffect(S);const z=setInterval(S,1e3);f.onCleanup(()=>{clearInterval(z),l.remove(),m.removeAttribute("aria-expanded"),m.removeAttribute("aria-haspopup"),m.removeAttribute("title"),k()&&v()})})})),e.add(L.Slot,{at:"window.bottom",render:()=>t.createComponent(f.Show,{get when(){return a()},keyed:!0,children:i=>t.createComponent(t.Portal,{get children(){return t.createComponent(f.Show,{get when(){return d()},children:h=>t.createComponent(ke,{anchor:i,get chat(){return h()},get labels(){return n()},close:v,open:x=>e.system.openExternal(x),refresh:()=>o.refresh(i.server,i.sessionID)})})}})})})}});t.delegateEvents(["click"]);exports.default=He;
