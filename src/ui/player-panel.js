import {state} from '../core/state.js';
import {loadImageAsset} from '../images/image-loader.js';

const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const img=o=>o?.image?.url||o?.thumbnailImage?.url||o?.originalImage?.url||o?.url||'';
const list=v=>Array.isArray(v)?v.filter(Boolean):v?[v]:[];

function nameplateHTML(p){
 const plate=p.nameplate||{},background=plate.background||{},backgroundUrl=background.image?.url,badges=plate.badges||[];
 const titles=list(p.byname).map(t=>typeof t==='string'?t:t?.name||'').filter(Boolean);
 const color=background.textColor;
 const textColor=color&&[color.r,color.g,color.b].every(Number.isFinite)?`rgba(${Math.round(color.r*255)},${Math.round(color.g*255)},${Math.round(color.b*255)},${Number.isFinite(color.a)?color.a:1})`:'#fff';
 return `<div class="nameplate-preview">${backgroundUrl?`<img class="nameplate-bg" data-load-priority="0" src="${esc(backgroundUrl)}" alt="">`:''}<div class="nameplate-content" style="color:${textColor}">${titles.length?`<div class="nameplate-titles">${titles.map(t=>`<span>${esc(t)}</span>`).join('')}</div>`:''}<b class="nameplate-player-name">${esc(p.name||'')}</b>${p.nameId!==undefined&&p.nameId!==null&&p.nameId!==''?`<small class="nameplate-player-number">#${esc(p.nameId)}</small>`:''}</div><div class="nameplate-badges">${badges.map(b=>img(b)?`<img data-load-priority="0" src="${esc(img(b))}" alt="">`:'').join('')}</div></div>`;
}
function nameplateHTML(p){
 const nameplate=p.nameplate?.background?.image?.url,badges=p.nameplate?.badges||[];
 if(!nameplate&&!badges.length)return '';
 return `<div class="nameplate-preview">${nameplate?`<img class="nameplate-bg" data-load-priority="0" src="${esc(nameplate)}" alt="">`:''}${badges.map(b=>img(b)?`<img data-load-priority="0" src="${esc(img(b))}" alt="">`:'').join('')}</div>`;
}
function gearHTML(p){
 const gear=[p.headGear,p.clothingGear,p.shoesGear].filter(Boolean);
 return gear.map(g=>`<div class="gear-detail"><div class="boss-item">${img(g)?`<img data-load-priority="3" src="${esc(img(g))}" alt="">`:''}<b>${esc(g.name||'')}</b></div><div class="gear-powers">${[g.primaryGearPower,...(g.additionalGearPowers||[])].filter(Boolean).map(power=>`<span title="${esc(power.name)}"><img data-load-priority="3" src="${esc(img(power))}" alt="">${esc(power.name)}</span>`).join('')}</div></div>`).join('');
}
function weaponRows(weapons,priority=1){
 const unique=[],seen=new Set();
 for(const w of list(weapons)){const key=w?.id||w?.name||img(w);if(!key||seen.has(key))continue;seen.add(key);unique.push(w);}
 return unique.map(w=>`<div class="player-row player-detail-weapon">${img(w)?`<img data-load-priority="${priority}" src="${esc(img(w))}" alt="">`:''}<b>${esc(w?.name||'情報なし')}</b></div>`).join('')||'<div class="muted">情報なし</div>';
}
function specialIcons(specials,showNames=false){
 const unique=[],seen=new Set();
 for(const s of list(specials)){const key=s?.id||s?.name||img(s);if(!key||seen.has(key))continue;seen.add(key);unique.push(s);}
 return unique.map(s=>{
  const image=img(s),name=s?.name||'';
  if(!image&&!name)return '';
  return `<span class="player-special-item">${image?`<img class="player-special-icon" data-load-priority="2" src="${esc(image)}" alt="${esc(name||'スペシャル')}" title="${esc(name)}">`:''}${showNames&&name?`<b>${esc(name)}</b>`:''}</span>`;
 }).join('');
}
function battleStats(p){
 const r=p.result||p;
 return `<section class="detail-section"><h3>戦績</h3><div class="kv-grid">${[['キル',r.kill??p.killCount],['アシスト',r.assist??p.assistCount],['デス',r.death??p.deathCount],['SP',r.special??p.specialCount],['塗り',p.paint]].map(([label,value])=>`<div class="kv"><b>${value??'—'}</b><small>${label}</small></div>`).join('')}</div></section>`;
}
function salmonStats(member){
 return `<section class="detail-section"><div class="player-stats-inline">${[['egg_alt','金イクラ',member.goldenDeliverCount],['egg','赤イクラ',member.deliverCount],['skull','デス',member.rescuedCount],['healing','救助',member.rescueCount]].map(([icon,label,value])=>`<span><i class="material-symbols-rounded">${icon}</i><b>${value??'—'}</b><small>${label}</small></span>`).join('')}</div></section>`;
}
function makePanelHTML(info){
 const p=info.player||{},member=info.member||{},battle=info.kind==='battle';
 const weapons=battle?[p.weapon]:list(info.weapons?.length?info.weapons:member.weapons);
 const specials=battle?[p.weapon?.specialWeapon||p.weapon?.special||p.specialWeapon]:list(info.specials?.length?info.specials:member.specialWeapon);
 const weaponHTML=`<section class="detail-section"><h3>ブキ</h3>${weaponRows(weapons,1)}${battle&&p.weapon?.subWeapon?`<div class="player-row">${img(p.weapon.subWeapon)?`<img data-load-priority="1" src="${esc(img(p.weapon.subWeapon))}" alt="">`:''}<b>${esc(p.weapon.subWeapon.name||'')}</b></div>`:''}${specials.some(s=>s?.name||img(s))?`<div class="player-specials">${specialIcons(specials,true)}</div>`:''}</section>`;
 return `<button class="icon-button player-panel-close" data-close-player aria-label="プレイヤー詳細を閉じる"><span class="material-symbols-rounded">close</span></button><div style="clear:both"></div>${nameplateHTML(p)}<div class="eyebrow" style="margin-top:18px">PLAYER</div>${battle?`<section class="detail-section"><h3>ギア</h3>${gearHTML(p)||'—'}</section>`:''}${weaponHTML}${battle?battleStats(p):salmonStats(member)}`;
}
function trimPlayerCache(){
 // Evict least-recently-used entries only when the browser exposes heap pressure.
 const memory=globalThis.performance?.memory;
 if(!memory?.jsHeapSizeLimit||memory.usedJSHeapSize/memory.jsHeapSizeLimit<0.82)return;
 const entries=[...state.playerCache.entries()].sort((a,b)=>(a[1].openedAt||0)-(b[1].openedAt||0));
 const removeCount=Math.max(1,Math.ceil(entries.length*0.2));
 for(const [key] of entries.slice(0,removeCount))state.playerCache.delete(key);
}

