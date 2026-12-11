// FasciApp Inbox — lazy-loaded by app.js only when Inbox/Message is opened.
// Uses app.js globals (me, msgs, chatWith, unsub, DB, $, $$, esc, av, all, show).
(function(){
function realName(n){const s=String(n||"").trim();return s&&!/^(client|fasciapp member)$/i.test(s)?s:""}
function rememberedName(id){return realName((window.faClientNames||{})[id])}
function party(id){
 const c=clientRows.find(x=>(x.id||x.user_id)===id);
 const named=realName(c&&c.name)||rememberedName(id);
 if(named)return {name:named,photo:(c&&c.photo)||""};
 const p=all().find(x=>x.user_id===id);
 const pn=(p&&realName(p.name))||(p&&realName(p.practice_name));
 if(pn)return {name:pn,photo:p.photo||""};
 return {name:"FasciApp member",photo:""};
}
const nameOf=id=>party(id).name;
const MKEY=()=>"fa_msgs_"+(me&&me.user_id);
function saveMsgs(){try{localStorage.setItem(MKEY(),JSON.stringify(msgs.filter(m=>!m.pending).slice(-300)))}catch(e){}}
function paintMsgs(){if(!me)return;const un=msgs.filter(m=>m.recipient===me.user_id&&!m.read_at).length;const b=$("#unread");b.textContent=un;b.hidden=!un;
 if(chatWith)renderChat();if($("#inbox").classList.contains("active"))renderInbox()}
function mergeMsg(m){if(!m||!m.id)return;const i=msgs.findIndex(x=>x.id===m.id);if(i>=0)msgs[i]={...msgs[i],...m};
 else{const t=msgs.findIndex(x=>x.pending&&x.sender===m.sender&&x.recipient===m.recipient&&x.body===m.body);if(t>=0)msgs[t]=m;else{msgs.push(m);ping(m)}}
 msgs.sort((a,b)=>a.created_at.localeCompare(b.created_at))}
async function start(){if(!me)return;if(msgUid!==me.user_id){try{msgs=JSON.parse(localStorage.getItem(MKEY())||"[]")}catch(e){msgs=[]}msgUid=me.user_id}
 if(msgs.length)paintMsgs();await pullMsgs()}
async function pullMsgs(){if(!MSG_OK||!me)return;lastPull=Date.now();let got;try{got=await DB.msgs()}catch(e){return}
 const known=new Set((msgs||[]).map(m=>m.id));const pend=msgs.filter(m=>m.pending);msgs=got;pend.forEach(p=>{if(!msgs.some(m=>m.sender===p.sender&&m.recipient===p.recipient&&m.body===p.body))msgs.push(p)});if(pullMsgs.ready)got.forEach(m=>{if(m&&!known.has(m.id))ping(m)});pullMsgs.ready=true;
 saveMsgs();paintMsgs()}
function convs(){const c={};msgs.forEach(m=>{const o=m.sender===me.user_id?m.recipient:m.sender;(c[o]=c[o]||[]).push(m)});
 return Object.entries(c).map(([o,l])=>({o,last:l[l.length-1],un:l.filter(m=>m.recipient===me.user_id&&!m.read_at).length})).sort((a,b)=>b.last.created_at.localeCompare(a.last.created_at))}
function showDir(on){["msgFindWrap","msgDir","msgAz"].forEach(id=>{const n=document.getElementById(id);if(n)n.hidden=!on});const c=$("#convs");if(c&&!on)c.hidden=false}
function personName(p){const n=String(p&&p.name||"").trim();return n||String(p&&p.practice_name||"").trim()||"FasciApp member"}
function personLetter(p){const ch=String(azKey(p)||"").charAt(0).toLocaleUpperCase();return /^[A-Z]$/.test(ch)?ch:"#"}
function messagePeople(){const mine=me&&me.user_id,seen=new Set();
 return all().filter(p=>p&&p.user_id&&p.user_id!==mine&&p.consent!==false&&!p.admin_hidden).sort((a,b)=>azKey(a).localeCompare(azKey(b),undefined,{sensitivity:"base"})).filter(p=>seen.has(p.user_id)?false:(seen.add(p.user_id),true))}
let clientRows=[];
function mergePeople(practitioners, clients, selfId){
 const seen=new Set(),out=[];
 function add(p, kind){
  const id=p&&(p.user_id||p.id);
  const name=String(p&&(p.name||p.practice_name)||"").trim();
  if(!id||id===selfId||seen.has(id)||p.consent===false||p.admin_hidden||!name)return;
  seen.add(id);
  out.push({user_id:id,name:name.slice(0,80),photo:String(p.photo||""),kind:kind});
 }
 (clients||[]).forEach(p=>add(p,"client"));
 (practitioners||[]).forEach(p=>add(p,"practitioner"));
 out.sort((a,b)=>a.name.localeCompare(b.name,undefined,{sensitivity:"base"}));
 return out;
}
function directoryRows(){
 const pract=messagePeople().map(p=>({user_id:p.user_id,name:personName(p),photo:p.photo||"",kind:"practitioner"}));
 return mergePeople(pract, clientRows, me&&me.user_id);
}
let clientsReady=false;
async function loadClients(){
 if(clientsReady||!me)return;
 const sb=window.faSb;
 if(!sb||!sb.rpc)return;
 try{
  const r=await sb.rpc("fa_message_clients");
  if(r.error||!Array.isArray(r.data)){if(r.error&&/fa_message_clients|schema cache|does not exist|PGRST202/i.test(r.error.message||""))clientsReady=true;return}
  clientsReady=true;
  clientRows=r.data.filter(row=>row&&row.id&&row.kind==="client"&&String(row.name||"").trim()).map(row=>({id:row.id,name:String(row.name).trim().slice(0,80),photo:String(row.photo||""),kind:"client"}));
 }catch(e){}
}
function paintNames(){
 if(chatWith){const el=$("#chatName");if(el)el.textContent=nameOf(chatWith)}
 if($("#inbox")&&$("#inbox").classList.contains("active")){paintConvs();paintPeople()}
}
function toolkitNote(body){
 const parts=String(body||"").split("\n");
 if(parts.length<2)return null;
 const title=parts[0].trim().replace(/\s+/g," ").slice(0,160);
 const url=parts[1].trim();
 if(!title||parts.slice(2).some(l=>l.trim()))return null;
 if(!/^https:\/\/fasciapp\.app\/p\/[a-z0-9-]+\/toolkit(?:\?r=[A-Za-z0-9-]+)?$/i.test(url))return null;
 return {title,url};
}
function isProfileSlug(seg){try{return all().some(p=>p&&p.slug===seg)}catch(e){return false}}
function shareNote(body){return window.FA_LAB&&FA_LAB.shareNote?FA_LAB.shareNote(body,isProfileSlug):null}
function shareThumb(note){
 const path=note.url.replace(/^https:\/\/fasciapp\.app\/?/,"").split("?")[0].split("/").filter(Boolean);
 try{
  if(path[0]==="lab"&&path.length===3&&window.FA_LAB&&typeof faLabCat==="function"){const row=FA_LAB.find(faLabCat(),path[1],path[2]);const c=row&&FA_LAB.coverSrc(row);if(c)return c}
  if(path.length===1){const p=all().find(x=>x&&x.slug===path[0]);if(p&&p.photo)return p.photo}
 }catch(e){}
 return "";
}
function shareCard(note,mine){
 const img=shareThumb(note);
 const thumb=img?'<img class="shThumb" src="'+esc(img)+'" alt="">':'<span class="myLabThumb ph" aria-hidden="true">▣</span>';
 return '<div class="tkCard shCard">'+thumb+'<div><b>'+esc(note.title)+'</b><small>'+(mine?"You shared":"Shared with you")+' · '+esc(note.type)+'</small>'+(note.note?'<span class="shNote">'+esc(note.note)+'</span>':"")+'</div><a class="gold" href="'+esc(note.url)+'" data-sh-open>Open</a></div>';
}
function openShared(url){
 const path=String(url||"").replace(/^https:\/\/fasciapp\.app\/?/,"").split("?")[0].split("/").filter(Boolean);
 if(path[0]==="lab"&&path.length>=2&&path.length<=3&&window.FA_LAB&&FA_LAB.sectionOf(path[1])&&typeof faLabArrive==="function"){closeChat();faLabArrive(path[1],path[2]||"");return true}
 return false;
}
function toolkitText(title, url){return String(title||"Toolkit").replace(/\s+/g," ").trim().slice(0,160)+"\n"+url}
function notePreview(body){const note=toolkitNote(body)||shareNote(body);const line=note?note.title:String(body||"").split("\n")[0];return line.replace(/\s+/g," ").trim().slice(0,80)}
function shouldPing(m, meId, openId, visible){if(!m||!meId||m.sender===meId||m.recipient!==meId||m.read_at)return false;if(openId===m.sender&&visible)return false;const t=Date.parse(m.created_at||"");return isFinite(t)&&Date.now()-t<120000}
const pinged=new Set();
function ping(m){if(!shouldPing(m, me&&me.user_id, chatWith, document.visibilityState==="visible")||pinged.has(m.id))return;pinged.add(m.id);
 const name=nameOf(m.sender),text=notePreview(m.body);
 if(document.visibilityState==="visible"){if(window.showToast)showToast(name+": "+text);return}
 if(typeof Notification!=="undefined"&&Notification.permission==="granted"&&navigator.serviceWorker)navigator.serviceWorker.ready.then(reg=>reg.showNotification(name,{body:text,tag:"fa-"+m.sender,data:{url:"./?chat="+encodeURIComponent(m.sender)}})).catch(()=>{})}
function vapidKey(){const k=window.FASCIAPP_CONFIG&&FASCIAPP_CONFIG.VAPID_PUBLIC;if(!k)return null;const pad="=".repeat((4-k.length%4)%4);const raw=atob(k.replace(/-/g,"+").replace(/_/g,"/")+pad);const out=new Uint8Array(raw.length);for(let i=0;i<raw.length;i++)out[i]=raw.charCodeAt(i);return out.length===65?out:null}
function pingBox(){return document.getElementById("msgPing")}
function pingNote(text){const n=document.getElementById("msgPingNote");if(!n)return;n.hidden=!text;n.textContent=text||""}
function setPing(on){const btn=document.getElementById("msgPingBtn");if(!btn)return;if(btn.setAttribute)btn.setAttribute("aria-checked",on?"true":"false");const label=btn.querySelector&&btn.querySelector("b");if(label)label.textContent=on?"On":"Off"}
function phoneKind(){const nav=typeof navigator==="undefined"?null:navigator;if(!nav)return {ios:false,installed:false};
 const ua=nav.userAgent||"";const ios=/iPad|iPhone|iPod/.test(ua)||(nav.platform==="MacIntel"&&nav.maxTouchPoints>1);
 let installed=!!nav.standalone;try{if(typeof matchMedia==="function"&&(matchMedia("(display-mode: standalone)").matches||matchMedia("(display-mode: fullscreen)").matches))installed=true}catch(e){}
 return {ios,installed}}
function pingErr(e){const msg=String(e&&(e.message||e.error_description||e)||"Could not turn pings on.");if(/not allowed|denied|permission/i.test(msg))return "Allow notifications in iPhone Settings > FasciApp";return msg}
async function workerReg(){if(typeof navigator==="undefined"||!navigator.serviceWorker)throw new Error("Add FasciApp to Home Screen to get pings");
 const reg=await navigator.serviceWorker.register("sw.js?v=0.23.363",{scope:"./",updateViaCache:"none"});
 const ready=await Promise.race([navigator.serviceWorker.ready,new Promise((_,rej)=>setTimeout(()=>rej(new Error("Open FasciApp from the Home Screen icon so the app can start.")),8000))]);
 const use=reg.pushManager?reg:ready;const script=(use.active&&use.active.scriptURL)||(reg.active&&reg.active.scriptURL)||"";
 if(script&&!/\/sw\.js(?:\?|$)/.test(script))throw new Error("Open FasciApp from the Home Screen icon so the latest app is running.");
 if(!use.pushManager)throw new Error("Add FasciApp to Home Screen to get pings");
 return use}
async function saveSub(sub){const j=sub&&sub.toJSON?sub.toJSON():null;if(!j||!j.endpoint||!j.keys||!j.keys.p256dh||!j.keys.auth)throw new Error("This phone did not return a push subscription.");
 if(!window.faSb||!me)throw new Error("Sign in, then try the switch again.");
 const up=await window.faSb.from("push_subscriptions").upsert({user_id:me.user_id,endpoint:j.endpoint,p256dh:j.keys.p256dh,auth:j.keys.auth},{onConflict:"user_id,endpoint"}).select("endpoint");
 if(up.error)throw new Error(up.error.message||"Could not save this phone for pings.");
 const saved=Array.isArray(up.data)?up.data[0]:up.data;if(!saved)throw new Error("This phone was not saved. Stay signed in and try again.");
 return j.endpoint}
async function enablePush(){const where=phoneKind();if(where.ios&&!where.installed){setPing(false);pingNote("Add FasciApp to Home Screen to get pings");return}
 try{const key=vapidKey();if(!key)throw new Error("Message pings are not set up in this version.");
  const reg=await workerReg();let sub=await reg.pushManager.getSubscription();
  if(!sub)sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
  await saveSub(sub);setPing(true);pingNote("");
 }catch(e){setPing(false);pingNote(pingErr(e))}}
async function disablePush(){try{let endpoint="";
  if(typeof navigator!=="undefined"&&navigator.serviceWorker){const reg=await navigator.serviceWorker.getRegistration();const sub=reg&&await reg.pushManager.getSubscription();if(sub){endpoint=sub.endpoint;await sub.unsubscribe()}}
  if(window.faSb&&me){let q=window.faSb.from("push_subscriptions").delete().eq("user_id",me.user_id);if(endpoint)q=q.eq("endpoint",endpoint);const gone=await q;if(gone.error)throw new Error(gone.error.message||"Could not turn pings off.")}
  setPing(false);pingNote("");
 }catch(e){pingNote(pingErr(e))}}
function onPingTap(){const btn=document.getElementById("msgPingBtn");if(btn&&btn.getAttribute&&btn.getAttribute("aria-checked")==="true"){disablePush();return}
 const where=phoneKind();if(where.ios&&!where.installed){setPing(false);pingNote("Add FasciApp to Home Screen to get pings");return}
 if(typeof Notification==="undefined"||typeof Notification.requestPermission!=="function"){setPing(false);pingNote("Add FasciApp to Home Screen to get pings");return}
 if(Notification.permission==="denied"){setPing(false);pingNote("Allow notifications in iPhone Settings > FasciApp");return}
 if(Notification.permission==="granted"){enablePush();return}
 let settled=false;const done=p=>{if(settled)return;settled=true;if(p==="granted")enablePush();else{setPing(false);pingNote("Allow notifications in iPhone Settings > FasciApp")}};
 const asked=Notification.requestPermission(done);if(asked&&typeof asked.then==="function")asked.then(done).catch(e=>{setPing(false);pingNote(pingErr(e))})}
async function refreshPing(){const box=pingBox();if(!box)return;if(!me){box.hidden=true;return}box.hidden=false;
 const where=phoneKind();if(where.ios&&!where.installed){setPing(false);pingNote("Add FasciApp to Home Screen to get pings");return}
 if(typeof Notification==="undefined"){setPing(false);pingNote("Add FasciApp to Home Screen to get pings");return}
 if(Notification.permission==="denied"){setPing(false);pingNote("Allow notifications in iPhone Settings > FasciApp");return}
 if(Notification.permission!=="granted"||typeof navigator==="undefined"||!navigator.serviceWorker){setPing(false);pingNote("");return}
 try{const reg=await navigator.serviceWorker.getRegistration();const sub=reg&&reg.pushManager&&await reg.pushManager.getSubscription();
  if(!sub){setPing(false);pingNote("");return}
  let row=null,err="";if(window.faSb&&me){const got=await window.faSb.from("push_subscriptions").select("endpoint").eq("user_id",me.user_id).eq("endpoint",sub.endpoint).maybeSingle();if(got.error)err=got.error.message||"Could not read this phone.";else row=got.data}
  if(err){setPing(false);pingNote(err);return}
  if(!row){await saveSub(sub)}
  setPing(true);pingNote("");
 }catch(e){setPing(false);pingNote(pingErr(e))}}
function toolkitCard(note){
 const ref=(note.url.split("r=")[1]||"toolkit").slice(0,200);
 const heart=window.FA_KEEP?FA_KEEP.heart({kind:"toolkit",ref:ref,title:note.title,line:"Toolkit",url:note.url,source:"Toolkit"}):"";
 return '<div class="tkCard"><span class="myLabThumb ph" aria-hidden="true">▣</span><div><b>'+esc(note.title)+'</b><small>Toolkit</small></div><a class="gold" href="'+esc(note.url)+'">Open</a>'+heart+"</div>";
}
function paintPeople(){const box=$("#msgPeople"),rail=$("#msgAz"),find=$("#msgFind");if(!box)return;
 const q=String(find&&find.value||"").trim(),f=fold(q);
 const rows=directoryRows().filter(p=>!f||fold(p.name).includes(f));
 const groups=[];rows.forEach(p=>{const L=personLetter(p);let g=groups[groups.length-1];if(!g||g.L!==L)groups.push(g={L,rows:[]});g.rows.push(p)});
 const conv=$("#convs");if(conv)conv.hidden=!!q;
 box.innerHTML=groups.map(g=>`<div class="msgLet" id="msgL-${g.L==="#"?"num":g.L}">${esc(g.L)}</div>`+g.rows.map(personBtn).join("")).join("")||`<p class="muted">${q?"No one matches that search.":"No one to message yet."}</p>`;
 if(!rail)return;const have=new Set(groups.map(g=>g.L));
 rail.innerHTML=[..."ABCDEFGHIJKLMNOPQRSTUVWXYZ","#"].map(L=>`<button type="button" data-jump="${L}" class="${have.has(L)?"":"off"}" tabindex="-1">${L}</button>`).join("")}
function jumpLetter(clientY){const rail=$("#msgAz");if(!rail)return;const btns=[...rail.children];if(!btns.length)return;const r=rail.getBoundingClientRect();
 let i=Math.floor((clientY-r.top)/Math.max(r.height,1)*btns.length);i=Math.max(0,Math.min(btns.length-1,i));let btn=btns[i];
 if(btn.classList.contains("off")){for(let d=1;d<btns.length;d++){if(btns[i-d]&&!btns[i-d].classList.contains("off")){btn=btns[i-d];break}if(btns[i+d]&&!btns[i+d].classList.contains("off")){btn=btns[i+d];break}}}
 const L=btn.getAttribute("data-jump"),el=document.getElementById("msgL-"+(L==="#"?"num":L)),main=document.querySelector("main");
 if(el&&main){const top=el.getBoundingClientRect().top-main.getBoundingClientRect().top+main.scrollTop;main.scrollTo(0,Math.max(0,top-54))}}
function paintConvs(){const box=$("#convs");if(!box)return;
 const cs=convs();box.innerHTML=cs.map(c=>{const p=party(c.o);const sh=shareNote(c.last.body);const note=toolkitNote(c.last.body)||sh;const line=sh?"Shared: "+sh.title:note?note.title:c.last.body.slice(0,80);return `<div class="item conv" data-c="${esc(c.o)}"><div class="row">${av(p)}<div><b>${esc(p.name)}</b>${c.un?` <span class="badge">${c.un}</span>`:""}<br><small class=muted>${esc(line)}</small></div></div></div>`}).join("")||"<p class=muted>No messages yet. Open a practitioner on the map and tap Message.</p>";
 $$("#convs .conv").forEach(d=>d.onclick=()=>openChat(d.dataset.c))}
function renderInbox(){const box=$("#convs");
 if(!me){showDir(false);const ping=pingBox();if(ping)ping.hidden=true;box.innerHTML=`<div class="card center"><p>Sign in to see messages and chat with practitioners.</p><button type="button" class="gold big1" data-go="auth">Sign in</button></div>`;
  box.querySelector("[data-go]")&&(box.querySelector("[data-go]").onclick=()=>show("auth"));return}
 if(!MSG_OK){showDir(false);box.innerHTML="<p class=muted>Messaging is not available right now. Try again later.</p>";refreshPing();return}
 showDir(true);
 paintConvs();paintPeople();refreshPing();if(window.FA_BOOK)try{FA_BOOK.mountInbox()}catch(e){}
 loadClients().then(paintNames)}
let chatSession=null;
function openChat(id,session){pendingChat=null;chatWith=id;chatSession=session&&session.id?session:null;$("#chatName").textContent=nameOf(id);const sub=$("#chatSub");if(sub){sub.textContent=chatSession&&chatSession.label?chatSession.label:"Message in FasciApp · replies arrive in your Inbox";sub.classList.toggle("chatWhen",!!chatSession)}$("#chat").hidden=false;renderChat();$("#chatTxt").focus();loadClients().then(()=>{if(chatWith===id)paintNames()});
 // realtime only while this thread is open
 if(unsub)unsub();unsub=DB.onMsg?DB.onMsg(ev=>{const m=ev&&ev.new;if(m&&m.id){mergeMsg(m);saveMsgs();paintMsgs()}else pullMsgs()},me.user_id):null;start()}
function closeChat(){chatWith=null;chatSession=null;$("#chat").hidden=true;if(unsub){unsub();unsub=null}}
function renderChat(){if(!me||!chatWith)return;let all=msgs.filter(m=>(m.sender===chatWith&&m.recipient===me.user_id)||(m.recipient===chatWith&&m.sender===me.user_id));if(chatSession)all=all.filter(m=>m.session_id===chatSession.id);const l=all.slice(-30);
 const b=$("#chatLog");b.innerHTML=l.map(m=>{const tk=toolkitNote(m.body),sh=tk?null:shareNote(m.body),note=tk||sh;const body=tk?toolkitCard(tk):sh?shareCard(sh,m.sender===me.user_id):esc(m.body);return `<div class="bub ${m.sender===me.user_id?"me":"them"}${note?" card":""}${m.pending?" pend":""}${m.failed?" fail":""}">${body}<small>${m.failed?"Not sent · tap to retry":m.pending?"Sending…":new Date(m.created_at).toLocaleString([], {dateStyle:"short",timeStyle:"short"})}</small></div>`}).join("")||"<p class='muted center'>Say hello 👋</p>";b.scrollTop=b.scrollHeight;
 $$("#chatLog .bub.fail").forEach((d,i)=>d.onclick=()=>{const f=l.filter(m=>m.failed)[i];if(f){f.failed=false;sendNow(f);renderChat()}});
 const unread=l.filter(m=>m.sender===chatWith&&!m.read_at);if(unread.length){const now=new Date().toISOString();unread.forEach(m=>m.read_at=now);saveMsgs();
  const u=msgs.filter(m=>m.recipient===me.user_id&&!m.read_at).length,bd=$("#unread");bd.textContent=u;bd.hidden=!u;DB.markRead(chatWith).catch(()=>{})}}
function sendNow(tmp){tmp.pending=true;try{const pr=all().find(x=>x.user_id===tmp.recipient);if(pr&&window.FA_ev){const first=!msgs.some(m=>m!==tmp&&!m.failed&&(m.sender===tmp.recipient||m.recipient===tmp.recipient));FA_ev(first?"conversation_start":"message_sent",{pid:pr.id,source:"inbox"})}}catch(e){}DB.sendMsg(tmp.recipient,tmp.body,tmp.session_id).then(row=>{const i=msgs.indexOf(tmp);if(i>=0)msgs.splice(i,1);mergeMsg(row);saveMsgs();paintMsgs()})
 .catch(err=>{tmp.pending=false;tmp.failed=true;$("#chatErr").textContent="Could not send: "+err.message;paintMsgs()})}
function backInbox(){closeChat();if(typeof show==="function")show("inbox")}
const pingBtn=document.getElementById("msgPingBtn");if(pingBtn)pingBtn.onclick=onPingTap;
$("#chatBack").onclick=backInbox;
$("#chatX").onclick=backInbox;
$("#chatForm").onsubmit=e=>{e.preventDefault();const t=$("#chatTxt"),v=t.value.trim().slice(0,1000);if(!v||!chatWith)return;$("#chatErr").textContent="";
 const tmp={id:"tmp-"+Date.now()+Math.random(),sender:me.user_id,recipient:chatWith,body:v,session_id:chatSession?chatSession.id:null,created_at:new Date().toISOString(),read_at:null,pending:true};
 msgs.push(tmp);t.value="";renderChat();sendNow(tmp)};
// open thread without realtime: light 15 s poll; nothing runs when no thread is open
setInterval(()=>{if(chatWith&&!document.hidden&&!window.RT_OK)pullMsgs()},15000);
const find=$("#msgFind");if(find)find.addEventListener("input",()=>paintPeople());
const chatLog=$("#chatLog");if(chatLog)chatLog.addEventListener("click",e=>{const a=e.target.closest&&e.target.closest("[data-sh-open]");if(a&&openShared(a.getAttribute("href")))e.preventDefault()});
const peopleBox=$("#msgPeople");if(peopleBox)peopleBox.addEventListener("click",e=>{const b=e.target.closest(".msgPerson");if(b)openChat(b.dataset.c)});
const rail=$("#msgAz");if(rail){const go=y=>{if(y==null)return;jumpLetter(y)};
 rail.addEventListener("touchstart",e=>{if(!e.touches[0])return;e.preventDefault();go(e.touches[0].clientY)},{passive:false});
 rail.addEventListener("touchmove",e=>{if(!e.touches[0])return;e.preventDefault();go(e.touches[0].clientY)},{passive:false});
 rail.addEventListener("pointerdown",e=>{if(e.pointerType==="touch")return;rail.setPointerCapture&&rail.setPointerCapture(e.pointerId);go(e.clientY)});
 rail.addEventListener("pointermove",e=>{if(e.pointerType==="touch"||!(e.buttons&1))return;go(e.clientY)})}
function personBtn(p){return `<button type="button" class="msgPerson" data-c="${esc(p.user_id)}">${av({name:p.name,photo:p.photo})}<b>${esc(p.name)}</b></button>`}
function recentIds(){
 const ids=[];
 (msgs||[]).forEach(m=>{const o=m.sender===me.user_id?m.recipient:m.sender;if(o&&o!==me.user_id&&ids.indexOf(o)<0)ids.push(o)});
 return ids.slice(0,8);
}
function paintPicker(box, q){
 const rows=directoryRows().filter(p=>!q||fold(p.name).includes(fold(q)));
 if(q){box.innerHTML=rows.map(personBtn).join("")||'<p class="muted">No one matches that search.</p>';return}
 const recent=recentIds().map(id=>rows.find(p=>p.user_id===id)).filter(Boolean);
 const skip=new Set(recent.map(p=>p.user_id));
 const clients=rows.filter(p=>p.kind==="client"&&!skip.has(p.user_id));
 clients.forEach(p=>skip.add(p.user_id));
 const rest=rows.filter(p=>!skip.has(p.user_id));
 const groups=[];rest.forEach(p=>{const L=personLetter(p);let g=groups[groups.length-1];if(!g||g.L!==L)groups.push(g={L,rows:[]});g.rows.push(p)});
 let html="";
 if(recent.length)html+='<div class="msgLet">Recent</div>'+recent.map(personBtn).join("");
 if(clients.length)html+='<div class="msgLet">Clients</div>'+clients.map(personBtn).join("");
 html+=groups.map(g=>`<div class="msgLet">${esc(g.L)}</div>`+g.rows.map(personBtn).join("")).join("");
 box.innerHTML=html||'<p class="muted">No one to message yet.</p>';
}
function sendToolkit(item){
 if(!item||!item.url)return;
 const open=()=>{
  const old=document.getElementById("tkPick");if(old)old.remove();
  const d=document.createElement("div");d.id="tkPick";d.className="ptPop";
  d.innerHTML='<div class="ptPopDim" data-px></div><div class="ptPopBox" role="dialog" aria-modal="true" aria-label="Send in FasciApp"><div class="ptPopTop"><b>Send in FasciApp</b><button type="button" class="ptPopX" data-px aria-label="Close">✕</button></div><input class="msgFind" type="search" placeholder="Search people" aria-label="Search people" autocomplete="off" enterkeyhint="search"><div class="tkPickList"></div></div>';
  document.body.appendChild(d);
  const list=d.querySelector(".tkPickList"),find=d.querySelector(".msgFind");
  const draw=()=>paintPicker(list, String(find.value||"").trim());
  draw();find.addEventListener("input",draw);
  d.addEventListener("click",e=>{
   if(e.target.closest("[data-px]")){d.remove();return}
   const b=e.target.closest(".msgPerson");if(!b)return;
   const body=toolkitText(item.title, item.url);
   b.disabled=true;
   DB.sendMsg(b.dataset.c, body).then(row=>{mergeMsg(row);saveMsgs();paintMsgs();if(window.showToast)showToast("Sent");d.remove()})
   .catch(()=>{b.disabled=false;if(window.showToast)showToast("Could not send")});
  });
 };
 if(!(me&&me.user_id)){if(window.faOpenLogin)faOpenLogin("Sign in to send this in FasciApp.");return}
 loadClients().then(open);
}
window.FA_INBOX={openChat,closeChat,renderInbox:()=>{renderInbox();start()},start,messagePeople,mergePeople,paintNames,toolkitNote,toolkitText,notePreview,shouldPing,sendToolkit,shareNote};
})();
