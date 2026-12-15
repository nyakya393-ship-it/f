import {normalizeText} from '../import/json-parser.js';
const searchCache=new WeakMap();
const color=c=>c?`rgba(${Math.round((c.r||0)*255)},${Math.round((c.g||0)*255)},${Math.round((c.b||0)*255)},${c.a??1})`:'#aab0ba';
function modeAccent(mode){const value=String(mode||'').toUpperCase();if(/EVENT|イベント|LEAGUE|リーグ/.test(value))return '#EF5350';if(/PRIVATE|プライベート/.test(value))return '#9C6ADE';if(/FEST|フェス|TRICOLOR|トリカラ/.test(value))return '#FFCC99';if(/X_MATCH|Xマッチ/.test(value))return '#009688';if(/BANKARA|バンカラ/.test(value))return '#FF9800';if(/REGULAR|レギュラー|TURF_WAR|ナワバリ/.test(value))return '#9CCC3B';return '#8b95a5';}
function searchable(r){let value=searchCache.get(r);if(value!==undefined)return value;const s=r.summary||{};value=normalizeText([r.searchText,s.stage,s.mode,s.rule,s.weapon,s.playerName,r.playedAt].join(' '));searchCache.set(r,value);return value;}
export function filterBattles(records,filter){
 let list=records;
 if(filter.from)list=list.filter(r=>r.playedAt&&r.playedAt.slice(0,10)>=filter.from);
 if(filter.to)list=list.filter(r=>r.playedAt&&r.playedAt.slice(0,10)<=filter.to);
 for(const [key,field] of [['mode','mode'],['rule','rule'],['stage','stage'],['weapon','weapon'],['result','result']])if(filter[key]?.length)list=list.filter(r=>filter[key].some(v=>key==='mode'&&v==='イベントマッチ'?/^イベントマッチ(?:・|（|\\(|$)/.test(String(r.summary?.mode||'')):String(r.summary?.[field]||'')===v||field==='weapon'&&searchable(r).includes(normalizeText(v))));
 if(filter.query){const terms=normalizeText(filter.query).split(/\s+/).filter(Boolean);list=list.filter(r=>{const s=searchable(r);return terms.every(t=>s.includes(t));});}
 if(filter.sort==='old')list=[...list].sort((a,b)=>{const x=Date.parse(a.playedAt)||0,y=Date.parse(b.playedAt)||0;if(!x)return 1;if(!y)return -1;return x-y;});
 return list;
}
export function battleCard(r){
 const s=r.summary||{},inks=s.ink||[],scoreTotal=inks.reduce((n,x)=>n+(Number(x.score)||0),0),ruleName=String(s.rule||''),turfWar=inks.length===2&&(/ナワバリ|TURF_WAR/i.test(ruleName)||/TURF_WAR/i.test(String(s.ruleId||''))),ratios=inks.map(i=>i.ratio==null?null:Number(i.ratio)),ratioSum=ratios.reduce((n,v)=>n+(Number.isFinite(v)?v:0),0),normalized=turfWar&&ratios.every(v=>v!==null&&Number.isFinite(v))&&ratioSum>0?ratios.map(v=>v/ratioSum):ratios;
 const bar=inks.map((i,index)=>{const ratio=normalized[index],width=ratio!=null?ratio*100:scoreTotal?Number(i.score||0)/scoreTotal*100:100/(inks.length||1);return `<span style="width:${Math.max(0,width)}%;background:${color(i.color)}"></span>`;}).join('');
 const result=s.result||'';
 return `<article class="card record-card" style="--mode-accent:${modeAccent(s.mode)}" data-record="${r.id}"><div class="record-meta"><span>${s.playedAt?new Date(s.playedAt).toLocaleString('ja-JP'):'日時不明'}</span><span class="result ${result==='WIN'?'win':result==='LOSE'?'lose':''}">${result==='WIN'?'WIN':result==='LOSE'?'LOSE':result||'—'}</span></div><div class="record-title">${esc(s.mode||'バトル')} <span class="muted">/</span> ${esc(s.rule||'')}</div><div class="ink-bar">${bar}</div></article>`;
}
function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