const playerQueue=[];
const playerJobs=new Map();
let activePlayers=0;
let currentPlayerKey=null;
const MAX_ACTIVE_PLAYERS=2;

function preparePlayerImages(panel){
 const nodes=[...panel.querySelectorAll('img[src^="http"]')];
 for(const node of nodes){
  if(node.dataset.playerPrepared)continue;
  node.dataset.playerPrepared='1';
  node.dataset.playerImageUrl=node.getAttribute('src');
  node.removeAttribute('src');
  node.dataset.playerImageState='queued';
  node.loading='eager';
  const status=document.createElement('span');
  status.className='player-image-status';
  status.innerHTML='<span class="material-symbols-rounded">schedule</span> 待機中';
  status.setAttribute('aria-live','polite');
  const retry=document.createElement('button');
  retry.type='button';retry.className='player-image-retry';retry.textContent='再試行';retry.hidden=true;
  retry.addEventListener('click',()=>retryPlayerImage(node));
  node.insertAdjacentElement('afterend',status);
  status.insertAdjacentElement('afterend',retry);
 }
}
function setImageState(node,state,message){
 node.dataset.playerImageState=state;
 const status=node.nextElementSibling?.classList.contains('player-image-status')?node.nextElementSibling:null;
 const retry=status?.nextElementSibling?.classList.contains('player-image-retry')?status.nextElementSibling:null;
 if(status){const icons={queued:'schedule',loading:'progress_activity',error:'error'};status.innerHTML=message?`<span class="material-symbols-rounded">${icons[state]||'info'}</span> ${message.replace(/^[◌!◷]\s*/, '')}`:'';status.className=`player-image-status ${state}`;}
 if(retry)retry.hidden=state!=='error';
}
async function loadOnePlayerImage(node){
 const url=node.dataset.playerImageUrl;
 if(!url||node.dataset.playerImageState==='loaded')return;
 setImageState(node,'loading','読み込み中');
 try{
  const src=await loadImageAsset(url);
  if(node.isConnected){node.src=src;setImageState(node,'loaded','');node.classList.add('player-image-fade');}
 }catch{
  // Some image hosts allow ordinary <img> display but block CORS fetches.
  // Fall back to the browser's native image request before declaring failure.
  try{
   await new Promise((resolve,reject)=>{
    const done=()=>{cleanup();resolve();},fail=()=>{cleanup();reject(new Error('image load failed'));};
    const cleanup=()=>{node.removeEventListener('load',done);node.removeEventListener('error',fail);};
    node.addEventListener('load',done,{once:true});node.addEventListener('error',fail,{once:true});
    node.removeAttribute('src');node.src=url;
    if(node.complete&&node.naturalWidth>0)done();
   });
   if(node.isConnected){setImageState(node,'loaded','');node.classList.add('player-image-fade');}
  }catch{if(node.isConnected)setImageState(node,'error','読み込み失敗');}
 }
}
async function runPlayerJob(job){
 job.status='active';activePlayers++;
 try{
  // A started job keeps its original nodes even if the panel closes or changes.
  while(job.nodes.length){
   job.nodes.sort((a,b)=>Number(a.dataset.loadPriority||5)-Number(b.dataset.loadPriority||5));
   const next=job.nodes.shift();
   if(!next||next.dataset.playerImageState==='loaded'||next.dataset.playerImageState==='error')continue;
   await loadOnePlayerImage(next);
  }
 }finally{
  activePlayers--;
  playerJobs.delete(job.key);
  pumpPlayerJobs();
 }
}
function pumpPlayerJobs(){
 while(activePlayers<MAX_ACTIVE_PLAYERS&&playerQueue.length){
  const job=playerQueue.shift();
  if(job.cancelled)continue;
  runPlayerJob(job);
 }
}
function enqueuePlayerJob(key,panel){
 const nodes=[...panel.querySelectorAll('img[data-player-prepared="1"]')];
 const existing=playerJobs.get(key);
 if(existing){existing.panel=panel;existing.nodes.push(...nodes);return;}
 const job={key,panel,nodes,status:'queued',cancelled:false};
 playerJobs.set(key,job);
 // Most recently opened player goes to the front of the waiting queue.
 playerQueue.unshift(job);
 pumpPlayerJobs();
}
function cancelQueuedPlayerJob(key){
 const job=playerJobs.get(key);
 if(job?.status!=='queued')return;
 job.cancelled=true;
 playerJobs.delete(key);
 const index=playerQueue.indexOf(job);
 if(index>=0)playerQueue.splice(index,1);
}
async function retryPlayerImage(node){
 if(node.dataset.playerImageState==='loading')return;
 const retry=node.nextElementSibling?.nextElementSibling;
 if(retry){retry.disabled=true;retry.textContent='読み込み中…';}
 node.dataset.playerImageState='queued';
 await loadOnePlayerImage(node);
 if(retry?.isConnected){retry.disabled=false;retry.textContent='再試行';}
}

