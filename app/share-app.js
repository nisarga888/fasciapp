// FasciApp "Share in FasciApp" picker. Lazy-loaded by app.js when someone taps
// the button in a share sheet. A share is a normal inbox message (title, link,
// optional note), so the recipient gets it in Inbox with the unread badge, and
// the existing message push. Members come from fa_search_members, which returns
// id, name, small photo and role only. No emails, no phone numbers.
(function(){
const MAX_TO=5, MIN_Q=2;
const E=s=>String(s==null?"":s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
function ini(n){const p=String(n||"").trim().split(/\s+/).filter(Boolean);return ((p[0]||"?")[0]+(p.length>1?p[p.length-1][0]:"")).toUpperCase()}
function avatar(p){const ph=p.photo||dirPhoto(p.id);return ph?'<img class="av" src="'+E(ph)+'" alt="">':'<span class="av">'+E(ini(p.name))+"</span>"}
function dirPhoto(id){try{const x=(typeof all==="function"?all():[]).find(q=>q&&q.user_id===id);return x&&x.photo||""}catch(e){return ""}}
function thumb(model){
 const c=window.FA_LAB&&FA_LAB.coverSrc?FA_LAB.coverSrc({cover:model.cover}):"";
 return c?'<img src="'+E(c)+'" alt="">':'<span class="labAuthIc" aria-hidden="true">'+(window.FA_LAB?FA_LAB.shareIconHtml():"")+"</span>";
}
function typeOf(model){try{const path=String(model.url||"").replace(/^https:\/\/fasciapp\.app\/?/,"").split("?")[0].split("/").filter(Boolean);return window.FA_LAB&&path.length>1?FA_LAB.shareType(model.url):""}catch(e){return ""}}
function rpc(q,limit){
 const sb=window.faSb;if(!sb||!sb.rpc)return Promise.reject(new Error("no client"));
 return sb.rpc("fa_search_members",{p_q:q,p_limit:limit}).then(r=>{if(r.error)throw r.error;return Array.isArray(r.data)?r.data:[]});
}
function friendly(e){const m=String(e&&e.message||e||"");if(/many|limit|wait/i.test(m))return "You have sent a lot just now. Please wait a little and try again.";return "Could not send. Please try again."}

function open(model){
 if(!model||!model.url||!window.DB||!DB.sendMsg)return;
 const old=document.getElementById("shareApp");if(old)old.remove();
 const sel=new Map();let rows=[],tok=0,timer=0,sending=false,mode="recent",hint="Searching…";
 const d=document.createElement("div");d.id="shareApp";d.className="ptPop";
 const kind=typeOf(model);
 d.innerHTML='<div class="ptPopDim" data-x></div><div class="ptPopBox saBox" role="dialog" aria-modal="true" aria-label="Share in FasciApp">'
  +'<div class="ptPopTop"><b>Share in FasciApp</b><button type="button" class="ptPopX" data-x aria-label="Close">✕</button></div>'
  +'<div class="labPreview">'+thumb(model)+'<span>'+(kind?'<small class="labAuthEyebrow">'+E(kind)+"</small>":"")+"<b>"+E(model.title||"FasciApp")+"</b></span></div>"
  +'<input class="msgFind saFind" type="search" placeholder="Search members by name" aria-label="Search members by name" autocomplete="off" enterkeyhint="search" maxlength="40">'
  +'<div class="saSel" hidden></div>'
  +'<div class="saList tkPickList" role="listbox" aria-multiselectable="true"></div>'
  +'<input class="saNote" type="text" maxlength="200" placeholder="Add a short note (optional)" aria-label="Short note" autocomplete="off">'
  +'<p class="saErr" role="status" hidden></p>'
  +'<button type="button" class="gold big1 saSend" disabled>Send</button></div>';
 document.body.appendChild(d);
 const $q=s=>d.querySelector(s);
 const find=$q(".saFind"),list=$q(".saList"),chips=$q(".saSel"),note=$q(".saNote"),err=$q(".saErr"),send=$q(".saSend");
 function say(t){err.hidden=!t;err.textContent=t||""}
 function paintBtn(){const n=sel.size;send.disabled=!n||sending;send.textContent=sending?"Sending…":n>1?"Send to "+n+" people":n?"Send to "+[...sel.values()][0].name.split(" ")[0]:"Send";
  chips.hidden=!n;chips.innerHTML=[...sel.values()].map(p=>'<button type="button" class="saChip" data-id="'+E(p.id)+'" aria-label="Remove '+E(p.name)+'">'+E(p.name)+" ✕</button>").join("")}
 function paintList(){
  if(hint){list.innerHTML='<p class="muted saHint">'+E(hint)+"</p>";return}
  const head=mode==="recent"?'<div class="msgLet">Recent</div>':"";
  list.innerHTML=head+rows.map(p=>{const on=sel.has(p.id);
   return '<button type="button" class="msgPerson saRow'+(on?" on":"")+'" role="option" aria-selected="'+(on?"true":"false")+'" data-id="'+E(p.id)+'">'+avatar(p)+'<span class="saWho"><b>'+E(p.name)+"</b>"+(p.role==="practitioner"?"<small>Practitioner</small>":"")+'</span><i class="saTick" aria-hidden="true">'+(on?"✓":"")+"</i></button>"}).join("")}
 async function run(){
  const q=String(find.value||"").trim(),my=++tok;
  const searching=q.length>=MIN_Q;mode=searching?"search":"recent";
  try{
   const got=await rpc(searching?q:"",searching?20:8);
   if(my!==tok)return;
   rows=got.filter(r=>r&&r.id&&r.name).map(r=>({id:r.id,name:String(r.name).slice(0,80),photo:String(r.photo||""),role:r.role==="practitioner"?"practitioner":"member"}));
   hint=rows.length?"":(searching?"No one matches that search.":"Type at least 2 letters to find a member.");
   paintList();
  }catch(e){if(my===tok){hint="Member search isn't available right now.";paintList()}}
 }
 find.addEventListener("input",()=>{clearTimeout(timer);const q=String(find.value||"").trim();if(q.length&&q.length<MIN_Q){tok++;mode="recent";hint="Type at least 2 letters to find a member.";paintList();return}timer=setTimeout(run,q?220:0)});
 d.addEventListener("keydown",e=>{if(e.key==="Escape")d.remove()});
 d.addEventListener("click",async e=>{
  if(e.target.closest("[data-x]")){d.remove();return}
  const chip=e.target.closest(".saChip");if(chip){sel.delete(chip.dataset.id);paintBtn();paintList();return}
  const row=e.target.closest(".saRow");
  if(row){const id=row.dataset.id;if(sel.has(id))sel.delete(id);else{if(sel.size>=MAX_TO){say("You can pick up to "+MAX_TO+" people at a time.");return}const p=rows.find(x=>x.id===id);if(p)sel.set(id,p)}say("");paintBtn();paintList();return}
  if(e.target.closest(".saSend")&&!sending&&sel.size){
   sending=true;say("");paintBtn();
   const body=FA_LAB.shareBody(model,note.value);
   const ok=[],bad=[];let last=null;
   for(const p of sel.values()){try{await DB.sendMsg(p.id,body);ok.push(p)}catch(er){bad.push(p);last=er}}
   sending=false;
   if(window.FA_INBOX&&FA_INBOX.start){try{FA_INBOX.start()}catch(er){}}
   if(ok.length){
    const who=ok.length===1?ok[0].name:ok[0].name+" and "+(ok.length-1)+" more";
    if(window.showToast)showToast(bad.length?"Sent to "+who+". Not sent to "+bad.map(p=>p.name).join(", "):"Sent to "+who);
    d.remove();return}
   paintBtn();say(friendly(last));
  }
 });
 paintBtn();paintList();run();
 setTimeout(()=>{try{find.focus()}catch(e){}},60);
}
window.FA_SHARE_APP={open,MAX_TO,MIN_Q};
})();
