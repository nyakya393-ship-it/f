import {normalizeText} from '../import/json-parser.js';
import {isFavorite,favoriteIds} from '../database/favorites.js';
const searchCache=new WeakMap();
const filterCache=new WeakMap();
const cardCache=new WeakMap();
function searchable(r){let value=searchCache.get(r);if(value!==undefined)return value;const s=r.summary||{};value=normalizeText([r.searchText,s.stage,s.grade,s.bossName,r.playedAt].join(' '));searchCache.set(r,value);return value;}
export function filterSalmon(records,f){
 const signature=JSON.stringify(f)+'|'+(f.favoriteOnly?favoriteIds('salmon').join(','):'');
 let cached=filterCache.get(records);if(cached?.has(signature))return cached.get(signature);
 let list=records;
 if(f.favoriteOnly)list=list.filter(r=>isFavorite('salmon',r.id));
 if(f.from)list=list.filter(r=>r.playedAt&&r.playedAt.slice(0,10)>=f.from);
 if(f.to)list=list.filter(r=>r.playedAt&&r.playedAt.slice(0,10)<=f.to);
 if(f.kind?.length)list=list.filter(r=>f.kind.includes(r.summary?.kind));
 if(f.stage?.length)list=list.filter(r=>f.stage.includes(r.summary?.stage));
 if(f.danger?.length)list=list.filter(r=>f.danger.includes(String(r.summary?.danger)));
 if(f.grade?.length)list=list.filter(r=>f.grade.includes(r.summary?.grade));
 if(f.boss?.length)list=list.filter(r=>f.boss.includes(r.summary?.bossName));
 if(f.result?.length)list=list.filter(r=>f.result.includes(r.summary?.clear?'クリア':'失敗'));
 if(f.query){const terms=normalizeText(f.query).split(/\s+/).filter(Boolean);list=list.filter(r=>{const s=searchable(r);return terms.every(t=>s.includes(t));});}
 if(f.sort==='old')list=[...list].sort((a,b)=>{const x=Date.parse(a.playedAt)||0,y=Date.parse(b.playedAt)||0;if(!x)return 1;if(!y)return -1;return x-y;});
 if(!cached){cached=new Map();filterCache.set(records,cached);}cached.set(signature,list);if(cached.size>8)cached.delete(cached.keys().next().value);
 return list;
}
function salmonKindAccent(kind){if(kind==='ビッグラン')return '#D52CE8';if(kind==='バイトチームコンテスト')return '#E8C900';if(kind==='通常バイト')return '#FF624F';return '#8b95a5';}
export function salmonCard(r){const cached=cardCache.get(r);if(cached!==undefined)return cached;const s=r.summary||{};const html=`<article class="card record-card" style="--mode-accent:${salmonKindAccent(s.kind)}" data-record="${r.id}"><div class="record-meta"><span>${s.playedAt?new Date(s.playedAt).toLocaleString('ja-JP'):'日時不明'}</span><span>${esc(s.stage||'ステージ不明')}</span><span class="pill">${Number.isFinite(s.dangerRate)?Math.round(s.dangerRate*100)+'%':'危険度不明'}</span></div><div class="record-foot"><span class="result ${s.clear?'win':'lose'}">${s.clear?'クリア':'失敗'}</span><span>${esc(s.grade||'')} ${s.gradePoint??''}</span><span><span class="material-symbols-rounded" style="font-size:15px;vertical-align:middle">egg_alt</span> ${s.goldEggs??'—'}</span><span><span class="material-symbols-rounded" style="font-size:15px;vertical-align:middle">egg</span> ${s.powerEggs??'—'}</span></div>${s.bossName&&typeof s.bossSuccess==='boolean'? `<div class="record-foot"><span>${esc(s.bossName)}・${s.bossSuccess?'成功':'失敗'}</span></div>`:''}</article>`;cardCache.set(r,html);return html;}
function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