export function openPlayer(encoded){
 let info;try{info=JSON.parse(decodeURIComponent(encoded));}catch{return;}
 const p=info.player||{},fallback=p.name||p.byname||`player-${info.playerIndex??'unknown'}`;
 const key=`${info.recordId}:${p.id||fallback}`;
 const panel=document.getElementById('player-panel')||document.createElement('div');
 if(currentPlayerKey&&currentPlayerKey!==key)cancelQueuedPlayerJob(currentPlayerKey);
 currentPlayerKey=key;
 panel.id='player-panel';panel.className='player-panel';
 let cached=state.playerCache.get(key);
 if(!cached?.html){cached={html:makePanelHTML(info),info,openedAt:Date.now()};state.playerCache.set(key,cached);}
 else cached.openedAt=Date.now();
 panel.innerHTML=cached.html;
 preparePlayerImages(panel);
 let touchStart=0;
 panel.ontouchstart=e=>{touchStart=panel.scrollTop===0?(e.touches[0]?.clientY||0):0;};
 panel.ontouchend=e=>{const end=e.changedTouches[0]?.clientY||0;if(touchStart&&end-touchStart>100&&panel.scrollTop===0)closePlayerPanel();};
 document.body.append(panel);
 requestAnimationFrame(()=>panel.classList.add('open'));
 panel.querySelector('[data-close-player]').onclick=closePlayerPanel;
 trimPlayerCache();
 enqueuePlayerJob(key,panel);
}
export function closePlayerPanel(){
 const panel=document.getElementById('player-panel');
 if(currentPlayerKey)cancelQueuedPlayerJob(currentPlayerKey);
 currentPlayerKey=null;
 panel?.classList.remove('open');
}
