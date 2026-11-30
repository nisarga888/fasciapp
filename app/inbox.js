// FasciApp Inbox — lazy-loaded by app.js only when Inbox/Message is opened.
// Uses app.js globals (me, msgs, chatWith, unsub, DB, $, $$, esc, av, all, show).
(function(){
const nameOf=id=>{const p=all().find(x=>x.user_id===id);return p?p.name:"FasciApp member"};
const MKEY=()=>"fa_msgs_"+(me&&me.user_id);
function saveMsgs(){try{localStorage.setItem(MKEY(),JSON.stringify(msgs.filter(m=>!m.pending).slice(-300)))}catch(e){}}
function paintMsgs(){if(!me)return;const un=msgs.filter(m=>m.recipient===me.user_id&&!m.read_at).length;const b=$("#unread");b.textContent=un;b.hidden=!un;
 if(chatWith)renderChat();if($("#inbox").classList.contains("active"))renderInbox()}
function mergeMsg(m){if(!m||!m.id)return;const i=msgs.findIndex(x=>x.id===m.id);if(i>=0)msgs[i]={...msgs[i],...m};
 else{const t=msgs.findIndex(x=>x.pending&&x.sender===m.sender&&x.recipient===m.recipient&&x.body===m.body);if(t>=0)msgs[t]=m;else msgs.push(m)}
 msgs.sort((a,b)=>a.created_at.localeCompare(b.created_at))}
async function start(){if(!me)return;if(msgUid!==me.user_id){try{msgs=JSON.parse(localStorage.getItem(MKEY())||"[]")}catch(e){msgs=[]}msgUid=me.user_id}
 if(msgs.length)paintMsgs();await pullMsgs()}
async function pullMsgs(){if(!MSG_OK||!me)return;lastPull=Date.now();let got;try{got=await DB.msgs()}catch(e){return}
 const pend=msgs.filter(m=>m.pending);msgs=got;pend.forEach(p=>{if(!msgs.some(m=>m.sender===p.sender&&m.recipient===p.recipient&&m.body===p.body))msgs.push(p)});
 saveMsgs();paintMsgs()}
function convs(){const c={};msgs.forEach(m=>{const o=m.sender===me.user_id?m.recipient:m.sender;(c[o]=c[o]||[]).push(m)});
 return Object.entries(c).map(([o,l])=>({o,last:l[l.length-1],un:l.filter(m=>m.recipient===me.user_id&&!m.read_at).length})).sort((a,b)=>b.last.created_at.localeCompare(a.last.created_at))}
function showDir(on){["msgFindWrap","msgDir","msgAz"].forEach(id=>{const n=document.getElementById(id);if(n)n.hidden=!on});const c=$("#convs");if(c&&!on)c.hidden=false}
function personName(p){const n=String(p&&p.name||"").trim();return n||String(p&&p.practice_name||"").trim()||"FasciApp member"}
function personLetter(p){const ch=String(azKey(p)||"").charAt(0).toLocaleUpperCase();return /^[A-Z]$/.test(ch)?ch:"#"}
function messagePeople(){const mine=me&&me.user_id,seen=new Set();
 return all().filter(p=>p&&p.user_id&&p.user_id!==mine&&p.consent!==false&&!p.admin_hidden).sort((a,b)=>azKey(a).localeCompare(azKey(b),undefined,{sensitivity:"base"})).filter(p=>seen.has(p.user_id)?false:(seen.add(p.user_id),true))}
function paintPeople(){const box=$("#msgPeople"),rail=$("#msgAz"),find=$("#msgFind");if(!box)return;
 const q=String(find&&find.value||"").trim(),f=fold(q);
 const rows=messagePeople().filter(p=>!f||fold(personName(p)+" "+(p.name||"")+" "+(p.practice_name||"")).includes(f));
 const groups=[];rows.forEach(p=>{const L=personLetter(p);let g=groups[groups.length-1];if(!g||g.L!==L)groups.push(g={L,rows:[]});g.rows.push(p)});
 const conv=$("#convs");if(conv)conv.hidden=!!q;
 box.innerHTML=groups.map(g=>`<div class="msgLet" id="msgL-${g.L==="#"?"num":g.L}">${esc(g.L)}</div>`+g.rows.map(p=>{const name=personName(p);return `<button type="button" class="msgPerson" data-c="${esc(p.user_id)}">${av({name:name,photo:p.photo})}<b>${esc(name)}</b></button>`}).join("")).join("")||`<p class="muted">${q?"No one matches that search.":"No one to message yet."}</p>`;
 if(!rail)return;const have=new Set(groups.map(g=>g.L));
 rail.innerHTML=[..."ABCDEFGHIJKLMNOPQRSTUVWXYZ","#"].map(L=>`<button type="button" data-jump="${L}" class="${have.has(L)?"":"off"}" tabindex="-1">${L}</button>`).join("")}
function jumpLetter(clientY){const rail=$("#msgAz");if(!rail)return;const btns=[...rail.children];if(!btns.length)return;const r=rail.getBoundingClientRect();
 let i=Math.floor((clientY-r.top)/Math.max(r.height,1)*btns.length);i=Math.max(0,Math.min(btns.length-1,i));let btn=btns[i];
 if(btn.classList.contains("off")){for(let d=1;d<btns.length;d++){if(btns[i-d]&&!btns[i-d].classList.contains("off")){btn=btns[i-d];break}if(btns[i+d]&&!btns[i+d].classList.contains("off")){btn=btns[i+d];break}}}
 const L=btn.getAttribute("data-jump"),el=document.getElementById("msgL-"+(L==="#"?"num":L)),main=document.querySelector("main");
 if(el&&main){const top=el.getBoundingClientRect().top-main.getBoundingClientRect().top+main.scrollTop;main.scrollTo(0,Math.max(0,top-54))}}
function renderInbox(){const box=$("#convs");
 if(!me){showDir(false);box.innerHTML=`<div class="card center"><p>Sign in to see messages and chat with practitioners.</p><button type="button" class="gold big1" data-go="auth">Sign in</button></div>`;
  box.querySelector("[data-go]")&&(box.querySelector("[data-go]").onclick=()=>show("auth"));return}
 if(!MSG_OK){showDir(false);box.innerHTML="<p class=muted>Messaging is not available right now. Try again later.</p>";return}
 showDir(true);
 const cs=convs();box.innerHTML=cs.map(c=>{const p=all().find(x=>x.user_id===c.o)||{name:nameOf(c.o)};return `<div class="item conv" data-c="${esc(c.o)}"><div class="row">${av(p)}<div><b>${esc(p.name||nameOf(c.o))}</b>${c.un?` <span class="badge">${c.un}</span>`:""}<br><small class=muted>${esc(c.last.body.slice(0,80))}</small></div></div></div>`}).join("")||"<p class=muted>No messages yet. Open a practitioner on the map and tap Message.</p>";
 $$("#convs .conv").forEach(d=>d.onclick=()=>openChat(d.dataset.c));paintPeople()}
function openChat(id){pendingChat=null;chatWith=id;$("#chatName").textContent=nameOf(id);$("#chat").hidden=false;renderChat();$("#chatTxt").focus();
 // realtime only while this thread is open
 if(unsub)unsub();unsub=DB.onMsg?DB.onMsg(ev=>{const m=ev&&ev.new;if(m&&m.id){mergeMsg(m);saveMsgs();paintMsgs()}else pullMsgs()},me.user_id):null;start()}
function closeChat(){chatWith=null;$("#chat").hidden=true;if(unsub){unsub();unsub=null}}
function renderChat(){if(!me||!chatWith)return;const all=msgs.filter(m=>(m.sender===chatWith&&m.recipient===me.user_id)||(m.recipient===chatWith&&m.sender===me.user_id));const l=all.slice(-30);
 const b=$("#chatLog");b.innerHTML=l.map(m=>`<div class="bub ${m.sender===me.user_id?"me":"them"}${m.pending?" pend":""}${m.failed?" fail":""}">${esc(m.body)}<small>${m.failed?"Not sent · tap to retry":m.pending?"Sending…":new Date(m.created_at).toLocaleString([], {dateStyle:"short",timeStyle:"short"})}</small></div>`).join("")||"<p class='muted center'>Say hello 👋</p>";b.scrollTop=b.scrollHeight;
 $$("#chatLog .bub.fail").forEach((d,i)=>d.onclick=()=>{const f=l.filter(m=>m.failed)[i];if(f){f.failed=false;sendNow(f);renderChat()}});
 const unread=l.filter(m=>m.sender===chatWith&&!m.read_at);if(unread.length){const now=new Date().toISOString();unread.forEach(m=>m.read_at=now);saveMsgs();
  const u=msgs.filter(m=>m.recipient===me.user_id&&!m.read_at).length,bd=$("#unread");bd.textContent=u;bd.hidden=!u;DB.markRead(chatWith).catch(()=>{})}}
function sendNow(tmp){tmp.pending=true;try{const pr=all().find(x=>x.user_id===tmp.recipient);if(pr&&window.FA_ev){const first=!msgs.some(m=>m!==tmp&&!m.failed&&(m.sender===tmp.recipient||m.recipient===tmp.recipient));FA_ev(first?"conversation_start":"message_sent",{pid:pr.id,source:"inbox"})}}catch(e){}DB.sendMsg(tmp.recipient,tmp.body).then(row=>{const i=msgs.indexOf(tmp);if(i>=0)msgs.splice(i,1);mergeMsg(row);saveMsgs();paintMsgs()})
 .catch(err=>{tmp.pending=false;tmp.failed=true;$("#chatErr").textContent="Could not send: "+err.message;paintMsgs()})}
$("#chatX").onclick=closeChat;
$("#chatForm").onsubmit=e=>{e.preventDefault();const t=$("#chatTxt"),v=t.value.trim().slice(0,1000);if(!v||!chatWith)return;$("#chatErr").textContent="";
 const tmp={id:"tmp-"+Date.now()+Math.random(),sender:me.user_id,recipient:chatWith,body:v,created_at:new Date().toISOString(),read_at:null,pending:true};
 msgs.push(tmp);t.value="";renderChat();sendNow(tmp)};
// open thread without realtime: light 15 s poll; nothing runs when no thread is open
setInterval(()=>{if(chatWith&&!document.hidden&&!window.RT_OK)pullMsgs()},15000);
const find=$("#msgFind");if(find)find.addEventListener("input",()=>paintPeople());
const peopleBox=$("#msgPeople");if(peopleBox)peopleBox.addEventListener("click",e=>{const b=e.target.closest(".msgPerson");if(b)openChat(b.dataset.c)});
const rail=$("#msgAz");if(rail){const go=y=>{if(y==null)return;jumpLetter(y)};
 rail.addEventListener("touchstart",e=>{if(!e.touches[0])return;e.preventDefault();go(e.touches[0].clientY)},{passive:false});
 rail.addEventListener("touchmove",e=>{if(!e.touches[0])return;e.preventDefault();go(e.touches[0].clientY)},{passive:false});
 rail.addEventListener("pointerdown",e=>{if(e.pointerType==="touch")return;rail.setPointerCapture&&rail.setPointerCapture(e.pointerId);go(e.clientY)});
 rail.addEventListener("pointermove",e=>{if(e.pointerType==="touch"||!(e.buttons&1))return;go(e.clientY)})}
window.FA_INBOX={openChat,closeChat,renderInbox:()=>{renderInbox();start()},start,messagePeople};
})();
