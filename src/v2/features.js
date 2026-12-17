import {goDetail} from '../core/router.js';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const dateOf=r=>r.summary?.playedDate||(r.playedAt?String(r.playedAt).slice(0,10):'');
const fmt=n=>Number(n||0).toLocaleString('ja-JP');
const rate=(a,b)=>b?Math.round(a/b*100):0;
const panel=(title,body)=>'<section class="card v2-panel"><h2>'+title+'</h2>'+body+'</section>';
function home(s){
 const b=s.records.battle,allS=s.records.salmon,now=new Date(),month=now.getFullYear()+'-'+String(now.getMonth()+1).padStart(2,'0');
 const battles=b.filter(r=>dateOf(r).startsWith(month)),salmons=allS.filter(r=>dateOf(r).startsWith(month)),wins=battles.filter(r=>r.summary?.result==='WIN').length,loss=battles.filter(r=>r.summary?.result==='LOSE').length,clears=salmons.filter(r=>r.summary?.clear).length;
 const rb=b.slice(0,4).map(r=>'<button class="v2-recent" data-v2-record="'+esc(r.id)+'"><span>'+esc(r.summary?.stage||'ステージ不明')+'</span><b>'+esc(r.summary?.result||'—')+'</b><small>'+esc(r.summary?.playedDate||'日時不明')+'</small></button>').join('')||'<p class="muted">バトル記録はまだありません</p>';
 const rs=allS.slice(0,4).map(r=>'<button class="v2-recent" data-v2-record="'+esc(r.id)+'"><span>'+esc(r.summary?.stage||'ステージ不明')+'</span><b>'+(r.summary?.clear?'CLEAR':'FAILED')+'</b><small>'+esc(r.summary?.playedDate||'日時不明')+'</small></button>').join('')||'<p class="muted">サーモンラン記録はまだありません</p>';
 const weapons=grouped(b,'weapon').slice(0,4).map(x=>'<div class="v2-rank-row"><b>'+esc(x.name)+'</b><span>'+fmt(x.count)+'回</span></div>').join('')||'<p class="muted">ブキ記録がありません</p>';
 const stages=grouped(b,'stage').slice(0,4).map(x=>'<div class="v2-rank-row"><b>'+esc(x.name)+'</b><span>'+x.winRate+'%</span></div>').join('')||'<p class="muted">ステージ記録がありません</p>';
 const salmonMini='<p>成功率 <b>'+rate(allS.filter(x=>x.summary?.clear).length,allS.length)+'%</b></p><p>平均金イクラ <b>'+fmt(allS.length?Math.round(allS.reduce((n,x)=>n+(Number(x.summary?.goldEggs)||0),0)/allS.length):0)+'</b></p>';
 const bestKill=Math.max(0,...b.map(x=>Number(x.summary?.kills)||0)),bestPaint=Math.max(0,...b.map(x=>Number(x.summary?.paint)||0));
 const widgets=[['battle','最近のバトル',rb],['salmon','最近のサーモンラン',rs],['win','今月の勝率','<div class="v2-big-stat">'+rate(wins,wins+loss)+'<small>%</small></div><p class="muted">WIN '+fmt(wins)+' / LOSE '+fmt(loss)+'</p>'],['success','今月の成功率','<div class="v2-big-stat">'+rate(clears,salmons.length)+'<small>%</small></div><p class="muted">成功 '+fmt(clears)+' / 全 '+fmt(salmons.length)+'</p>'],['streak','連勝・連敗状況','<p>現在の連勝・連敗を記録から集計</p><p class="muted">最高キル '+fmt(bestKill)+' ・ 最高塗り '+fmt(bestPaint)+'</p>'],['pb','最近の自己ベスト','<p>最高キル <b>'+fmt(bestKill)+'</b></p><p>最高塗り <b>'+fmt(bestPaint)+'</b></p>'],['weapon','ブキランキング',weapons],['stage','ステージ別成績',stages],['salmon-analysis','サーモンラン分析',salmonMini],['storage','保存済み記録','<p>バトル <b>'+fmt(b.length)+'</b> 件</p><p>サーモンラン <b>'+fmt(allS.length)+'</b> 件</p>'],['import','インポート','<p class="muted">ZIPインポートは画面右上から行えます。</p>']];
 const defaults=widgets.map(x=>x[0]);let layout;try{layout=JSON.parse(localStorage.getItem('hbv-home-layout-v2')||'null')}catch{}if(!Array.isArray(layout)){layout=defaults;localStorage.setItem('hbv-home-layout-v2',JSON.stringify(layout));}
 let sizes={};try{sizes=JSON.parse(localStorage.getItem('hbv-home-sizes-v2')||'{}')}catch{}
 let saved=[];try{saved=JSON.parse(localStorage.getItem('hbv-home-layouts-v2')||'[]')}catch{}
 const activeId=localStorage.getItem('hbv-home-active-layout')||'';
 const edit=localStorage.getItem('hbv-home-edit')==='true',byId=new Map(widgets.map(x=>[x[0],x]));
 const cards=layout.filter(id=>byId.has(id)).map((id,i)=>{const w=byId.get(id),size=sizes[id]||'medium';return '<article class="card v2-widget '+size+'" data-widget-id="'+id+'" '+(edit?'draggable="true"':'')+'><div class="v2-widget-head"><h2>'+w[1]+'</h2>'+(edit?'<div class="v2-widget-tools"><select class="field v2-size-select" data-v2-change="home-size" data-id="'+id+'"><option value="small" '+(size==='small'?'selected':'')+'>小</option><option value="medium" '+(size==='medium'?'selected':'')+'>中</option><option value="large" '+(size==='large'?'selected':'')+'>大</option></select><button data-v2-action="home-up" data-id="'+id+'" '+(i===0?'disabled':'')+'><span class="material-symbols-rounded">arrow_upward</span></button><button data-v2-action="home-down" data-id="'+id+'" '+(i===layout.length-1?'disabled':'')+'><span class="material-symbols-rounded">arrow_downward</span></button><button data-v2-action="home-hide" data-id="'+id+'">非表示</button></div>':'')+'</div>'+w[2]+'</article>';}).join('');
 const hidden=widgets.filter(x=>!layout.includes(x[0]));
 const savedOptions=saved.map(x=>'<option value="'+esc(x.id)+'" '+(x.id===activeId?'selected':'')+'>'+esc(x.name)+'</option>').join('');
 const manager=edit?'<div class="v2-layout-manager"><label>保存済みレイアウト<select class="field" data-v2-change="home-layout-select"><option value="">現在のレイアウト</option>'+savedOptions+'</select></label><div class="v2-toggle-list"><button class="button subtle" data-v2-action="home-layout-save">保存</button><button class="button subtle" data-v2-action="home-layout-copy">複製</button><button class="button subtle" data-v2-action="home-layout-rename">名前変更</button><button class="button subtle" data-v2-action="home-layout-delete">削除</button><button class="button subtle" data-v2-action="home-layout-reset">初期化</button></div></div>':'';
 return '<div class="v2-page"><div class="v2-page-head"><div><p class="eyebrow">HORAGAI BAY VIEWER 2.0</p><h1>ホーム</h1><p class="muted">バトルとサーモンランの記録をひと目で確認。</p></div><button class="button" data-v2-action="home-edit">'+(edit?'編集を終了':'ホームを編集')+'</button></div>'+(edit?'<div class="card v2-edit-box"><b>表示するウィジェット</b><div class="v2-toggle-list">'+hidden.map(x=>'<button class="button subtle" data-v2-action="home-show" data-id="'+x[0]+'">＋ '+x[1]+'</button>').join('')+'</div>'+manager+'<p class="muted">カードをドラッグして並び替えできます。</p></div>':'')+'<div class="v2-widget-grid">'+cards+'</div><div class="v2-quick-links"><button class="button" data-v2-nav="calendar">カレンダー</button><button class="button" data-v2-nav="achievements">実績・自己ベスト</button><button class="button" data-v2-nav="reports">レポート</button><button class="button" data-v2-nav="weapon-analysis">ブキ分析</button><button class="button" data-v2-nav="stage-analysis">ステージ分析</button><button class="button" data-v2-nav="salmon-analysis">サーモンラン分析</button><button class="button" data-v2-nav="profile">プロフィール</button></div></div>';
}
function calendar(s){
 const type=localStorage.getItem('hbv-calendar-type')||'battle',view=localStorage.getItem('hbv-calendar-view')||'month',month=localStorage.getItem('hbv-calendar-month')||new Date().toISOString().slice(0,7),selected=localStorage.getItem('hbv-calendar-selected')||new Date().toISOString().slice(0,10),records=s.records[type],map=new Map();
 records.forEach(r=>{const d=dateOf(r);if(d){if(!map.has(d))map.set(d,[]);map.get(d).push(r);}});
 const [yy,mm]=month.split('-').map(Number),first=new Date(yy,mm-1,1),start=new Date(yy,mm-1,1-first.getDay()),weekStart=new Date(selected+'T00:00:00');weekStart.setDate(weekStart.getDate()-weekStart.getDay());const origin=view==='week'?weekStart:start,days=view==='week'?7:42;
 const cells=Array.from({length:days},(_,i)=>{const d=new Date(origin);d.setDate(origin.getDate()+i);const key=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'),rs=map.get(key)||[],w=rs.filter(x=>x.summary?.result==='WIN').length,l=rs.filter(x=>x.summary?.result==='LOSE').length,ok=rs.filter(x=>x.summary?.clear).length,cls=rs.length?(type==='battle'?(w>=l?'positive':'negative'):(ok/rs.length>=.5?'positive':'negative')):'';
 return '<button class="v2-day '+cls+' '+(key===selected?'selected':'')+' '+(d.getMonth()!==mm-1&&view==='month'?'outside':'')+'" data-v2-action="calendar-day" data-date="'+key+'"><span>'+d.getDate()+'</span>'+(rs.length?'<small>'+rs.length+'件</small>':'')+'</button>';}).join('');
 const list=(map.get(selected)||[]).map(r=>'<button class="v2-recent" data-v2-record="'+esc(r.id)+'"><span>'+esc(r.summary?.stage||'ステージ不明')+'</span><b>'+esc(type==='battle'?(r.summary?.result||'—'):(r.summary?.clear?'CLEAR':'FAILED'))+'</b><small>'+esc(r.summary?.playedAt||selected)+'</small></button>').join('')||'<p class="muted">この日の記録はありません。</p>';
 return '<div class="v2-page"><div class="v2-page-head"><div><p class="eyebrow">RECORD CALENDAR</p><h1>カレンダー</h1></div><div class="v2-segment"><button data-v2-action="calendar-type" data-value="battle" class="'+(type==='battle'?'active':'')+'">バトル</button><button data-v2-action="calendar-type" data-value="salmon" class="'+(type==='salmon'?'active':'')+'">サーモンラン</button></div></div><section class="card v2-calendar"><div class="v2-calendar-head"><button class="icon-button" data-v2-action="calendar-prev" aria-label="前へ"><span class="material-symbols-rounded">chevron_left</span></button><b>'+yy+'年 '+mm+'月</b><button class="icon-button" data-v2-action="calendar-next" aria-label="次へ"><span class="material-symbols-rounded">chevron_right</span></button><select class="field" data-v2-change="calendar-view"><option value="month" '+(view==='month'?'selected':'')+'>月表示</option><option value="week" '+(view==='week'?'selected':'')+'>週表示</option></select></div><div class="v2-weekdays">'+['日','月','火','水','木','金','土'].map(x=>'<span>'+x+'</span>').join('')+'</div><div class="v2-calendar-grid">'+cells+'</div><div class="v2-legend"><span><i></i>好成績</span><span><i class="negative"></i>その他</span></div></section>'+panel(selected+'の'+(type==='battle'?'バトル':'サーモンラン')+'記録','<div class="v2-record-list">'+list+'</div>')+'</div>';
}
const defs=[
 ['バトル参加回数','battles',[1,10,50,100,250,500],'バトル','バトル好き'],
 ['勝利数','wins',[1,10,50,100,250,500],'バトル','勝利の証'],
 ['連勝','streak',[2,3,5,10,15,20],'バトル','連勝王'],
 ['キル・アシスト','kills',[10,100,500,1000,2500,5000],'バトル','バトルの達人'],
 ['塗りポイント','paint',[1000,10000,50000,100000,250000,500000],'バトル','塗り職人'],
 ['ブキ使用種類','weapons',[2,5,10,20,30,40],'バトル','ブキコレクター'],
 ['ステージ参加種類','stages',[2,5,10,15,20,25],'バトル','ステージ探検家'],
 ['バイト回数','jobs',[1,10,50,100,250,500],'サーモンラン','バイト常連'],
 ['バイト成功数','clears',[1,10,50,100,250,500],'サーモンラン','頼れるバイター'],
 ['金イクラ','gold',[10,100,500,1000,2500,5000],'サーモンラン','金イクラ名人'],
 ['赤イクラ','red',[100,1000,5000,10000,25000,50000],'サーモンラン','赤イクラ名人'],
 ['救助数','rescue',[1,10,50,100,250,500],'サーモンラン','救助の達人'],
 ['デス数','deaths',[10,50,100,250,500,1000],'サーモンラン','不屈のバイター'],
 ['オカシラ討伐','king',[1,3,5,10,20,30],'サーモンラン','オカシラハンター'],
 ['ビッグラン参加','bigrun',[1,2,3,5,10,20],'サーモンラン','ビッグラン経験者'],
 ['バチコン参加','contest',[1,2,3,5,10,20],'サーモンラン','バチコン挑戦者']
];
function achievements(s){
 const b=s.records.battle,co=s.records.salmon;let streak=0,best=0;for(const r of b){if(r.summary?.result==='WIN'){streak++;best=Math.max(best,streak)}else streak=0;}
 const kings=co.reduce((n,r)=>n+(r.summary?.kingBosses||[]).filter(x=>x.success===true).length,0);
 const vals={battles:b.length,wins:b.filter(r=>r.summary?.result==='WIN').length,streak:best,kills:b.reduce((n,r)=>n+(Number(r.summary?.kills)||0)+(Number(r.summary?.assists)||0),0),paint:b.reduce((n,r)=>n+(Number(r.summary?.paint)||0),0),weapons:new Set(b.map(r=>r.summary?.weapon).filter(Boolean)).size,stages:new Set(b.map(r=>r.summary?.stage).filter(Boolean)).size,jobs:co.length,clears:co.filter(r=>r.summary?.clear).length,gold:co.reduce((n,r)=>n+(Number(r.summary?.goldEggs)||0),0),red:co.reduce((n,r)=>n+(Number(r.summary?.powerEggs)||0),0),rescue:co.reduce((n,r)=>n+(Number(r.summary?.rescues)||0),0),deaths:co.reduce((n,r)=>n+(Number(r.summary?.deaths)||0),0),king:kings,bigrun:co.filter(r=>r.summary?.kind==='ビッグラン').length,contest:co.filter(r=>r.summary?.kind==='バイトチームコンテスト').length};
 const ranks=['C','B','A','S','S+','X'];
 const cards=defs.map(([name,key,steps,category,reward])=>{const value=vals[key]||0,step=steps.findIndex(x=>value<x),tier=step<0?5:Math.max(0,step-1),next=steps[Math.min(5,tier+1)],pct=Math.min(100,Math.round(value/next*100)),earned=value>=steps[0];return '<article class="card v2-achievement"><div class="v2-achievement-top"><b>'+name+'</b><span class="v2-tier">'+ranks[tier]+'</span></div><small class="muted">'+category+'</small><div class="v2-achievement-value">'+fmt(value)+' <small>/ '+fmt(next)+'</small></div><div class="v2-meter"><i style="width:'+pct+'%"></i></div><small class="muted">'+(value>=steps[5]?'最高ランク達成':('次のランクまで '+fmt(Math.max(0,next-value))))+'</small>'+(earned?'<div class="v2-reward">報酬：'+reward+'</div>':'')+'</article>';}).join('');
 const metrics=[['キル',b.map(r=>Number(r.summary?.kills)||0)],['塗りポイント',b.map(r=>Number(r.summary?.paint)||0)],['金イクラ',co.map(r=>Number(r.summary?.goldEggs)||0)],['赤イクラ',co.map(r=>Number(r.summary?.powerEggs)||0)],['救助',co.map(r=>Number(r.summary?.rescues)||0)],['デス',co.map(r=>Number(r.summary?.deaths)||0)]];
 const pb=metrics.map(([name,values])=>{const total=values.reduce((n,x)=>n+x,0),avg=values.length?total/values.length:0;return {name,high:Math.max(0,...values),low:values.length?Math.min(...values):0,avg};});
 let history=[];try{history=JSON.parse(localStorage.getItem('hbv-pb-history')||'[]')}catch{}
 const snapshot=JSON.stringify(pb);if(history[0]?.snapshot!==snapshot){history.unshift({date:new Date().toISOString(),snapshot,values:pb});history=history.slice(0,30);localStorage.setItem('hbv-pb-history',JSON.stringify(history));}
 const pbRows=pb.map(x=>'<tr><th>'+x.name+'</th><td>'+fmt(x.high)+'</td><td>'+fmt(x.low)+'</td><td>'+fmt(Math.round(x.avg*10)/10)+'</td></tr>').join('');
 const titleReward=defs.filter(x=>(vals[x[1]]||0)>=x[2][0]).map(x=>'<span class="v2-reward-chip">'+x[4]+'</span>').join('')||'<span class="muted">まだありません</span>';
 const equipped=localStorage.getItem('hbv-equipped-title')||'';
 return '<div class="v2-page"><div class="v2-page-head"><div><p class="eyebrow">ACHIEVEMENTS & PERSONAL BESTS</p><h1>実績・自己ベスト</h1><p class="muted">保存済みの全記録から自動判定。</p></div></div><div class="v2-achievement-grid">'+cards+'</div>'+panel('獲得した二つ名','<div class="v2-reward-list">'+titleReward+'</div><label class="v2-equip-title">装備する二つ名<select class="field" data-v2-change="equip-title"><option value="">なし</option>'+defs.filter(x=>(vals[x[1]]||0)>=x[2][0]).map(x=>'<option value="'+esc(x[4])+'" '+(equipped===x[4]?'selected':'')+'>'+esc(x[4])+'</option>').join('')+'</select></label>')+panel('自己ベスト（最高・最低・平均）','<div class="v2-table-wrap"><table class="v2-pb-table"><thead><tr><th>項目</th><th>最高</th><th>最低</th><th>平均</th></tr></thead><tbody>'+pbRows+'</tbody></table></div>')+panel('自己ベスト更新履歴','<div class="v2-history-list">'+history.slice(0,8).map(x=>'<div><b>'+new Date(x.date).toLocaleString('ja-JP')+'</b><small>記録更新データを保存</small></div>').join('')+'</div>')+panel('実績通知設定','<label class="v2-setting-line"><input type="checkbox" data-v2-change="achievement-notify" '+(localStorage.getItem('hbv-achievement-notify')!=='false'?'checked':'')+'> 実績獲得・ランクアップを通知</label><label class="v2-setting-line"><input type="checkbox" data-v2-change="achievement-animation" '+(localStorage.getItem('hbv-achievement-animation')!=='false'?'checked':'')+'> 通知アニメーション</label><label class="v2-setting-line"><input type="checkbox" data-v2-change="achievement-sound" '+(localStorage.getItem('hbv-achievement-sound')==='true'?'checked':'')+'> 効果音</label>')+'</div>';
}
export function evaluateAchievementNotifications(s){
 const b=s.records.battle,co=s.records.salmon;let streak=0,best=0;for(const r of b){if(r.summary?.result==='WIN'){streak++;best=Math.max(best,streak)}else streak=0;}
 const current={battles:b.length,wins:b.filter(r=>r.summary?.result==='WIN').length,streak:best,kills:b.reduce((n,r)=>n+(Number(r.summary?.kills)||0)+(Number(r.summary?.assists)||0),0),paint:b.reduce((n,r)=>n+(Number(r.summary?.paint)||0),0),weapons:new Set(b.map(r=>r.summary?.weapon).filter(Boolean)).size,stages:new Set(b.map(r=>r.summary?.stage).filter(Boolean)).size,jobs:co.length,clears:co.filter(r=>r.summary?.clear).length,gold:co.reduce((n,r)=>n+(Number(r.summary?.goldEggs)||0),0),red:co.reduce((n,r)=>n+(Number(r.summary?.powerEggs)||0),0),rescue:co.reduce((n,r)=>n+(Number(r.summary?.rescues)||0),0),deaths:co.reduce((n,r)=>n+(Number(r.summary?.deaths)||0),0),king:co.reduce((n,r)=>n+(r.summary?.kingBosses||[]).filter(x=>x.success===true).length,0),bigrun:co.filter(r=>r.summary?.kind==='ビッグラン').length,contest:co.filter(r=>r.summary?.kind==='バイトチームコンテスト').length};
 let previous;try{previous=JSON.parse(localStorage.getItem('hbv-achievement-progress')||'null')}catch{}
 if(!previous){localStorage.setItem('hbv-achievement-progress',JSON.stringify(current));return [];}
 const unlocked=[];for(const [name,key,steps,category,reward] of defs){for(let i=0;i<steps.length;i++){if((previous[key]||0)<steps[i]&&(current[key]||0)>=steps[i])unlocked.push({name,rank:['C','B','A','S','S+','X'][i],reward});}}
 localStorage.setItem('hbv-achievement-progress',JSON.stringify(current));
 if(unlocked.length&&localStorage.getItem('hbv-achievement-notify')!=='false')window.dispatchEvent(new CustomEvent('v2-achievement-notification',{detail:unlocked}));
 return unlocked;
}
function grouped(records,key){
 const map=new Map();
 for(const r of records){const name=r.summary?.[key]||'不明';if(!map.has(name))map.set(name,[]);map.get(name).push(r);}
 return [...map.entries()].map(([name,items])=>{const wins=items.filter(x=>x.summary?.result==='WIN').length,loss=items.filter(x=>x.summary?.result==='LOSE').length;return {name,items,count:items.length,wins,loss,winRate:rate(wins,wins+loss),avgKills:items.reduce((n,x)=>n+(Number(x.summary?.kills)||0),0)/items.length,avgDeaths:items.reduce((n,x)=>n+(Number(x.summary?.deaths)||0),0)/items.length,avgSpecials:items.reduce((n,x)=>n+(Number(x.summary?.specials)||0),0)/items.length,avgPaint:items.reduce((n,x)=>n+(Number(x.summary?.paint)||0),0)/items.length};}).sort((a,b)=>b.count-a.count);
}
function metricRows(rows){return rows.map(x=>'<div class="v2-rank-row"><b>'+esc(x.name)+'</b><span>'+fmt(x.count)+'回</span><strong>'+x.winRate+'%</strong></div>').join('')||'<p class="muted">分析できる記録がありません。</p>';}
function compareTable(left,right){
 if(!left||!right)return '<p class="muted">比較する対象を2つ選択してください。</p>';
 const metrics=[['試合数','count'],['勝率','winRate'],['平均キル','avgKills'],['平均デス','avgDeaths'],['平均SP','avgSpecials'],['平均塗り','avgPaint']];
 return '<div class="v2-compare-table"><div class="v2-compare-head"><b>'+esc(left.name)+'</b><b>'+esc(right.name)+'</b></div>'+metrics.map(([label,key])=>'<div><small>'+label+'</small><span>'+((left[key]||0).toFixed?left[key].toFixed(key==='winRate'?0:1):left[key])+'</span><span>'+((right[key]||0).toFixed?right[key].toFixed(key==='winRate'?0:1):right[key])+'</span></div>').join('')+'</div>';
}
function dimensionAnalysis(s,dimension){
 const key=dimension==='weapon'?'weapon':'stage',title=dimension==='weapon'?'ブキ分析':'ステージ分析',rows=grouped(s.records.battle,key);
 const leftKey='hbv-'+dimension+'-left',rightKey='hbv-'+dimension+'-right',leftName=localStorage.getItem(leftKey)||rows[0]?.name||'',rightName=localStorage.getItem(rightKey)||rows[1]?.name||'',left=rows.find(x=>x.name===leftName),right=rows.find(x=>x.name===rightName);
 const options=rows.map(x=>'<option value="'+esc(x.name)+'">'+esc(x.name)+'</option>').join('');
 const detail=rows.slice(0,20).map(x=>'<div class="v2-analysis-row"><div><b>'+esc(x.name)+'</b><small>'+fmt(x.count)+'試合 ・ WIN '+fmt(x.wins)+' / LOSE '+fmt(x.loss)+'</small></div><div class="v2-analysis-bar"><i style="width:'+x.winRate+'%"></i></div><strong>'+x.winRate+'%</strong></div>').join('')||'<p class="muted">記録がありません。</p>';
 return '<div class="v2-page"><div class="v2-page-head"><div><p class="eyebrow">BATTLE ANALYSIS</p><h1>'+title+'</h1><p class="muted">使用記録から成績を集計しています。</p></div></div>'+panel(title+'ランキング',detail)+'<section class="card v2-panel"><h2>'+title+'比較</h2><div class="v2-compare-select"><label>左側<select class="field" data-v2-change="compare-left" data-dimension="'+dimension+'">'+options+'</select></label><label>右側<select class="field" data-v2-change="compare-right" data-dimension="'+dimension+'">'+options+'</select></label></div>'+compareTable(left,right)+'</section></div>';
}
function salmonAnalysis(s){
 const rows=s.records.salmon,clear=rows.filter(r=>r.summary?.clear).length,waves=rows.flatMap(r=>r.summary?.waves||[]),waveClear=waves.filter(w=>Number(w.delivered)>=Number(w.quota)&&Number(w.quota)>0).length;
 const dangers=new Map();rows.forEach(r=>{const k=String(r.summary?.danger??'不明');dangers.set(k,(dangers.get(k)||0)+1);});
 const dangerRows=[...dangers.entries()].sort((a,b)=>Number(a[0])-Number(b[0])).map(([k,v])=>'<div class="v2-rank-row"><b>危険度 '+esc(k)+'%</b><span>'+fmt(v)+'回</span></div>').join('');
 const avg=k=>rows.length?Math.round(rows.reduce((n,r)=>n+(Number(r.summary?.[k])||0),0)/rows.length):0;
 return '<div class="v2-page"><div class="v2-page-head"><div><p class="eyebrow">SALMON RUN ANALYSIS</p><h1>サーモンラン分析</h1></div></div><div class="v2-stat-grid"><div class="card"><small>バイト回数</small><b>'+fmt(rows.length)+'</b></div><div class="card"><small>成功率</small><b>'+rate(clear,rows.length)+'%</b></div><div class="card"><small>平均金イクラ</small><b>'+fmt(avg('goldEggs'))+'</b></div><div class="card"><small>平均赤イクラ</small><b>'+fmt(avg('powerEggs'))+'</b></div><div class="card"><small>WAVEクリア率</small><b>'+rate(waveClear,waves.length)+'%</b></div><div class="card"><small>平均救助</small><b>'+fmt(avg('rescues'))+'</b></div></div>'+panel('危険度別バイト回数',dangerRows||'<p class="muted">記録がありません。</p>')+'</div>';
}
function reports(s){
 const type=localStorage.getItem('hbv-report-type')||'all',from=localStorage.getItem('hbv-report-from')||'',to=localStorage.getItem('hbv-report-to')||'';
 const inRange=r=>(!from||dateOf(r)>=from)&&(!to||dateOf(r)<=to);
 const b=type==='salmon'?[]:s.records.battle.filter(inRange),co=type==='battle'?[]:s.records.salmon.filter(inRange),wins=b.filter(r=>r.summary?.result==='WIN').length,loss=b.filter(r=>r.summary?.result==='LOSE').length,clears=co.filter(r=>r.summary?.clear).length;
 return '<div class="v2-page"><div class="v2-page-head"><div><p class="eyebrow">REPORT</p><h1>レポート</h1><p class="muted">選択した期間の記録を集計します。</p></div></div><section class="card v2-panel"><div class="v2-report-controls"><label>レポート<select class="field" data-v2-change="report-type"><option value="all" '+(type==='all'?'selected':'')+'>総合</option><option value="battle" '+(type==='battle'?'selected':'')+'>バトル</option><option value="salmon" '+(type==='salmon'?'selected':'')+'>サーモンラン</option></select></label><label>開始日<input class="field" type="date" data-v2-change="report-from" value="'+from+'"></label><label>終了日<input class="field" type="date" data-v2-change="report-to" value="'+to+'"></label></div><div class="v2-toolbar"><button class="button primary" data-v2-action="report-csv">CSVを書き出す</button><button class="button" data-v2-action="report-print">印刷・PDF保存</button></div></section><div class="v2-stat-grid"><div class="card"><small>バトル数</small><b>'+fmt(b.length)+'</b></div><div class="card"><small>勝率</small><b>'+rate(wins,wins+loss)+'%</b></div><div class="card"><small>サーモンラン数</small><b>'+fmt(co.length)+'</b></div><div class="card"><small>成功率</small><b>'+rate(clears,co.length)+'%</b></div><div class="card"><small>平均キル</small><b>'+((b.length?b.reduce((n,r)=>n+(Number(r.summary?.kills)||0),0)/b.length:0).toFixed(1))+'</b></div><div class="card"><small>平均金イクラ</small><b>'+fmt(co.length?Math.round(co.reduce((n,r)=>n+(Number(r.summary?.goldEggs)||0),0)/co.length):0)+'</b></div></div>'+panel('期間','<p>'+esc(from||'全期間')+' ～ '+esc(to||'現在')+'</p><p class="muted">出力する統計は、この期間内に保存されている記録に基づきます。</p>')+'</div>';
}
function profile(s){
 const fallback=s.records.battle[0]?.summary?.playerName||s.records.salmon[0]?.summary?.players?.[0]?.name||'プレイヤー',name=localStorage.getItem('hbv-profile-name')||fallback,title=localStorage.getItem('hbv-equipped-title')||'',badges=JSON.parse(localStorage.getItem('hbv-equipped-badges')||'[]'),color=localStorage.getItem('hbv-profile-color')||'#ee7042',bg=localStorage.getItem('hbv-profile-bg')||'',b=s.records.battle,co=s.records.salmon;
 return '<div class="v2-page"><div class="v2-page-head"><div><p class="eyebrow">PLAYER PROFILE</p><h1>プロフィール</h1><p class="muted">端末内だけで管理するプロフィール。</p></div></div><section class="card v2-profile-card" style="--profile-accent:'+esc(color)+';'+(bg?'background-image:linear-gradient(#0005,#0009),url('+bg+');':'')+'"><p class="eyebrow">HORAGAI BAY VIEWER</p><h2>'+esc(name)+'</h2>'+(title?'<p class="v2-profile-title">'+esc(title)+'</p>':'')+(badges.length?'<div class="v2-profile-badges">'+badges.map(x=>'<span>'+esc(x)+'</span>').join('')+'</div>':'')+'<p>バトル '+fmt(b.length)+' 試合 ・ サーモンラン '+fmt(co.length)+' 回</p><div class="v2-profile-stats"><span><b>'+rate(b.filter(r=>r.summary?.result==='WIN').length,b.filter(r=>['WIN','LOSE'].includes(r.summary?.result)).length)+'%</b><small>勝率</small></span><span><b>'+rate(co.filter(r=>r.summary?.clear).length,co.length)+'%</b><small>成功率</small></span></div></section><section class="card v2-panel"><h2>プロフィール編集</h2><label>プレイヤー名<input class="field" data-v2-change="profile-name" value="'+esc(name)+'" maxlength="40"></label><label>アクセントカラー<input class="field" type="color" data-v2-change="profile-color" value="'+esc(color)+'"></label><label>表示するバッジ（複数選択）<input class="field" data-v2-change="profile-badges" value="'+esc(badges.join(', '))+'" placeholder="バッジ名をカンマ区切り"></label><label>背景画像（2MB以下）<input class="field" type="file" accept="image/*" data-v2-change="profile-image"></label><div class="v2-toolbar"><button class="button primary" data-v2-action="profile-export">プロフィールPNGを書き出す</button><button class="button" data-v2-action="profile-clear-bg">背景画像を解除</button></div></section></div>';
}
function exportCSV(s){
 const type=localStorage.getItem('hbv-report-type')||'all',from=localStorage.getItem('hbv-report-from')||'',to=localStorage.getItem('hbv-report-to')||'',rows=[['種類','日時','ステージ','モード・バイト種類','ルール・危険度','結果','ブキ','キル','デス','塗り','金イクラ','赤イクラ']];
 const add=(r,t)=>{const x=r.summary||{};rows.push([t,x.playedAt||'',x.stage||'',x.mode||x.kind||'',x.rule||x.danger||'',x.result||(x.clear?'CLEAR':'FAILED'),x.weapon||'',x.kills??'',x.deaths??'',x.paint??'',x.goldEggs??'',x.powerEggs??'']);};
 const ok=r=>(!from||dateOf(r)>=from)&&(!to||dateOf(r)<=to);
 if(type!=='salmon')s.records.battle.filter(ok).forEach(r=>add(r,'バトル'));
 if(type!=='battle')s.records.salmon.filter(ok).forEach(r=>add(r,'サーモンラン'));
 const csv='\ufeff'+rows.map(row=>row.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\r\n'),blob=new Blob([csv],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='Horagai-report-'+new Date().toISOString().slice(0,10)+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),4000);
}
function exportProfile(s){
 const name=localStorage.getItem('hbv-profile-name')||s.records.battle[0]?.summary?.playerName||'プレイヤー',color=localStorage.getItem('hbv-profile-color')||'#ee7042',canvas=document.createElement('canvas');canvas.width=1200;canvas.height=630;const ctx=canvas.getContext('2d');if(!ctx)return;
 const paint=(fill=true)=>{if(fill){ctx.fillStyle=color;ctx.fillRect(0,0,canvas.width,canvas.height);}ctx.fillStyle='#fff';ctx.font='700 30px sans-serif';ctx.fillText('HORAGAI BAY VIEWER',70,90);ctx.font='800 64px sans-serif';ctx.fillText(name,70,210);ctx.font='500 30px sans-serif';ctx.fillText('バトル '+s.records.battle.length+' 試合',70,330);ctx.fillText('サーモンラン '+s.records.salmon.length+' 回',70,390);const a=document.createElement('a');a.href=canvas.toDataURL('image/png');a.download='Horagai-profile.png';a.click();};
 const bg=localStorage.getItem('hbv-profile-bg');if(bg){const image=new Image();image.onload=()=>{ctx.drawImage(image,0,0,1200,630);ctx.fillStyle='#0007';ctx.fillRect(0,0,1200,630);paint(false);};image.onerror=()=>paint(true);image.src=bg;}else paint();
}

export function renderV2Screen(screen,s){if(screen==='home')return home(s);if(screen==='calendar')return calendar(s);if(screen==='achievements')return achievements(s);return '<div class="v2-page"><h1>準備中</h1><p class="muted">この画面は次の実装工程で追加します。</p></div>';}
export function bindV2Screen(root,s,render){
 root.onclick=e=>{
  const record=e.target.closest('[data-v2-record]');if(record){goDetail(record.dataset.v2Record);return;}
  const nav=e.target.closest('[data-v2-nav]');if(nav){s.screen=nav.dataset.v2Nav;render();return;}
  const button=e.target.closest('[data-v2-action]');if(!button)return;const a=button.dataset.v2Action,id=button.dataset.id;
  if(a==='home-edit'){localStorage.setItem('hbv-home-edit',String(localStorage.getItem('hbv-home-edit')!=='true'));render();return;}
  if(a.startsWith('home-layout-')){
   let saved=[];try{saved=JSON.parse(localStorage.getItem('hbv-home-layouts-v2')||'[]')}catch{}
   let layout=JSON.parse(localStorage.getItem('hbv-home-layout-v2')||'[]'),active=localStorage.getItem('hbv-home-active-layout')||'';
   if(a==='home-layout-save'){const name=prompt('レイアウト名');if(name?.trim()){const id='layout-'+Date.now();saved.push({id,name:name.trim(),widgets:layout});localStorage.setItem('hbv-home-layouts-v2',JSON.stringify(saved));localStorage.setItem('hbv-home-active-layout',id);}}
   if(a==='home-layout-copy'){const name=prompt('複製するレイアウト名');if(name?.trim()){const id='layout-'+Date.now();saved.push({id,name:name.trim(),widgets:[...layout]});localStorage.setItem('hbv-home-layouts-v2',JSON.stringify(saved));localStorage.setItem('hbv-home-active-layout',id);}}
   if(a==='home-layout-rename'){const item=saved.find(x=>x.id===active),name=item?prompt('新しいレイアウト名',item.name):null;if(item&&name?.trim()){item.name=name.trim();localStorage.setItem('hbv-home-layouts-v2',JSON.stringify(saved));}}
   if(a==='home-layout-delete'){if(active&&confirm('このレイアウトを削除しますか？')){saved=saved.filter(x=>x.id!==active);localStorage.setItem('hbv-home-layouts-v2',JSON.stringify(saved));localStorage.removeItem('hbv-home-active-layout');}}
   if(a==='home-layout-reset'){if(confirm('ホームの並び順とサイズを初期状態に戻しますか？')){localStorage.removeItem('hbv-home-layout-v2');localStorage.removeItem('hbv-home-sizes-v2');localStorage.removeItem('hbv-home-active-layout');}}
   render();return;
  }
  if(['home-hide','home-show','home-up','home-down'].includes(a)){let layout=JSON.parse(localStorage.getItem('hbv-home-layout-v2')||'["battle","salmon","win","success","storage","import"]');if(a==='home-hide')layout=layout.filter(x=>x!==id);if(a==='home-show'&&!layout.includes(id))layout.push(id);if(a==='home-up'||a==='home-down'){const i=layout.indexOf(id),j=i+(a==='home-up'?-1:1);if(i>=0&&j>=0&&j<layout.length)[layout[i],layout[j]]=[layout[j],layout[i]];}localStorage.setItem('hbv-home-layout-v2',JSON.stringify(layout));render();return;}
  if(a==='calendar-type'){localStorage.setItem('hbv-calendar-type',button.dataset.value);render();return;}
  if(a==='calendar-day'){localStorage.setItem('hbv-calendar-selected',button.dataset.date);localStorage.setItem('hbv-calendar-month',button.dataset.date.slice(0,7));render();return;}
  if(a==='calendar-prev'||a==='calendar-next'){const value=localStorage.getItem('hbv-calendar-month')||new Date().toISOString().slice(0,7),d=new Date(value+'-01T00:00:00');d.setMonth(d.getMonth()+(a==='calendar-prev'?-1:1));localStorage.setItem('hbv-calendar-month',d.toISOString().slice(0,7));render();return;}
  if(a==='report-csv'){exportCSV(s);return;}
  if(a==='report-print'){window.print();return;}
  if(a==='profile-export'){exportProfile(s);return;}
  if(a==='profile-clear-bg'){localStorage.removeItem('hbv-profile-bg');render();return;}
 };
 root.ondragstart=e=>{const card=e.target.closest('.v2-widget[draggable="true"]');if(card){e.dataTransfer.setData('text/plain',card.dataset.widgetId);e.dataTransfer.effectAllowed='move';}};
 root.ondragover=e=>{if(e.target.closest('.v2-widget[draggable="true"]'))e.preventDefault();};
 root.ondrop=e=>{const target=e.target.closest('.v2-widget[draggable="true"]');if(!target)return;e.preventDefault();const source=e.dataTransfer.getData('text/plain');const dest=target.dataset.widgetId;if(!source||source===dest)return;const layout=JSON.parse(localStorage.getItem('hbv-home-layout-v2')||'[]'),from=layout.indexOf(source),to=layout.indexOf(dest);if(from<0||to<0)return;layout.splice(from,1);layout.splice(to,0,source);localStorage.setItem('hbv-home-layout-v2',JSON.stringify(layout));render();};
 root.onchange=e=>{
  const k=e.target.dataset.v2Change;
  if(k==='calendar-view'){localStorage.setItem('hbv-calendar-view',e.target.value);render();}
  if(k==='home-size'){let sizes={};try{sizes=JSON.parse(localStorage.getItem('hbv-home-sizes-v2')||'{}')}catch{}sizes[e.target.dataset.id]=e.target.value;localStorage.setItem('hbv-home-sizes-v2',JSON.stringify(sizes));render();}
  if(k==='home-layout-select'){const saved=JSON.parse(localStorage.getItem('hbv-home-layouts-v2')||'[]'),item=saved.find(x=>x.id===e.target.value);if(item){localStorage.setItem('hbv-home-layout-v2',JSON.stringify(item.widgets));localStorage.setItem('hbv-home-active-layout',item.id);}else{localStorage.removeItem('hbv-home-active-layout');}render();}
  if(k==='report-type'){localStorage.setItem('hbv-report-type',e.target.value);render();}
  if(k==='report-from'||k==='report-to'){localStorage.setItem(k==='report-from'?'hbv-report-from':'hbv-report-to',e.target.value);render();}
  if(k==='compare-left'||k==='compare-right'){const dim=e.target.dataset.dimension;localStorage.setItem('hbv-'+dim+'-'+(k==='compare-left'?'left':'right'),e.target.value);render();}
  if(k==='profile-name'){localStorage.setItem('hbv-profile-name',e.target.value);render();}
  if(k==='equip-title'){localStorage.setItem('hbv-equipped-title',e.target.value);render();}
  if(k==='profile-color'){localStorage.setItem('hbv-profile-color',e.target.value);render();}
  if(k==='profile-badges'){localStorage.setItem('hbv-equipped-badges',JSON.stringify(e.target.value.split(',').map(x=>x.trim()).filter(Boolean)));render();}
  if(k==='achievement-notify'||k==='achievement-animation'||k==='achievement-sound'){localStorage.setItem('hbv-'+k,e.target.checked?'true':'false');}
  if(k==='profile-image'){const file=e.target.files?.[0];if(file){if(file.size>2*1024*1024){alert('画像は2MB以下にしてください');return;}const reader=new FileReader();reader.onload=()=>{localStorage.setItem('hbv-profile-bg',String(reader.result));render();};reader.readAsDataURL(file);}}
 };
}
