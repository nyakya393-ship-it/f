import {makeChart,ensureChartSupport} from './charts.js';

const SETTINGS_KEY='hbv-analysis-v3-settings';
const HISTORY_KEY='hbv-analysis-v3-history';
const QUEUE_KEY='hbv-analysis-v3-queue';
const SNAPSHOT_KEY='hbv-analysis-v3-snapshot';
const COMPARE_KEY='hbv-analysis-v3-comparisons';
const RANK_KEY='hbv-analysis-v3-rank-periods';
const TYPE_NAMES=['連勝・連敗','勝率・敗率','ブキ成績','ステージ成績','ルール成績','曜日・時間帯','SR連続記録','SR成功率','オカシラ・オオモノ','ランキング'];
const DEFAULT_PRIORITY=['high','medium','medium','medium','low','low','high','medium','medium','low'];
const PRIORITIES={high:'高',medium:'中',low:'低'};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const finite=v=>v!==null&&v!==undefined&&v!==''&&Number.isFinite(Number(v));
const num=(v,d=1)=>finite(v)?Number(v).toLocaleString('ja-JP',{maximumFractionDigits:d}):'—';
const percent=v=>finite(v)?Number(v).toFixed(1)+'%':'—';
const read=(key,fallback)=>{try{const v=JSON.parse(localStorage.getItem(key));return v??fallback;}catch{return fallback;}};
const write=(key,value)=>{try{localStorage.setItem(key,JSON.stringify(value));return true;}catch{return false;}};
const dateOf=r=>{const v=r?.playedAt||r?.summary?.playedAt;if(!v)return null;const d=new Date(v);return Number.isFinite(d.getTime())?d:null;};
const ordered=a=>[...(a||[])].sort((x,y)=>(dateOf(x)?.getTime()||0)-(dateOf(y)?.getTime()||0));
const timeBand=d=>{const h=d.getHours();return h<5?'深夜':h<8?'早朝':h<12?'朝':h<16?'昼':h<19?'夕方':'夜';};
const bands=['深夜','早朝','朝','昼','夕方','夜'];
const weekdays=['日','月','火','水','木','金','土'];
function defaultSettings(){return {enabled:true,sound:true,explained:false,types:Object.fromEntries(TYPE_NAMES.map((x,i)=>[String(i),true])),priorities:Object.fromEntries(TYPE_NAMES.map((x,i)=>[String(i),DEFAULT_PRIORITY[i]])),popup:{high:true,medium:true,low:true},soundPriority:{high:true,medium:true,low:true},pauseManual:false,pauseUntil:null,historySort:'new',filters:Object.fromEntries(TYPE_NAMES.map((x,i)=>[String(i),true]))};}
function settings(){return {...defaultSettings(),...read(SETTINGS_KEY,{}),types:{...defaultSettings().types,...read(SETTINGS_KEY,{}).types},priorities:{...defaultSettings().priorities,...read(SETTINGS_KEY,{}).priorities},popup:{...defaultSettings().popup,...read(SETTINGS_KEY,{}).popup},soundPriority:{...defaultSettings().soundPriority,...read(SETTINGS_KEY,{}).soundPriority},filters:{...defaultSettings().filters,...read(SETTINGS_KEY,{}).filters}};}
function saveSettings(s){write(SETTINGS_KEY,s);}
function history(){const value=read(HISTORY_KEY,[]);return Array.isArray(value)?value:[];}
function saveHistory(items){if(write(HISTORY_KEY,items))return;let copy=items.slice();while(copy.length>20&&!write(HISTORY_KEY,copy))copy=copy.slice(Math.ceil(copy.length/5));}
function queue(){const value=read(QUEUE_KEY,[]);return Array.isArray(value)?value.slice(0,10):[];}
function saveQueue(items){write(QUEUE_KEY,items);}
function validBattle(r){return battleOutcome(r)!==null;}
function battleOutcome(r){const raw=r?.summary?.rawResult||r?.summary?.result;return raw==='WIN'||raw==='LOSE'?raw:null;}
function salmonOutcome(r){const s=r?.summary||{};if(Object.prototype.hasOwnProperty.call(s,'resultWave')){if(!finite(s.resultWave))return null;const n=Number(s.resultWave);if(n===0)return s.clear===false?null:'success';if(n>=1&&n<=5)return 'failure';return null;}return typeof s.clear==='boolean'?s.clear?'success':'failure':null;}
function wavesOf(r){const saved=r?.summary?.waves;if(Array.isArray(saved))return saved;try{const coop=JSON.parse(r?.raw||'{}')?.coopHistoryDetail;return (coop?.waveResults||[]).map(w=>({waveNumber:w.waveNumber,tide:w.waterLevel,quota:w.deliverNorm,delivered:w.teamDeliverCount,specialWave:w.eventWave?.name||'',goldenPopCount:w.goldenPopCount}));}catch{return [];}}
function streakGroups(records,type){const rows=ordered(records),groups=[];let current=null;for(const r of rows){const outcome=type==='battle'?battleOutcome(r):salmonOutcome(r);if(!outcome)continue;const key=type==='battle'?outcome:(outcome==='success'?'success':'failure');if(!current||current.result!==key){current={result:key,records:[]};groups.push(current);}current.records.push(r);}return groups.map(g=>({...g,start:dateOf(g.records[0]),end:dateOf(g.records[g.records.length-1]),count:g.records.length}));}
function currentStreak(records,type){const g=streakGroups(records,type);return g[g.length-1]||null;}
function maxStreak(records,type,result){const a=streakGroups(records,type).filter(x=>!result||x.result===result);return a.reduce((m,x)=>x.count>m.count?x:m,{count:0,records:[]});}
function avg(rows,key){const v=rows.map(r=>r.summary?.[key]).filter(finite).map(Number);return v.length?v.reduce((a,b)=>a+b,0)/v.length:null;}
function rate(rows,type){const valid=rows.filter(r=>type==='battle'?validBattle(r):salmonOutcome(r)!==null);if(!valid.length)return null;const success=valid.filter(r=>type==='battle'?battleOutcome(r)==='WIN':salmonOutcome(r)==='success').length;return success/valid.length*100;}
function recordStats(r,type){const s=r.summary||{};if(type==='battle')return {result:s.result||'結果不明',kills:s.kills,deaths:s.deaths,assists:s.assists,specials:s.specials,paint:s.paint};return {result:salmonOutcome(r)==='success'?'成功':salmonOutcome(r)==='failure'?'失敗':'未完了',gold:s.goldEggs,red:s.powerEggs,rescues:s.rescues,deaths:s.deaths,danger:s.danger};}
function detailsHTML(g,type){
 const title=type==='battle'?(g.result==='WIN'?'連勝':'連敗'):(g.result==='success'?'連続成功':'連続失敗');
 const rows=g.records.slice().reverse().map(r=>{
  const s=r.summary||{},d=dateOf(r),st=recordStats(r,type);
  const extra=type==='battle'?'K '+num(st.kills,0)+' / D '+num(st.deaths,0)+' / A '+num(st.assists,0)+' / SP '+num(st.specials,0)+' / 塗り '+num(st.paint,0):'金 '+num(st.gold,0)+' / 赤 '+num(st.red,0)+' / 救助 '+num(st.rescues,0)+' / デス '+num(st.deaths,0);
  const meta=type==='battle'?[s.mode,s.rule,s.weapon,s.stage].filter(Boolean).join(' ・ '):[s.kind,s.stage,'危険度 '+num(s.danger,0)+'%'].filter(Boolean).join(' ・ ');
  const waves=type==='salmon'?wavesOf(r).map(w=>'WAVE '+w.waveNumber+'：納品 '+num(w.delivered,0)+' / '+num(w.quota,0)+' ・ '+({0:'干潮',1:'通常潮',2:'満潮'}[w.tide]||'潮位不明')+(w.specialWave?' ・ '+w.specialWave:'')).join(' ｜ '):'';
  return '<button class="v3-detail-row" data-v3-record="'+esc(r.id)+'"><span>'+esc(d?d.toLocaleString('ja-JP'):'日時不明')+'</span><b>'+esc(meta||'詳細情報なし')+'</b><small>'+extra+(waves?' ・ '+esc(waves):'')+'</small></button>';
 }).join('');
 return '<div class="v3-modal-head"><div><h2>'+title+' '+g.count+'件</h2><p>'+esc(g.start?.toLocaleString('ja-JP')||'日時不明')+' ～ '+esc(g.end?.toLocaleString('ja-JP')||'日時不明')+'</p></div><button class="icon-button" data-v3-close aria-label="閉じる">×</button></div><div class="v3-detail-list">'+rows+'</div>';
}
function showDialog(html){let root=document.getElementById('v3-modal-root');if(!root){root=document.createElement('div');root.id='v3-modal-root';document.body.appendChild(root);}root.innerHTML='<div class="v3-overlay" data-v3-close><section class="v3-dialog" role="dialog" aria-modal="true">'+html+'</section></div>';root.querySelector('.v3-overlay').addEventListener('click',e=>{if(e.target===e.currentTarget||e.target.closest('[data-v3-close]'))closeDialog();});}
function closeDialog(){const root=document.getElementById('v3-modal-root');if(root)root.innerHTML='';}
function openStreak(g,type){showDialog(detailsHTML(g,type));const root=document.getElementById('v3-modal-root');root.querySelectorAll('[data-v3-record]').forEach(b=>b.addEventListener('click',()=>{const id=b.dataset.v3Record;closeDialog();window.dispatchEvent(new CustomEvent('v3-open-record',{detail:id}));}));}
function streakPanel(records,type){
 const groups=streakGroups(records,type),current=currentStreak(records,type),win=maxStreak(records,type,type==='battle'?'WIN':'success'),loss=maxStreak(records,type,type==='battle'?'LOSE':'failure'),label=type==='battle'?'連勝・連敗':'成功・失敗連続記録';
 const currentLabel=current?(type==='battle'?(current.result==='WIN'?'連勝':'連敗'):(current.result==='success'?'連続成功':'連続失敗')):'記録なし',avgLen=groups.length?groups.reduce((a,b)=>a+b.count,0)/groups.length:null;
 const all=groups.slice().reverse(),makeRows=(list,offset=0)=>list.map((g,i)=>'<button class="v3-streak-row" data-v3-streak="'+(i+offset)+'" data-v3-type="'+type+'"><span class="v3-streak-mark '+(g.result==='WIN'||g.result==='success'?'good':'bad')+'"></span><span><b>'+(type==='battle'?(g.result==='WIN'?'連勝':'連敗'):(g.result==='success'?'連続成功':'連続失敗'))+'</b><small>'+esc(g.start?.toLocaleDateString('ja-JP')||'日時不明')+' ～ '+esc(g.end?.toLocaleDateString('ja-JP')||'日時不明')+'</small></span><strong>'+g.count+'件</strong></button>').join('');
 const recent=all.slice(0,12),older=all.slice(12);
 return '<section class="card analysis-section v3-section"><div class="analysis-section-head"><div><h2>'+label+'</h2><p class="muted">対象記録 '+records.length+'件 ・ 有効な結果のみで判定</p></div></div><div class="v3-stat-grid"><div><small>現在</small><b>'+currentLabel+' '+(current?.count||0)+'</b></div><div><small>最大連勝・成功</small><b>'+win.count+'件</b><small>'+esc(win.end?.toLocaleDateString('ja-JP')||'達成記録なし')+'</small></div><div><small>最大連敗・失敗</small><b>'+loss.count+'件</b><small>'+esc(loss.end?.toLocaleDateString('ja-JP')||'達成記録なし')+'</small></div><div><small>平均継続</small><b>'+num(avgLen)+'件</b><small>連続記録 '+groups.length+'回</small></div></div><div class="v3-streak-chart-tabs" role="tablist" aria-label="連続記録グラフ"><button type="button" class="active" data-v3-action="streak-chart-tab" data-v3-type="'+type+'" data-v3-chart="progress">試合・バイトごとの推移</button><button type="button" data-v3-action="streak-chart-tab" data-v3-type="'+type+'" data-v3-chart="distribution">連続数の分布</button><button type="button" data-v3-action="streak-chart-tab" data-v3-type="'+type+'" data-v3-chart="period">期間ごとの比較</button><button type="button" data-v3-action="streak-chart-tab" data-v3-type="'+type+'" data-v3-chart="maximum">最大記録の推移</button></div><div class="v3-chart-wrap"><canvas id="v3-streak-'+type+'-chart"></canvas></div><h3 class="v3-subtitle">連続記録の履歴（新しい順）</h3><div class="v3-streak-list">'+(makeRows(recent)||'<p class="muted">連続記録はありません。</p>')+'</div>'+(older.length?'<details class="v3-history-expand"><summary>過去の連続記録をすべて表示（残り'+older.length+'件）</summary><div class="v3-streak-list">'+makeRows(older,12)+'</div></details>':'')+'</section>';
}
function weekdayDateOf(r){
 const timed=dateOf(r);if(timed)return timed;
 const s=r?.summary||{},raw=s.playedDate||s.date||r?.playedDate||r?.date||s.playedAt||r?.playedAt;
 if(typeof raw!=='string'||!/^\\d{4}-\\d{2}-\\d{2}$/.test(raw))return null;
 const d=new Date(raw+'T00:00:00');return Number.isFinite(d.getTime())?d:null;
}
function hasTimeOf(r){
 const s=r?.summary||{},raw=s.playedAt||r?.playedAt;
 if(typeof raw==='number')return finite(raw);
 return typeof raw==='string'&&/^\\d{4}-\\d{2}-\\d{2}[T ]\\d{2}:\\d{2}/.test(raw);
}
function heatData(records,type){
 const cells=Array.from({length:7},()=>Array.from({length:6},()=>[])),weekdaysData=Array.from({length:7},()=>[]),timebands=Array.from({length:6},()=>[]),untimed=[];
 for(const r of records){
  const d=weekdayDateOf(r);if(!d)continue;
  weekdaysData[d.getDay()].push(r);
  if(!hasTimeOf(r)){untimed.push(r);continue;}
  const t=dateOf(r);if(!t)continue;
  const band=bands.indexOf(timeBand(t));if(band<0)continue;
  cells[d.getDay()][band].push(r);timebands[band].push(r);
 }
 return {cells,weekdays:weekdaysData,timebands,untimed};
}
function heatPanel(records,type){
 const data=heatData(records,type),cells=data.cells;
 const cell=(items,day,band)=>{const v=rate(items,type),opacity=items.length?Math.max(.12,Math.min(.85,(v??0)/100)):.05;return '<td><button class="v3-heat-cell" data-v3-heat="'+day+','+band+'" data-v3-type="'+type+'" style="--heat:'+opacity+'"><b>'+(items.length?percent(v):'—')+'</b><small>'+items.length+'件</small></button></td>';};
 const rows=cells.map((row,day)=>'<tr><th>'+weekdays[day]+'</th>'+row.map((items,band)=>cell(items,day,band)).join('')+'</tr>').join('');
 const summaries=(items,label,axis)=>'<button class="v3-heat-summary" data-v3-heat="'+(axis==='weekday'?label+',-1':'-1,'+label)+'" data-v3-type="'+type+'"><span>'+esc(axis==='weekday'?weekdays[label]+'曜日':bands[label])+'</span><b>'+percent(rate(items,type))+'</b><small>'+items.length+'件</small></button>';
 const weekdayCards=data.weekdays.map((items,day)=>summaries(items,day,'weekday')).join('');
 const timeCards=data.timebands.map((items,band)=>summaries(items,band,'timeband')).join('');
 const untimed=data.untimed.length?'<p class="muted v3-note">時刻がない記録 '+data.untimed.length+'件は曜日集計に含め、時間帯・ヒートマップからは除外しています。</p>':'';
 return '<section class="card analysis-section v3-section"><div class="analysis-section-head"><div><h2>曜日・時間帯分析</h2><p class="muted">曜日集計には日付のみの記録も含みます。時間帯とヒートマップは時刻がある記録のみです。</p></div></div><h3 class="v3-subtitle">曜日別</h3><div class="v3-heat-summary-grid">'+weekdayCards+'</div><h3 class="v3-subtitle">時間帯別</h3><div class="v3-heat-summary-grid">'+timeCards+'</div><h3 class="v3-subtitle">曜日 × 時間帯</h3><div class="v3-heat-scroll"><table class="v3-heat"><thead><tr><th>曜日</th>'+bands.map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+rows+'</tbody></table></div>'+untimed+'</section>';
}
function heatDetail(records,type,day,band){
 const data=heatData(records,type),items=day>=0&&band>=0?data.cells[day][band]:day>=0?data.weekdays[day]:data.timebands[band];
 const valid=items.filter(r=>type==='battle'?validBattle(r):salmonOutcome(r)!==null),good=valid.filter(r=>type==='battle'?battleOutcome(r)==='WIN':salmonOutcome(r)==='success').length,bad=valid.length-good;
 const avgFields=type==='battle'?[['平均K','kills'],['平均D','deaths'],['平均SP','specials']]:[['平均金イクラ','goldEggs'],['平均赤イクラ','powerEggs'],['平均救助','rescues'],['平均デス','deaths'],['平均危険度','danger'],['平均オオモノ撃破','bossDefeats']];
 const stats='<div><small>記録数</small><b>'+items.length+'件</b></div><div><small>結果あり</small><b>'+valid.length+'件</b></div><div><small>'+(type==='battle'?'勝利':'成功')+'</small><b>'+good+'件</b></div><div><small>'+(type==='battle'?'敗北':'失敗')+'</small><b>'+bad+'件</b></div>'+avgFields.map(([label,key])=>'<div><small>'+label+'</small><b>'+num(avg(items,key))+'</b></div>').join('');
 const lines=items.slice().sort((a,b)=>(dateOf(b)?.getTime()||weekdayDateOf(b)?.getTime()||0)-(dateOf(a)?.getTime()||weekdayDateOf(a)?.getTime()||0)).map(r=>{
  const d=weekdayDateOf(r),s=r.summary||{},outcome=type==='battle'?battleOutcome(r):salmonOutcome(r),extra=type==='battle'?'K '+num(s.kills,0)+' / D '+num(s.deaths,0)+' / SP '+num(s.specials,0):'金 '+num(s.goldEggs,0)+' / 赤 '+num(s.powerEggs,0)+' / 救助 '+num(s.rescues,0)+' / デス '+num(s.deaths,0);
  return '<div class="v3-history-row"><span>'+esc(d?d.toLocaleDateString('ja-JP')+(hasTimeOf(r)?' '+dateOf(r).toLocaleTimeString('ja-JP',{hour:'2-digit',minute:'2-digit'}):'（時刻不明）'):'日時不明')+'</span><b>'+esc(s.stage||'ステージ不明')+'</b><strong>'+esc(outcome||'対象外')+'</strong><small>'+extra+'</small></div>';
 }).join('');
 const title=day>=0&&band>=0?weekdays[day]+'曜日・'+bands[band]:day>=0?weekdays[day]+'曜日':bands[band]+'時間帯';
 return '<div class="v3-modal-head"><div><h2>'+title+'</h2><p>'+items.length+'件 ・ '+(type==='battle'?'勝率 ':'成功率 ')+percent(valid.length?good/valid.length*100:null)+'</p></div><button class="icon-button" data-v3-close>×</button></div><div class="v3-stat-grid">'+stats+'</div><div class="v3-detail-list">'+(lines||'<p class="muted">記録がありません。</p>')+'</div>';
}
function metricValue(rows,type,key){
 if(key==='rate')return rate(rows,type);
 if(key==='kd'){const k=rows.reduce((a,r)=>a+(finite(r.summary?.kills)?Number(r.summary.kills):0),0),d=rows.reduce((a,r)=>a+(finite(r.summary?.deaths)?Number(r.summary.deaths):0),0);return d?k/d:null;}
 const map=type==='battle'?{kills:'kills',deaths:'deaths',assists:'assists',specials:'specials',paint:'paint'}:{gold:'goldEggs',red:'powerEggs',rescues:'rescues',deaths:'deaths',danger:'danger',boss:'bossDefeats'};
 return avg(rows,map[key]||key);
}
function trendSeries(records,type,aggregation='match',metric='rate'){const valid=ordered(records).filter(r=>type==='battle'?validBattle(r):salmonOutcome(r)!==null),value=r=>metricValue([r],type,metric);if(aggregation==='match'){const rows=valid.slice(-120);return {labels:rows.map(r=>dateOf(r)?.toLocaleDateString('ja-JP')||''),values:rows.map(value)};}const groups=new Map();for(const r of valid){const d=dateOf(r);if(!d)continue;const x=new Date(d);let key;if(aggregation==='day')key=x.toLocaleDateString('sv-SE');else if(aggregation==='week'){x.setDate(x.getDate()-((x.getDay()+6)%7));key='週 '+x.toLocaleDateString('ja-JP');}else{x.setDate(1);key=x.getFullYear()+'年'+(x.getMonth()+1)+'月';}if(!groups.has(key))groups.set(key,[]);groups.get(key).push(r);}const entries=[...groups.entries()].slice(-120);return {labels:entries.map(x=>x[0]),values:entries.map(x=>metricValue(x[1],type,metric))};}
function compareTrend(records,type){const valid=ordered(records).filter(r=>type==='battle'?validBattle(r):salmonOutcome(r)!==null),latest=valid.slice(-20),previous=valid.slice(-40,-20),all=valid;const a=rate(latest,type),b=rate(previous,type),c=rate(all,type);return {latest:a,previous:b,all:c,latestCount:latest.length,previousCount:previous.length,allCount:all.length,diff:a==null||b==null?null:a-b};}
function trendMetricDefinitions(type){
 return type==='battle'?[
  {key:'rate',label:'勝率',absolute:3,relative:5,unit:'%',higher:true},
  {key:'kills',label:'平均キル',absolute:1,relative:5,higher:true},
  {key:'deaths',label:'平均デス',absolute:1,relative:5,higher:false},
  {key:'assists',label:'平均アシスト',absolute:1,relative:5,higher:true},
  {key:'specials',label:'平均SP',absolute:1,relative:5,higher:true},
  {key:'paint',label:'平均塗り',absolute:100,relative:5,higher:true},
  {key:'kd',label:'K/D比',absolute:.1,relative:5,higher:true}
 ]:[
  {key:'rate',label:'成功率',absolute:3,relative:5,unit:'%',higher:true},
  {key:'gold',label:'平均金イクラ',absolute:1,relative:5,higher:true},
  {key:'red',label:'平均赤イクラ',absolute:1,relative:5,higher:true},
  {key:'rescues',label:'平均救助',absolute:1,relative:5,higher:true},
  {key:'deaths',label:'平均デス',absolute:1,relative:5,higher:false},
  {key:'danger',label:'平均危険度',absolute:1,relative:5,higher:null},
  {key:'boss',label:'平均オオモノ撃破',absolute:1,relative:5,higher:true}
 ];
}
function judgeTrend(base,next,def,count){
 if(!finite(base)||!finite(next)||count<5)return '参考';
 const diff=Number(next)-Number(base),absolute=Math.abs(diff),relative=Number(base)===0?Infinity:absolute/Math.abs(Number(base))*100;
 if(absolute<def.absolute||relative<def.relative)return '安定';
 const rising=diff>0;
 if(def.higher===null)return rising?'上昇':'下降';
 return (def.higher?rising:!rising)?'改善':'悪化';
}
function trendMetricRows(records,type){
 const valid=ordered(records).filter(r=>type==='battle'?validBattle(r):salmonOutcome(r)!==null),latest=valid.slice(-20),previous=valid.slice(-40,-20);
 return trendMetricDefinitions(type).map(def=>{
  const a=metricValue(latest,type,def.key),b=metricValue(previous,type,def.key),all=metricValue(valid,type,def.key);
  const short=judgeTrend(b,a,def,Math.min(latest.length,previous.length)),long=judgeTrend(all,a,def,latest.length);
  return {...def,latest:a,previous:b,all,short,long};
 });
}
function trendPanel(records,type){const t=compareTrend(records,type),metrics=trendMetricRows(records,type),up=metrics.filter(x=>x.short==='改善'||x.short==='上昇').length,down=metrics.filter(x=>x.short==='悪化'||x.short==='下降').length,overall=up===down?'安定':up>down?'上昇':'下降',rows=metrics.map(x=>'<tr><th>'+x.label+'</th><td>'+num(x.latest)+(x.unit||'')+'</td><td>'+num(x.previous)+(x.unit||'')+'</td><td>'+x.short+'</td><td>'+num(x.all)+(x.unit||'')+'</td><td>'+x.long+'</td></tr>').join(''),defs=trendMetricDefinitions(type),opts=defs.map(x=>'<option value="'+x.key+'">'+x.label+'</option>').join(''),checks=defs.map((x,i)=>'<label class="v3-trend-metric-choice"><input type="checkbox" data-v3-trend-series="'+type+'" value="'+x.key+'" '+(i===0?'checked':'')+'> '+x.label+'</label>').join('');return '<section class="card analysis-section v3-section"><div class="analysis-section-head"><div><h2>成績の推移・調子</h2><p class="muted">直近20件と前20件、直近20件と全期間平均を比較。20件未満は参考値として表示。</p></div><span class="v3-trend-state">'+overall+'</span></div><div class="v3-stat-grid"><div><small>直近 '+t.latestCount+'件</small><b>'+percent(t.latest)+'</b></div><div><small>比較対象 '+t.previousCount+'件</small><b>'+percent(t.previous)+'</b></div><div><small>全期間 '+t.allCount+'件</small><b>'+percent(t.all)+'</b></div><div><small>勝率・成功率の変化</small><b>'+(t.diff==null?'—':(t.diff>0?'+':'')+t.diff.toFixed(1)+'pt')+'</b></div></div><div class="v3-chart-controls"><label>集計<select class="field" id="v3-trend-range-'+type+'"><option value="match">1試合・1バイトごと</option><option value="day">日別</option><option value="week">週別</option><option value="month">月別</option></select></label><label>表示指標<select class="field" id="v3-trend-metric-'+type+'">'+opts+'</select></label><label>グラフ<select class="field" id="v3-trend-chart-'+type+'"><option value="line">折れ線</option><option value="bar">棒</option></select></label><label>表示範囲<select class="field" id="v3-trend-window-'+type+'"><option value="10">直近10件</option><option value="20">直近20件</option><option value="50">直近50件</option><option value="100">直近100件</option><option value="all">すべて</option></select></label></div><details class="v3-trend-series"><summary>比較する指標を選択</summary><div class="v3-trend-series-grid">'+checks+'</div><p class="muted">複数指標を選ぶと、各指標の最初の値を100として推移を比較します。</p></details><div class="v3-chart-wrap"><canvas id="v3-trend-'+type+'"></canvas></div><h3 class="v3-subtitle">指標別の短期・長期判定</h3><div class="analysis-table-scroll"><table class="analysis-table"><thead><tr><th>指標</th><th>直近</th><th>前20件</th><th>短期</th><th>全期間平均</th><th>長期</th></tr></thead><tbody>'+rows+'</tbody></table></div><p class="muted v3-note">短期・長期は独立して判定。デスは少ないほど改善、危険度は増減として表示します。必要データがない指標は判定対象外です。</p></section>';}
function dimensionRows(records,type,dimension){
 const map=new Map();
 const add=(name,record)=>{if(!name)return;const key=String(name);if(!map.has(key))map.set(key,[]);map.get(key).push(record);};
 for(const r of records){
  const s=r.summary||{},day=weekdayDateOf(r),timed=hasTimeOf(r)?dateOf(r):null;
  if(dimension==='weekday'){if(day)add(weekdays[day.getDay()]+'曜日',r);continue;}
  if(dimension==='timeband'){if(timed)add(timeBand(timed),r);continue;}
  if(dimension==='danger'){if(finite(s.danger))add(String(s.danger)+'%',r);continue;}
  if(dimension==='king'){
   const kings=Array.isArray(s.kingBosses)&&s.kingBosses.length?s.kingBosses.map(x=>x?.name).filter(Boolean):(s.bossName?[s.bossName]:[]);
   for(const name of new Set(kings))add(name,r);
   continue;
  }
  if(dimension==='enemy'){
   const enemies=Array.isArray(s.bossEnemies)&&s.bossEnemies.length?s.bossEnemies.map(x=>x?.name).filter(Boolean):(Array.isArray(s.bosses)?s.bosses.filter(x=>!['シャケ','コジャケ'].includes(x)):[]);
   for(const name of new Set(enemies))add(name,r);
   continue;
  }
  add(s[dimension],r);
 }
 return [...map].map(([name,items])=>({name,items,count:items.length,rate:rate(items,type),avgKills:type==='battle'?avg(items,'kills'):avg(items,'goldEggs'),avgDeaths:avg(items,'deaths'),avgSpecials:avg(items,'specials'),avgRed:avg(items,'powerEggs'),avgBoss:avg(items,'bossDefeats')})).filter(x=>x.count>=5&&x.rate!==null).sort((a,b)=>b.rate-a.rate||b.count-a.count||String(a.name).localeCompare(String(b.name),'ja'));
}
function rankPreferences(){return read(RANK_KEY,{common:'all',dimensions:{},limits:{}});}
function periodRecords(records,period){
 if(!period||period==='all')return records;
 const days=period==='7d'?7:period==='30d'?30:90,cut=Date.now()-days*86400000;
 return records.filter(r=>{const d=weekdayDateOf(r);return d&&d.getTime()>=cut;});
}function rankPanel(records,type){
 const prefs=rankPreferences(),dims=type==='battle'?[['weapon','ブキ'],['stage','ステージ'],['rule','ルール'],['weekday','曜日'],['timeband','時間帯']]:[['stage','ステージ'],['danger','危険度'],['king','オカシラ']];
 const pl={all:'全期間','7d':'直近7日','30d':'直近30日','90d':'直近90日'};
 const panels=dims.map(([key,label])=>{
  const id=type+':'+key,period=prefs.dimensions?.[id]||prefs.common||'all',limit=prefs.limits?.[id]||'10',filtered=periodRecords(records,period),rows=dimensionRows(filtered,type,key),n=limit==='all'?rows.length:Number(limit);
  const top=rows.slice(0,n),bottom=[...rows].sort((a,b)=>a.rate-b.rate||b.count-a.count||String(a.name).localeCompare(String(b.name),'ja')).slice(0,n);
  const make=(list,orderedRows)=>list.map(x=>{
   const index=orderedRows.findIndex(y=>y.name===x.name),rank=orderedRows.findIndex(y=>Math.abs(y.rate-x.rate)<1e-9)+1;
   const caution=x.count<10?'<em class="v3-rank-sample">参考値</em>':'';
   return '<button class="v3-rank-row" data-v3-rank="'+esc(key)+'" data-v3-name="'+esc(x.name)+'" data-v3-type="'+type+'" data-v3-period="'+period+'"><span><b class="v3-rank-position">'+rank+'位</b> '+esc(x.name)+caution+'</span><b>'+percent(x.rate)+'</b><small>'+x.count+'件 ・ '+(type==='battle'?'平均K '+num(x.avgKills)+' / D '+num(x.avgDeaths)+' / SP '+num(x.avgSpecials):'平均金 '+num(x.avgKills)+' / 赤 '+num(x.avgRed)+' / 撃破 '+num(x.avgBoss))+'</small></button>';
  }).join('');
  return '<div class="v3-rank-card"><div class="v3-rank-head"><h3>'+label+'</h3><div class="v3-rank-controls"><label>期間<select class="field" data-v3-rank-period="'+id+'">'+Object.entries(pl).map(([v,l])=>'<option value="'+v+'" '+(period===v?'selected':'')+'>'+l+'</option>').join('')+'</select></label><label>件数<select class="field" data-v3-rank-limit="'+id+'">'+[['10','TOP10'],['20','TOP20'],['all','すべて']].map(([v,l])=>'<option value="'+v+'" '+(limit===v?'selected':'')+'>'+l+'</option>').join('')+'</select></label></div></div><p class="muted v3-rank-period-note">'+pl[period]+' ・ 対象 '+filtered.length+'件</p><div class="v3-rank-columns"><div><b class="v3-rank-caption">得意（高い順）</b>'+(make(top,top)||'<p class="muted">対象データなし</p>')+'</div><div><b class="v3-rank-caption">苦手（低い順）</b>'+(make(bottom,bottom)||'<p class="muted">対象データなし</p>')+'</div></div></div>';
 }).join('');
 return '<section class="card analysis-section v3-section"><div class="analysis-section-head"><div><h2>得意・苦手ランキング</h2><p class="muted">5件未満は除外、5～9件は参考値、10件以上は通常値。同率は同じ順位として次の順位を飛ばします。期間と表示件数はランキングごとに変更できます。</p></div></div><div class="v3-rank-common"><label>共通期間<select class="field" data-v3-rank-common><option value="all" '+((prefs.common||'all')==='all'?'selected':'')+'>全期間</option><option value="7d" '+(prefs.common==='7d'?'selected':'')+'>直近7日</option><option value="30d" '+(prefs.common==='30d'?'selected':'')+'>直近30日</option><option value="90d" '+(prefs.common==='90d'?'selected':'')+'>直近90日</option></select></label><small>各ランキングで個別に期間を上書きできます。</small></div>'+panels+'</section>';
}function rankDetail(records,type,dimension,name){
 const matches=r=>{
  const s=r.summary||{},day=weekdayDateOf(r),timed=hasTimeOf(r)?dateOf(r):null;
  if(dimension==='weekday')return !!day&&weekdays[day.getDay()]+'曜日'===name;
  if(dimension==='timeband')return !!timed&&timeBand(timed)===name;
  if(dimension==='danger')return finite(s.danger)&&String(s.danger)+'%'===name;
  if(dimension==='king')return (Array.isArray(s.kingBosses)&&s.kingBosses.length?s.kingBosses.some(x=>x?.name===name):s.bossName===name);
  return String(s[dimension]||'')===name;
 };
 const rows=records.filter(matches).sort((a,b)=>(weekdayDateOf(b)?.getTime()||0)-(weekdayDateOf(a)?.getTime()||0));
 const valid=rows.filter(r=>type==='battle'?validBattle(r):salmonOutcome(r)!==null);
 const metrics=type==='battle'?[['平均K','kills'],['平均D','deaths'],['平均A','assists'],['平均SP','specials'],['平均塗り','paint']]:[['平均金イクラ','goldEggs'],['平均赤イクラ','powerEggs'],['平均救助','rescues'],['平均デス','deaths'],['平均危険度','danger'],['平均オオモノ撃破','bossDefeats']];
 const stats='<div><small>記録数</small><b>'+rows.length+'件</b></div><div><small>勝率・成功率</small><b>'+percent(rate(rows,type))+'</b></div><div><small>有効結果</small><b>'+valid.length+'件</b></div>'+metrics.map(([label,key])=>'<div><small>'+label+'</small><b>'+num(avg(rows,key))+'</b></div>').join('');
 const breakdownKeys=type==='battle'?[['mode','モード'],['rule','ルール'],['stage','ステージ'],['weekday','曜日'],['timeband','時間帯']]:[['kind','バイトの種類'],['stage','ステージ'],['danger','危険度']];
 const breakdown=breakdownKeys.map(([key,label])=>{
  const groups=new Map();for(const r of rows){const day=weekdayDateOf(r),timed=hasTimeOf(r)?dateOf(r):null;const value=key==='weekday'?(day?weekdays[day.getDay()]+'曜日':null):key==='timeband'?(timed?timeBand(timed):null):r.summary?.[key];if(value===null||value===undefined||value==='')continue;const k=key==='danger'?String(value)+'%':String(value);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(r);}
  const list=[...groups].sort((a,b)=>b[1].length-a[1].length).map(([k,items])=>'<div class="v3-rank-breakdown-row"><span>'+esc(k)+'</span><b>'+items.length+'件</b><small>'+(type==='battle'?'勝率 ':'成功率 ')+percent(rate(items,type))+'</small></div>').join('');
  return list?'<h3 class="v3-subtitle">'+label+'別</h3><div class="v3-rank-breakdown">'+list+'</div>':'';
 }).join('');
 const latest=valid.slice(0,10),previous=valid.slice(10,20);
 const trendValue=(items,key)=>key==='rate'?rate(items,type):avg(items,key);
 const trendDefs=[['勝率・成功率','rate'],...metrics];
 const trendRows=trendDefs.map(([label,key])=>{
  const now=trendValue(latest,key),before=trendValue(previous,key),diff=finite(now)&&finite(before)?Number(now)-Number(before):null;
  const delta=diff===null?'—':(diff>0?'+':'')+num(diff)+(key==='rate'?'pt':'');
  return '<div class="v3-rank-breakdown-row"><span>'+label+'</span><b>'+num(now)+(key==='rate'?'%':'')+'</b><small>前10件 '+num(before)+(key==='rate'?'%':'')+' ・ 差 '+delta+'</small></div>';
 }).join('');
 const trendHTML='<h3 class="v3-subtitle">成績の推移（直近10件と前10件）</h3>'+(previous.length?'<div class="v3-rank-breakdown">'+trendRows+'</div>':'<p class="muted">比較できる過去の記録がありません。</p>');
 let extra='';
 if(type==='battle'){
  const awards=new Map();for(const r of rows)for(const award of r.summary?.awards||[])awards.set(award,(awards.get(award)||0)+1);
  const awardRows=[...awards].sort((a,b)=>b[1]-a[1]).map(([label,count])=>'<div class="v3-rank-breakdown-row"><span>'+esc(label)+'</span><b>'+count+'回</b></div>').join('');
  extra=awardRows?'<h3 class="v3-subtitle">表彰の獲得回数</h3><div class="v3-rank-breakdown">'+awardRows+'</div>':'';
 }else if(dimension==='king'){
  const known=rows.map(r=>(r.summary?.kingBosses||[]).find(x=>x?.name===name)).filter(Boolean),judged=known.filter(x=>typeof x.success==='boolean'),wins=judged.filter(x=>x.success).length;
  extra='<h3 class="v3-subtitle">オカシラ討伐結果</h3><div class="v3-stat-grid"><div><small>討伐成功</small><b>'+wins+'件</b></div><div><small>判定あり</small><b>'+judged.length+'件</b></div><div><small>成功率</small><b>'+percent(judged.length?wins/judged.length*100:null)+'</b></div></div>';
 }
 const lines=rows.slice(0,50).map(r=>{
  const s=r.summary||{},d=weekdayDateOf(r),stamp=d?d.toLocaleString('ja-JP'):'日時不明',result=type==='battle'?battleOutcome(r)||'対象外':salmonOutcome(r)==='success'?'成功':salmonOutcome(r)==='failure'?'失敗':'未完了';
  const values=type==='battle'?'K '+num(s.kills,0)+' / D '+num(s.deaths,0)+' / A '+num(s.assists,0)+' / SP '+num(s.specials,0)+' / 塗り '+num(s.paint,0):'金 '+num(s.goldEggs,0)+' / 赤 '+num(s.powerEggs,0)+' / 救助 '+num(s.rescues,0)+' / デス '+num(s.deaths,0)+' / 撃破 '+num(s.bossDefeats,0);
  const waves=type==='salmon'?(s.waves||[]).map(w=>'W'+w.waveNumber+' 納品 '+num(w.delivered,0)+'/'+num(w.quota,0)+' '+({0:'干潮',1:'通常潮',2:'満潮'}[w.tide]||'潮位不明')+(w.specialWave?' '+w.specialWave:'')).join(' ・ '):'';
  return '<div class="v3-history-row"><span>'+esc(stamp)+'</span><b>'+esc(s.stage||'ステージ不明')+'</b><strong>'+esc(result)+'</strong><small>'+values+(waves?' ・ '+esc(waves):'')+'</small></div>';
 }).join('');
 const omitted=rows.length>50?'<p class="muted v3-note">最新50件を表示中（全'+rows.length+'件）。</p>':'';
 return '<div class="v3-modal-head"><div><h2>'+esc(name)+'</h2><p>'+rows.length+'件 ・ '+(type==='battle'?'バトル':'サーモンラン')+'の詳細</p></div><button class="icon-button" data-v3-close>×</button></div><div class="v3-stat-grid">'+stats+'</div>'+breakdown+trendHTML+extra+'<h3 class="v3-subtitle">最近の記録（新しい順）</h3><div class="v3-detail-list">'+(lines||'<p class="muted">記録がありません。</p>')+'</div>'+omitted;
}function comparisonChoices(records,type,dimension){
 if(dimension==='period')return ['全期間','直近7日','直近30日','直近90日'];
 const values=new Set();
 for(const r of records){
  const s=r.summary||{},d=weekdayDateOf(r),timed=hasTimeOf(r)?dateOf(r):null;
  let v=dimension==='weekday'?(d?weekdays[d.getDay()]+'曜日':null)
   :dimension==='timeband'?(timed?timeBand(timed):null)
   :dimension==='danger'?(finite(s.danger)?String(s.danger)+'%':null)
   :dimension==='king'?(Array.isArray(s.kingBosses)&&s.kingBosses.length?s.kingBosses.map(x=>x?.name).filter(Boolean):(s.bossName?[s.bossName]:[]))
   :dimension==='enemy'?(Array.isArray(s.bossEnemies)&&s.bossEnemies.length?s.bossEnemies.map(x=>x?.name).filter(Boolean):(s.bosses||[]).filter(x=>!['シャケ','コジャケ'].includes(x)))
   :s[dimension];
  if(Array.isArray(v))v.forEach(x=>x&&values.add(String(x)));else if(v)values.add(String(v));
 }
 return [...values].sort((a,b)=>a.localeCompare(b,'ja'));
}
function comparisons(){return read(COMPARE_KEY,[]);}
function comparePanel(battles,salmons){const all= [...(battles||[]),...(salmons||[])],saved=comparisons();const dims=[['weapon','ブキ','battle'],['stage','ステージ','both'],['rule','ルール','battle'],['weekday','曜日','both'],['timeband','時間帯','both'],['danger','危険度','salmon'],['king','オカシラ','salmon'],['enemy','オオモノ','salmon'],['period','期間','both']];return '<section class="card analysis-section v3-section"><div class="analysis-section-head"><div><h2>比較機能</h2><p class="muted">比較条件を保存します。ZIP再インポート後は最新記録で自動再計算します。最大50件。</p></div></div><div class="v3-compare-form"><label>対象<select class="field" id="v3-compare-type"><option value="battle">バトル</option><option value="salmon">サーモンラン</option><option value="both">バトル＋サーモンラン</option></select></label><label>比較項目<select class="field" id="v3-compare-dim">'+dims.map(x=>'<option value="'+x[0]+'" data-scope="'+x[2]+'">'+x[1]+'</option>').join('')+'</select></label><label>比較A<select class="field" id="v3-compare-a"></select></label><label>比較B<select class="field" id="v3-compare-b"></select></label><label>保存名<input class="field" id="v3-compare-name" maxlength="40" placeholder="例：よく使うブキ"></label><button class="button primary" data-v3-action="save-compare">比較を保存</button></div><h3 class="v3-subtitle">保存済み比較（'+saved.length+'/50）</h3><div class="v3-saved-list">'+(saved.map(x=>'<div class="v3-saved-row"><button data-v3-action="compare-detail" data-v3-id="'+esc(x.id)+'"><b>'+esc(x.name)+'</b><small>'+esc(x.type==='battle'?'バトル':x.type==='salmon'?'サーモンラン':'バトル＋サーモンラン')+' ・ '+esc(x.dimension)+' ・ '+esc(x.a)+' vs '+esc(x.b)+'</small></button><button class="icon-button" data-v3-action="delete-compare" data-v3-id="'+esc(x.id)+'" aria-label="比較を削除">×</button></div>').join('')||'<p class="muted">保存済み比較はありません。</p>')+'</div></section>';}
function overallSummaryPanel(battles,salmons){
 const bv=battles.filter(validBattle),sv=salmons.filter(r=>salmonOutcome(r)!==null),wins=bv.filter(r=>battleOutcome(r)==='WIN').length,success=sv.filter(r=>salmonOutcome(r)==='success').length,total=bv.length+sv.length,good=wins+success;
 return '<section class="v3-overall-summary"><div class="analysis-section-head"><div><h2>総合サマリー</h2><p class="muted">バトルとサーモンランの有効な結果をまとめて表示</p></div></div><div class="v3-overview-grid"><div class="card v3-overview-card"><small>総プレイ記録</small><b>'+total.toLocaleString('ja-JP')+'件</b><span>バトル '+bv.length.toLocaleString('ja-JP')+' ・ バイト '+sv.length.toLocaleString('ja-JP')+'</span></div><div class="card v3-overview-card"><small>勝利・成功率（合算）</small><b>'+percent(total?good/total*100:null)+'</b><span>勝利 '+wins+' ・ 成功 '+success+'</span></div><div class="card v3-overview-card"><small>バトル勝率</small><b>'+percent(rate(battles,'battle'))+'</b><span>'+wins+'勝 / '+(bv.length-wins)+'敗</span></div><div class="card v3-overview-card"><small>サーモンラン成功率</small><b>'+percent(rate(salmons,'salmon'))+'</b><span>'+success+'成功 / '+(sv.length-success)+'失敗</span></div></div></section>';
}
function notificationPreview(){const h=history(),unread=h.filter(x=>!x.read).length;return '<section class="card analysis-section v3-section"><div class="analysis-section-head"><div><h2>通知</h2><p class="muted">分析結果の変化をお知らせ</p></div><button class="button" data-v3-action="open-notifications">通知履歴 '+(unread?'<span class="v3-unread">'+unread+'</span>':'')+'</button></div><div class="v3-notice-preview">'+(h.slice().sort((a,b)=>b.updatedAt-a.updatedAt).slice(0,3).map(x=>'<div><span class="v3-priority '+esc(x.priority)+'">'+PRIORITIES[x.priority]+'</span><b>'+esc(x.title)+'</b><small>'+esc(new Date(x.updatedAt).toLocaleString('ja-JP'))+'</small></div>').join('')||'<p class="muted">通知はまだありません。</p>')+'</div><div class="toolbar"><button class="button subtle" data-v3-action="open-notification-settings">通知設定</button></div></section>';}
export function renderAnalysisV3(o={}){const section=['overall','battle','salmon'].includes(o.section)?o.section:'overall',b=o.battles||[],s=o.salmons||[];window.__hbvV3Records={battle:b,salmon:s};const tabs=[['overall','総合'],['battle','バトル'],['salmon','サーモンラン']];let html='<div class="v3-analysis"><div class="tab-strip v3-sub-tabs" role="tablist" aria-label="詳細分析の種類">'+tabs.map(([id,label])=>'<button type="button" role="tab" aria-selected="'+(section===id?'true':'false')+'" data-v3-section="'+id+'" class="'+(section===id?'active':'')+'">'+label+'</button>').join('')+'</div>';if(section==='overall'){html+=overallSummaryPanel(b,s)+'<div class="v3-overview-grid"><div class="card v3-overview-card"><small>現在のバトル連続記録</small><b>'+((currentStreak(b,'battle')?.result==='WIN'?'連勝 ':currentStreak(b,'battle')?.result==='LOSE'?'連敗 ':'記録なし ')+(currentStreak(b,'battle')?.count||0))+'</b></div><div class="card v3-overview-card"><small>現在のバイト連続記録</small><b>'+((currentStreak(s,'salmon')?.result==='success'?'連続成功 ':currentStreak(s,'salmon')?.result==='failure'?'連続失敗 ':'記録なし ')+(currentStreak(s,'salmon')?.count||0))+'</b></div></div>'+streakPanel(b,'battle')+streakPanel(s,'salmon')+heatPanel(b,'battle')+heatPanel(s,'salmon')+trendPanel(b,'battle')+trendPanel(s,'salmon')+rankPanel(b,'battle')+rankPanel(s,'salmon')+comparePanel(b,s)+notificationPreview();}else if(section==='battle'){html+=streakPanel(b,'battle')+heatPanel(b,'battle')+trendPanel(b,'battle')+rankPanel(b,'battle')+notificationPreview();}else{html+=streakPanel(s,'salmon')+heatPanel(s,'salmon')+trendPanel(s,'salmon')+rankPanel(s,'salmon')+notificationPreview();}html+='</div>';return html;}
if(!window.__hbvV3ChangeListener){window.__hbvV3ChangeListener=true;document.addEventListener('change',e=>{if(e.target.matches('[data-v3-rank-common],[data-v3-rank-period],[data-v3-rank-limit],select[id^="v3-trend-"],[data-v3-trend-series]'))handleAnalysisV3Change(e.target,{battles:window.__hbvV3Records?.battle||[],salmons:window.__hbvV3Records?.salmon||[]});});}
function streakChartData(records,type,kind){
 const rows=ordered(records).map(r=>({r,d:dateOf(r),outcome:type==='battle'?battleOutcome(r):salmonOutcome(r)})).filter(x=>x.outcome);
 if(kind==='progress'){let run=0,last='',labels=[],values=[];for(const x of rows){const key=type==='battle'?x.outcome:(x.outcome==='success'?'success':'failure');run=key===last?run+1:1;last=key;labels.push(x.d?x.d.toLocaleDateString('ja-JP'):'日時不明');values.push((key==='WIN'||key==='success'?1:-1)*run);}return {labels,datasets:[{label:type==='battle'?'連勝（＋）・連敗（－）':'連続成功（＋）・連続失敗（－）',data:values,borderWidth:2,tension:.15,pointRadius:1}]};}
 const groups=streakGroups(records,type);
 if(kind==='distribution'){const counts={};groups.forEach(g=>counts[g.count]=(counts[g.count]||0)+1);const keys=Object.keys(counts).map(Number).sort((a,b)=>a-b);return {labels:keys.map(x=>x+'件'),datasets:[{label:'連続記録の回数',data:keys.map(x=>counts[x]),borderWidth:0}]};}
 if(kind==='period'){const months=new Map();for(const g of groups){const d=g.end;if(!d)continue;const k=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');if(!months.has(k))months.set(k,{good:0,bad:0});const x=months.get(k);if(g.result==='WIN'||g.result==='success')x.good=Math.max(x.good,g.count);else x.bad=Math.max(x.bad,g.count);}const labels=[...months.keys()].sort();return {labels,datasets:[{label:type==='battle'?'最大連勝':'最大連続成功',data:labels.map(k=>months.get(k).good),borderWidth:0},{label:type==='battle'?'最大連敗':'最大連続失敗',data:labels.map(k=>months.get(k).bad),borderWidth:0}]};}
 let bestGood=0,bestBad=0,labels=[],good=[],bad=[],n=0,last='';for(const x of rows){const key=type==='battle'?x.outcome:(x.outcome==='success'?'success':'failure');n=key===last?n+1:1;last=key;if(key==='WIN'||key==='success')bestGood=Math.max(bestGood,n);else bestBad=Math.max(bestBad,n);labels.push(x.d?x.d.toLocaleDateString('ja-JP'):'日時不明');good.push(bestGood);bad.push(bestBad);}return {labels,datasets:[{label:type==='battle'?'最大連勝':'最大連続成功',data:good,borderWidth:2,tension:.15,pointRadius:0},{label:type==='battle'?'最大連敗':'最大連続失敗',data:bad,borderWidth:2,tension:.15,pointRadius:0}]};
}
function drawStreakChart(type,kind){
 const canvas=document.getElementById('v3-streak-'+type+'-chart');if(!canvas||!globalThis.Chart)return;
 globalThis.Chart.getChart?.(canvas)?.destroy();
 const data=streakChartData(window.__hbvV3Records?.[type]||[],type,kind),bar=kind==='distribution'||kind==='period';
 const datasets=data.datasets.map(x=>({...x,fill:false}));
 makeChart(canvas,bar?'bar':'line',{labels:data.labels,datasets},{maintainAspectRatio:false,animation:false,plugins:{legend:{display:datasets.length>1||kind==='progress',position:'bottom'}},scales:{y:{beginAtZero:true,ticks:{precision:0}}}});
}
export async function mountAnalysisV3(){
 const ts=document.getElementById('v3-compare-type'),ds=document.getElementById('v3-compare-dim');
 if(ts&&ds){const type=ts.value||'battle',dim=ds.value||'weapon',values=comparisonChoices(window.__hbvV3Records?.[type]||[],type,dim),aa=document.getElementById('v3-compare-a'),bb=document.getElementById('v3-compare-b');if(aa&&bb&&!aa.options.length){aa.innerHTML=values.map(x=>'<option value="'+esc(x)+'">'+esc(x)+'</option>').join('');bb.innerHTML=values.map(x=>'<option value="'+esc(x)+'">'+esc(x)+'</option>').join('');if(values.length>1)bb.selectedIndex=1;}}
 try{await ensureChartSupport();}catch{return;}
 for(const type of ['battle','salmon']){
  const c=document.getElementById('v3-trend-'+type);
  if(c){
   globalThis.Chart?.getChart?.(c)?.destroy();
   const ag=document.getElementById('v3-trend-range-'+type)?.value||'match',primary=document.getElementById('v3-trend-metric-'+type)?.value||'rate',ct=document.getElementById('v3-trend-chart-'+type)?.value||'line',windowSize=document.getElementById('v3-trend-window-'+type)?.value||'all';
   const checked=[...document.querySelectorAll('[data-v3-trend-series="'+type+'"]:checked')].map(x=>x.value),selected=checked.length?checked:[primary],records=window.__hbvV3Records?.[type]||[];
   const series=selected.map(key=>{const data=trendSeries(records,type,ag,key);return {key,data,def:trendMetricDefinitions(type).find(x=>x.key===key)};});
   const labels=series[0]?.data.labels||[],count=windowSize==='all'?labels.length:Number(windowSize),start=Math.max(0,labels.length-count),shownLabels=labels.slice(start),normalized=series.length>1;
   const datasets=series.map(item=>{let values=item.data.values.slice(start);if(normalized){const first=values.find(x=>finite(x)&&Number(x)!==0);values=values.map(x=>finite(x)&&first!=null?Number(x)/Number(first)*100:null);}return {label:item.def?.label||item.key,data:values,borderWidth:2,tension:.15,pointRadius:2,fill:false};});
   makeChart(c,ct,{labels:shownLabels,datasets},{plugins:{legend:{display:series.length>1,position:'bottom'},tooltip:{callbacks:{label:ctx=>normalized?ctx.dataset.label+': '+(finite(ctx.raw)?Number(ctx.raw).toFixed(1)+' (基準=100)':'—'):ctx.dataset.label+': '+(finite(ctx.raw)?ctx.raw:'—')}}},scales:{y:{beginAtZero:!normalized&&primary!=='rate'&&primary!=='kd',...(normalized?{title:{display:true,text:'基準値=100'}}:primary==='rate'?{min:0,max:100}:{})}}});
  }
  drawStreakChart(type,'progress');
 }
}
function showPopup(n){
 let root=document.getElementById('v3-popup-root');if(!root){root=document.createElement('div');root.id='v3-popup-root';document.body.appendChild(root);}
 root.innerHTML='<div class="v3-popup-backdrop"><div class="v3-popup"><div class="v3-popup-head"><span class="v3-priority '+esc(n.priority)+'">'+PRIORITIES[n.priority]+'</span><button data-v3-popup-close aria-label="閉じる">×</button></div><b>'+esc(n.title)+'</b><p>'+esc(n.message)+'</p><small>'+esc(new Date(n.updatedAt).toLocaleString('ja-JP'))+'</small></div></div>';
 const close=()=>{document.removeEventListener('keydown',onKeyDown);root.innerHTML='';showNextPopup();};
 const onKeyDown=e=>{if(e.key==='Escape'){e.preventDefault();close();}};
 document.addEventListener('keydown',onKeyDown);
 root.querySelector('[data-v3-popup-close]').onclick=close;
 root.querySelector('.v3-popup-backdrop').addEventListener('click',e=>{if(e.target===e.currentTarget)close();});
}
function showNextPopup(){const s=settings(),q=queue();if(document.querySelector('#v3-popup-root .v3-popup')||!q.length)return;const n=q.shift();saveQueue(q);if(s.popup[n.priority]!==false)showPopup(n);else showNextPopup();}
function playSound(){try{const C=window.AudioContext||window.webkitAudioContext;if(!C)return;const c=new C(),o=c.createOscillator(),g=c.createGain();o.type='sine';o.frequency.value=880;g.gain.setValueAtTime(.0001,c.currentTime);g.gain.exponentialRampToValueAtTime(.12,c.currentTime+.02);g.gain.exponentialRampToValueAtTime(.0001,c.currentTime+.22);o.connect(g);g.connect(c.destination);o.start();o.stop(c.currentTime+.23);o.onended=()=>c.close();}catch{}}
function addNotice(type,target,title,message,priority){const s=settings();if(!s.enabled||s.pauseManual||s.pauseUntil&&Date.now()<s.pauseUntil||s.types[String(type)]===false)return null;const h=history(),same=h.find(x=>x.type===type&&x.target===target&&x.message===message);if(same){same.count=(same.count||1)+1;same.updatedAt=Date.now();same.read=false;saveHistory(h);return same;}const n={id:crypto.randomUUID(),type,target,title,message,priority:s.priorities[String(type)]||priority||'medium',count:1,createdAt:Date.now(),updatedAt:Date.now(),read:false};h.push(n);saveHistory(h);const q=queue();if(q.length<10)q.push(n);saveQueue(q);if(s.sound&&s.soundPriority[n.priority]!==false)playSound();showNextPopup();return n;}
function snapshot(records,type){
 const dimensions=type==='battle'?['weapon','stage','rule','weekday','timeband']:['stage','king','enemy'];
 const groups={};
 for(const dim of dimensions){
  groups[dim]={};
  for(const row of dimensionRows(records,type,dim))groups[dim][row.name]={rate:row.rate,count:row.count};
 }
 const entries=Object.entries(groups);
 return {
  rate:rate(records,type),
  current:currentStreak(records,type)?.count||0,
  currentResult:currentStreak(records,type)?.result||'',
  groups,
  top:Object.fromEntries(entries.map(([key,items])=>[key,Object.entries(items).sort((a,b)=>b[1].rate-a[1].rate||b[1].count-a[1].count).slice(0,10).map(x=>x[0])])),
  bottom:Object.fromEntries(entries.map(([key,items])=>[key,Object.entries(items).sort((a,b)=>a[1].rate-b[1].rate||b[1].count-a[1].count).slice(0,10).map(x=>x[0])]))
 };
}
function significant(oldValue,newValue,absolute,relative){
 if(!finite(oldValue)||!finite(newValue))return false;
 const oldNumber=Number(oldValue),newNumber=Number(newValue),diff=Math.abs(newNumber-oldNumber);
 const relativeChange=oldNumber===0?(newNumber===0?0:Infinity):diff/Math.abs(oldNumber)*100;
 return diff>=absolute&&relativeChange>=relative;
}
export async function evaluateNotifications({battles=[],salmons=[],saved=0}={}){
 if(!saved)return;
 const s=settings(),old=read(SNAPSHOT_KEY,null),now={battle:snapshot(battles,'battle'),salmon:snapshot(salmons,'salmon')};
 if(!old||!old.battle||!old.salmon){write(SNAPSHOT_KEY,now);return;}
 if(s.enabled&&!s.pauseManual&&!(s.pauseUntil&&Date.now()<s.pauseUntil)){
  const check=(type,oldS,newS)=>{
   const battle=type==='battle',streakType=battle?0:6,rateType=battle?1:7,label=battle?'バトル':'サーモンラン';
   const changedStreak=newS.current>0&&(oldS.current===0||newS.currentResult!==oldS.currentResult||newS.current>oldS.current);
   if(changedStreak){
    const result=battle?(newS.currentResult==='WIN'?'連勝':'連敗'):(newS.currentResult==='success'?'連続成功':'連続失敗');
    addNotice(streakType,label+'の連続記録',label+'の連続記録が更新',String(newS.current)+'件の'+result+'になりました。');
   }
   if(significant(oldS.rate,newS.rate,battle?5:10,5))addNotice(rateType,label+'全体',label+'の'+(battle?'勝率':'成功率')+'が大きく変化',percent(oldS.rate)+' → '+percent(newS.rate),'medium');
   const dimensions=battle?[['weapon',2,10],['stage',3,10],['rule',4,10],['weekday',5,15],['timeband',5,15]]:[['stage',3,10],['king',8,20],['enemy',8,20]];
   for(const [dim,index,threshold] of dimensions){
    for(const [name,value] of Object.entries(newS.groups[dim]||{})){
     const before=oldS.groups?.[dim]?.[name];
     if(before&&before.count>=5&&value.count>=5&&significant(before.rate,value.rate,threshold,5)){
      const title=dim==='weapon'?'ブキ成績が変化':dim==='stage'?'ステージ成績が変化':dim==='rule'?'ルール成績が変化':dim==='weekday'||dim==='timeband'?'曜日・時間帯成績が変化':'オカシラ・オオモノ成績が変化';
      addNotice(index,dim+':'+name,title,name+'：'+percent(before.rate)+' → '+percent(value.rate),'medium');
     }
    }
   }
   const checkRanking=(side,current,previous)=>{
    const label=side==='top'?'得意':'苦手',title=label+'ランキングが変化',dimensions=new Set([...Object.keys(current||{}),...Object.keys(previous||{})]);
    for(const dim of dimensions){
     const nowList=current?.[dim]||[],oldList=previous?.[dim]||[];
     nowList.forEach((name,index)=>{
      const oldIndex=oldList.indexOf(name),message=oldIndex<0?name+'が'+label+'ランキングTOP10に入りました。':oldIndex!==index?name+'が'+label+'ランキング'+(oldIndex+1)+'位から'+(index+1)+'位に変化しました。':'';
      if(message)addNotice(9,dim+':'+name+':'+side,title,message,'low');
     });
     oldList.forEach(name=>{if(!nowList.includes(name))addNotice(9,dim+':'+name+':'+side,title,name+'が'+label+'ランキングTOP10圏外になりました。','low');});
    }
   };
   checkRanking('top',newS.top,oldS.top);
   checkRanking('bottom',newS.bottom,oldS.bottom);
  };
  check('battle',old.battle,now.battle);
  check('salmon',old.salmon,now.salmon);
 }
 write(SNAPSHOT_KEY,now);
}
function notificationSettingsHTML(s,section='basic'){
 const tabs=[['basic','基本'],['types','種類別'],['priority','優先度'],['pause','一時停止']];
 const nav='<div class="v3-settings-tabs">'+tabs.map(([id,label])=>'<button type="button" class="button '+(section===id?'primary':'subtle')+'" data-v3-settings-tab="'+id+'" aria-pressed="'+(section===id?'true':'false')+'">'+label+'</button>').join('')+'</div>';
 let body='';
 if(section==='basic')body='<label class="v3-setting-toggle"><input type="checkbox" data-v3-setting="enabled" '+(s.enabled?'checked':'')+'> 通知を有効にする</label><label class="v3-setting-toggle"><input type="checkbox" data-v3-setting="sound" '+(s.sound?'checked':'')+'> 通知音を有効にする</label><p class="muted">通知はZIPのインポートが正常に完了したあとに判定します。</p>';
 if(section==='types')body='<h3>通知の種類</h3>'+TYPE_NAMES.map((x,i)=>'<label class="v3-setting-toggle"><span>'+x+'</span><input type="checkbox" data-v3-type="'+i+'" '+(s.types[String(i)]!==false?'checked':'')+'></label>').join('');
 if(section==='priority')body='<h3>種類ごとの優先度</h3>'+TYPE_NAMES.map((x,i)=>'<div class="v3-setting-row"><b>'+x+'</b><select class="field" data-v3-priority="'+i+'">'+['high','medium','low'].map(p=>'<option value="'+p+'" '+(s.priorities[String(i)]===p?'selected':'')+'>'+PRIORITIES[p]+'優先度</option>').join('')+'</select></div>').join('')+'<h3>優先度ごとのポップアップ・音</h3>'+['high','medium','low'].map(p=>'<div class="v3-setting-row"><b>'+PRIORITIES[p]+'優先度</b><label><input type="checkbox" data-v3-popup-setting="'+p+'" '+(s.popup[p]!==false?'checked':'')+'> ポップアップ</label><label><input type="checkbox" data-v3-sound-setting="'+p+'" '+(s.soundPriority[p]!==false?'checked':'')+'> 音</label></div>').join('');
 if(section==='pause'){const until=s.pauseUntil?new Date(s.pauseUntil):null;const local=until&&!Number.isNaN(until.getTime())?new Date(until.getTime()-until.getTimezoneOffset()*60000).toISOString().slice(0,16):'';body='<label class="v3-setting-toggle"><span>手動で一時停止</span><input type="checkbox" data-v3-setting="pauseManual" '+(s.pauseManual?'checked':'')+'></label><label class="v3-setting-row">再開日時<input type="datetime-local" class="field" id="v3-pause-until" value="'+local+'"></label><p class="muted">手動停止または指定した日時まで通知判定を一時停止します。</p>';}
 return '<div class="v3-settings-form">'+nav+body+'<button class="button primary" data-v3-action="save-notification-settings">設定を保存</button></div>';
}
function centerHTML(tab='history',settingsTab='basic'){
 const s=settings(),h=history().slice().sort((a,b)=>s.historySort==='old'?a.updatedAt-b.updatedAt:b.updatedAt-a.updatedAt),visible=h.filter(x=>s.filters[String(x.type)]!==false),waiting=queue();
 const list=visible.map(n=>'<button class="v3-notice-row '+(n.read?'read':'unread')+'" data-v3-notice="'+esc(n.id)+'"><span class="v3-priority '+esc(n.priority)+'">'+PRIORITIES[n.priority]+'</span><span><b>'+esc(n.title)+'</b><small>'+esc(n.message)+(n.count>1?' ・ '+n.count+'回':'')+'</small></span><time>'+esc(new Date(n.updatedAt).toLocaleString('ja-JP'))+'</time></button>').join('');
 const toggles=TYPE_NAMES.map((x,i)=>'<label><input type="checkbox" data-v3-filter="'+i+'" '+(s.filters[String(i)]!==false?'checked':'')+'> '+x+'</label>').join('');
 const waitingHtml=waiting.length?'<details class="v3-queue-details" open><summary>表示待ち通知 '+waiting.length+'/10件</summary><div class="v3-queue-list">'+waiting.map(n=>'<div class="v3-queue-row"><span class="v3-priority '+esc(n.priority)+'">'+PRIORITIES[n.priority]+'</span><span><b>'+esc(n.title)+'</b><small>'+esc(n.message)+'</small></span><button class="icon-button" data-v3-queue-remove="'+esc(n.id)+'" aria-label="待機通知を削除">×</button></div>').join('')+'</div></details>':'';
 const head='<div class="v3-modal-head"><div><h2>通知センター</h2><p>未読 '+h.filter(x=>!x.read).length+'件</p></div><button class="icon-button" data-v3-close>×</button></div><div class="v3-center-toolbar"><button class="button" data-v3-center-tab="history">通知履歴</button><button class="button" data-v3-center-tab="settings">通知設定</button><button class="button" data-v3-center-tab="backup">バックアップ</button></div>';
 const historyHTML='<div class="v3-center-actions"><button class="button subtle" data-v3-action="mark-all-read">すべて既読</button><button class="button subtle" data-v3-action="sort-history">並び替え</button><button class="button subtle" data-v3-action="delete-all-notices">全削除</button></div><details class="v3-filter-details"><summary>通知の種類で絞り込み</summary><div class="v3-filter-grid">'+toggles+'</div></details>'+waitingHtml+'<div class="v3-notice-list">'+(list||'<p class="muted">通知はありません。</p>')+'</div>';
 const backupHTML='<div class="v3-settings-form"><p>通知設定と履歴を個別にバックアップ・復元できます。</p><div class="toolbar"><button class="button" data-v3-action="backup-settings">設定を書き出す</button><button class="button" data-v3-action="backup-history">履歴を書き出す</button><button class="button" data-v3-action="backup-both">両方を書き出す</button></div><div class="toolbar"><button class="button" data-v3-action="restore-settings">設定を復元</button><button class="button" data-v3-action="restore-history">履歴を復元</button><button class="button" data-v3-action="restore-both">両方を復元</button></div><p class="muted">復元する種類を選んだあと、既存データを置き換える前に確認します。</p></div>';
 return head+(tab==='history'?historyHTML:tab==='settings'?notificationSettingsHTML(s,settingsTab):backupHTML);
}

let centerTab='history',centerSettingsTab='basic';
function openCenter(tab='history',settingsTab='basic'){
 centerTab=tab;if(tab==='settings')centerSettingsTab=settingsTab;const s=settings();
 if(!s.explained){s.explained=true;saveSettings(s);showDialog('<div class="v3-modal-head"><div><h2>分析通知について</h2></div><button class="icon-button" data-v3-close>×</button></div><p>ZIPのインポートが正常に完了したあと、成績の変化を判定して通知します。通知は履歴に保存され、設定から種類・優先度・音・一時停止を変更できます。</p><button class="button primary" data-v3-action="notification-intro-close">確認</button>');bindCenter();return;}
 showDialog(centerHTML(tab,centerSettingsTab));bindCenter();
}

function bindCenter(){
 const root=document.getElementById('v3-modal-root');
 if(!root)return;
 root.onclick=e=>{
  const settingsTab=e.target.closest('[data-v3-settings-tab]');
  if(settingsTab){openCenter('settings',settingsTab.dataset.v3SettingsTab);return;}
  const centerTabButton=e.target.closest('[data-v3-center-tab]');
  if(centerTabButton){openCenter(centerTabButton.dataset.v3CenterTab,centerSettingsTab);return;}
  const notice=e.target.closest('[data-v3-notice]');
  if(notice){
   const h=history(),n=h.find(x=>x.id===notice.dataset.v3Notice);
   if(n){
    n.read=true;saveHistory(h);
    showDialog('<div class="v3-modal-head"><div><h2>'+esc(n.title)+'</h2><p>'+esc(new Date(n.createdAt||n.updatedAt).toLocaleString('ja-JP'))+'</p></div><button class="icon-button" data-v3-close>×</button></div><p>'+esc(n.message)+'</p><p class="muted">発生回数 '+(n.count||1)+'回 ・ 最新 '+esc(new Date(n.updatedAt||n.createdAt).toLocaleString('ja-JP'))+'</p><div class="toolbar"><button class="button subtle" data-v3-action="delete-notice" data-v3-id="'+esc(n.id)+'">この通知を削除</button><button class="button" data-v3-action="notice-back">通知一覧に戻る</button></div>');
    bindCenter();
   }
   return;
  }
  const remove=e.target.closest('[data-v3-queue-remove]');
  if(remove){saveQueue(queue().filter(x=>x.id!==remove.dataset.v3QueueRemove));openCenter(centerTab,centerSettingsTab);return;}
  const action=e.target.closest('[data-v3-action]');
  if(action)handleAnalysisV3Click(action,{battles:window.__hbvV3Records?.battle||[],salmons:window.__hbvV3Records?.salmon||[]});
 };
 root.onchange=e=>{
  const filter=e.target.closest('[data-v3-filter]');
  if(!filter)return;
  const s=settings();s.filters[filter.dataset.v3Filter]=filter.checked;saveSettings(s);
  openCenter(centerTab,centerSettingsTab);
 };
}function downloadJSON(data,name){const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),4000);}
function restoreJSON(kind){
 const input=document.createElement('input');
 input.type='file';
 input.accept='.json,application/json';
 input.onchange=async()=>{
  const file=input.files?.[0];
  if(!file)return;
  try{
   const data=JSON.parse(await file.text());
   const isObject=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
   if(!isObject(data))throw new Error('バックアップの形式が正しくありません。');
   const rawSettings=data.settings;
   const validSettings=()=>{
    if(!isObject(rawSettings))return false;
    for(const key of ['enabled','sound','explained','pauseManual'])if(rawSettings[key]!==undefined&&typeof rawSettings[key]!=='boolean')return false;
    if(rawSettings.pauseUntil!==undefined&&rawSettings.pauseUntil!==null&&!finite(rawSettings.pauseUntil))return false;
    if(rawSettings.historySort!==undefined&&!['new','old'].includes(rawSettings.historySort))return false;
    const booleanMaps=['types','popup','soundPriority','filters'];
    for(const key of booleanMaps)if(rawSettings[key]!==undefined&&(!isObject(rawSettings[key])||!Object.values(rawSettings[key]).every(value=>typeof value==='boolean')))return false;
    if(rawSettings.priorities!==undefined&&(!isObject(rawSettings.priorities)||!Object.values(rawSettings.priorities).every(value=>['high','medium','low'].includes(value))))return false;
    return true;
   };
   const hasSettings=validSettings();
   const hasHistory=Array.isArray(data.history)&&data.history.every(item=>
    isObject(item)&&typeof item.id==='string'&&item.id.length>0&&
    Number.isInteger(Number(item.type))&&Number(item.type)>=0&&Number(item.type)<10&&
    typeof item.target==='string'&&typeof item.title==='string'&&typeof item.message==='string'&&
    ['high','medium','low'].includes(item.priority)&&finite(item.createdAt)&&finite(item.updatedAt)&&
    typeof item.read==='boolean'&&(item.count===undefined||finite(item.count))
   );
   const includeSettings=kind==='settings'||kind==='both';
   const includeHistory=kind==='history'||kind==='both';
   if(!includeSettings&&!includeHistory)throw new Error('復元対象が正しくありません。');
   if((includeSettings&&!hasSettings)||(includeHistory&&!hasHistory)){
    const expected=kind==='both'?'通知設定と通知履歴':kind==='settings'?'通知設定':'通知履歴';
    alert('選択したバックアップに'+expected+'の有効なデータがそろっていません。既存データは変更していません。');
    return;
   }
   const names=[includeSettings?'通知設定':'',includeHistory?'通知履歴':''].filter(Boolean).join('と');
   if(!confirm(names+'をバックアップの内容で置き換えます。現在の'+names+'は上書きされます。続けますか？'))return;
   const oldSettings=localStorage.getItem(SETTINGS_KEY),oldHistory=localStorage.getItem(HISTORY_KEY);
   const base=defaultSettings(),raw=rawSettings||{};
   const normalizedSettings={
    ...base,...raw,
    types:{...base.types,...(isObject(raw.types)?raw.types:{})},
    priorities:{...base.priorities,...(isObject(raw.priorities)?raw.priorities:{})},
    popup:{...base.popup,...(isObject(raw.popup)?raw.popup:{})},
    soundPriority:{...base.soundPriority,...(isObject(raw.soundPriority)?raw.soundPriority:{})},
    filters:{...base.filters,...(isObject(raw.filters)?raw.filters:{})}
   };
   let ok=true;
   if(includeSettings)ok=write(SETTINGS_KEY,normalizedSettings);
   if(ok&&includeHistory)ok=write(HISTORY_KEY,data.history);
   if(!ok){
    try{if(includeSettings){if(oldSettings===null)localStorage.removeItem(SETTINGS_KEY);else localStorage.setItem(SETTINGS_KEY,oldSettings);}}catch{}
    try{if(includeHistory){if(oldHistory===null)localStorage.removeItem(HISTORY_KEY);else localStorage.setItem(HISTORY_KEY,oldHistory);}}catch{}
    alert('保存領域が不足しているため復元できませんでした。既存データの復元を試みました。空き容量を確保してから再度お試しください。');
    return;
   }
   openCenter('history');
  }catch(error){
   alert(error?.message||'バックアップファイルを読み込めませんでした。');
  }
 };
 input.click();
}
function detailCompare(x,b,s){
 const records=x.type==='battle'?b:x.type==='salmon'?s:[...(b||[]),...(s||[])];
 const dimensionValue=(r)=>{
  const summary=r.summary||{},d=weekdayDateOf(r),timed=hasTimeOf(r)?dateOf(r):null;
  if(x.dimension==='weekday')return d?weekdays[d.getDay()]+'曜日':'';
  if(x.dimension==='timeband')return timed?timeBand(timed):'';
  if(x.dimension==='danger')return finite(summary.danger)?String(summary.danger)+'%':'';
  if(x.dimension==='king')return Array.isArray(summary.kingBosses)&&summary.kingBosses.length?summary.kingBosses.map(v=>v?.name).filter(Boolean):(summary.bossName?[summary.bossName]:[]);
  if(x.dimension==='enemy')return Array.isArray(summary.bossEnemies)&&summary.bossEnemies.length?summary.bossEnemies.map(v=>v?.name).filter(Boolean):(summary.bosses||[]).filter(v=>!['シャケ','コジャケ'].includes(v));
  return summary[x.dimension]??'';
 };
 const select=(key)=>{
  if(x.dimension==='period'){
   if(key==='全期間')return records;
   const days=key==='直近7日'?7:key==='直近30日'?30:90,cut=Date.now()-days*86400000;
   return records.filter(r=>{const d=weekdayDateOf(r);return d&&d.getTime()>=cut;});
  }
  return records.filter(r=>{const value=dimensionValue(r);return Array.isArray(value)?value.includes(key):String(value)===key;});
 };
 const a=select(x.a),c=select(x.b);
 const heading='<div class="v3-modal-head"><div><h2>'+esc(x.name)+'</h2><p>'+esc(x.a)+' vs '+esc(x.b)+'</p></div><button class="icon-button" data-v3-close>×</button></div>';
 if(x.type==='both'){
  const battleA=a.filter(validBattle),battleB=c.filter(validBattle),salmonA=a.filter(r=>salmonOutcome(r)!==null),salmonB=c.filter(r=>salmonOutcome(r)!==null);
  const battleRows=[['平均K','kills'],['平均D','deaths'],['平均SP','specials'],['平均塗り','paint']].map(([label,key])=>'<tr><th>バトル '+label+'</th><td>'+num(avg(battleA,key))+'</td><td>'+num(avg(battleB,key))+'</td></tr>').join('');
  const salmonRows=[['平均金イクラ','goldEggs'],['平均赤イクラ','powerEggs'],['平均救助','rescues'],['平均デス','deaths'],['平均危険度','danger'],['平均オオモノ撃破','bossDefeats']].map(([label,key])=>'<tr><th>サーモンラン '+label+'</th><td>'+num(avg(salmonA,key))+'</td><td>'+num(avg(salmonB,key))+'</td></tr>').join('');
  const card=(label,items,ba,sa)=>'<div><small>'+label+'</small><b>'+items.length+'件</b><small>バトル '+ba.length+'件 ・ サーモンラン '+sa.length+'件</small><p>バトル勝率 '+percent(rate(ba,'battle'))+'</p><p>サーモンラン成功率 '+percent(rate(sa,'salmon'))+'</p></div>';
  return heading+'<div class="v3-stat-grid">'+card('A ・ '+x.a,a,battleA,salmonA)+card('B ・ '+x.b,c,battleB,salmonB)+'</div><div class="analysis-table-scroll"><table class="analysis-table"><thead><tr><th>指標</th><th>A</th><th>B</th></tr></thead><tbody>'+battleRows+salmonRows+'</tbody></table></div><p class="muted">勝率と成功率はそれぞれ別に計算しています。異なる種類の記録をひとつの率に合算していません。</p>';
 }
 const aa=a,bb=c;
 const metric=x.type==='battle'?[['平均K','kills'],['平均D','deaths'],['平均SP','specials'],['平均塗り','paint']]:[['平均金イクラ','goldEggs'],['平均赤イクラ','powerEggs'],['平均救助','rescues'],['平均デス','deaths'],['平均危険度','danger'],['平均オオモノ撃破','bossDefeats']];
 const metricRows=metric.map(([label,key])=>'<tr><th>'+label+'</th><td>'+num(avg(aa,key))+'</td><td>'+num(avg(bb,key))+'</td></tr>').join('');
 return heading+'<div class="v3-stat-grid"><div><small>A ・ '+esc(x.a)+'</small><b>'+percent(rate(aa,x.type))+'</b><small>'+aa.length+'件</small></div><div><small>B ・ '+esc(x.b)+'</small><b>'+percent(rate(bb,x.type))+'</b><small>'+bb.length+'件</small></div></div><div class="analysis-table-scroll"><table class="analysis-table"><thead><tr><th>指標</th><th>A</th><th>B</th></tr></thead><tbody>'+metricRows+'</tbody></table></div>';
}
export async function handleAnalysisV3Click(el,ctx={}){const action=el?.dataset?.v3Action;if(!action){if(el?.dataset?.v3Streak){const type=el.dataset.v3Type,groups=streakGroups(ctx[type==='battle'?'battles':'salmons']||[],type);openStreak(groups.slice().reverse()[Number(el.dataset.v3Streak)]||groups[0],type);return true;}if(el?.dataset?.v3Heat){const [d,b]=el.dataset.v3Heat.split(',').map(Number),type=el.dataset.v3Type;showDialog(heatDetail(ctx[type==='battle'?'battles':'salmons']||[],type,d,b));return true;}if(el?.dataset?.v3Rank){showDialog(rankDetail(periodRecords(ctx[el.dataset.v3Type==='battle'?'battles':'salmons']||[],el.dataset.v3Period),el.dataset.v3Type,el.dataset.v3Rank,el.dataset.v3Name));return true;}return false;}if(action==='streak-chart-tab'){const type=el.dataset.v3Type,kind=el.dataset.v3Chart,root=el.closest('.v3-section');if(!root||!['battle','salmon'].includes(type)||!['progress','distribution','period','maximum'].includes(kind))return true;root.querySelectorAll('[data-v3-chart]').forEach(b=>{const active=b.dataset.v3Chart===kind;b.classList.toggle('active',active);b.setAttribute('aria-pressed',active?'true':'false');});drawStreakChart(type,kind);return true;}if(action==='notification-intro-close'){openCenter(centerTab,centerSettingsTab);return true;}if(action==='notice-back'){openCenter('history');return true;}if(action==='delete-notice'){const id=el.dataset.v3Id;if(confirm('この通知を削除しますか？')){saveHistory(history().filter(x=>x.id!==id));openCenter('history');}return true;}if(action==='open-notifications'){openCenter('history');return true;}if(action==='open-notification-settings'){openCenter('settings');return true;}if(action==='save-compare'){const type=document.getElementById('v3-compare-type')?.value||'battle',dimension=document.getElementById('v3-compare-dim')?.value||'weapon',a=document.getElementById('v3-compare-a')?.value||'',b=document.getElementById('v3-compare-b')?.value||'',name=document.getElementById('v3-compare-name')?.value.trim()||dimension+'比較',list=comparisons();if(list.length>=50){alert('保存上限50件に達しています。既存の比較を整理してください。');return true;}if(!a||!b||a===b){alert('異なる比較対象を2つ選択してください。');return true;}list.push({id:crypto.randomUUID(),name,type,dimension,a,b,createdAt:Date.now()});write(COMPARE_KEY,list);window.dispatchEvent(new Event('render-app'));return true;}if(action==='delete-compare'){if(!confirm('この保存済み比較を削除しますか？'))return true;write(COMPARE_KEY,comparisons().filter(x=>x.id!==el.dataset.v3Id));window.dispatchEvent(new Event('render-app'));return true;}if(action==='compare-detail'){const x=comparisons().find(x=>x.id===el.dataset.v3Id);if(x)showDialog(detailCompare(x,ctx.battles||[],ctx.salmons||[]));return true;}if(action==='mark-all-read'){const h=history();h.forEach(x=>x.read=true);saveHistory(h);openCenter('history');return true;}if(action==='sort-history'){const s=settings();s.historySort=s.historySort==='new'?'old':'new';saveSettings(s);openCenter('history');return true;}if(action==='delete-all-notices'){if(confirm('通知履歴をすべて削除しますか？')){saveHistory([]);saveQueue([]);openCenter('history');}return true;}if(action==='save-notification-settings'){const s=settings(),root=document.getElementById('v3-modal-root');root.querySelectorAll('[data-v3-setting]').forEach(x=>s[x.dataset.v3Setting]=x.checked);root.querySelectorAll('[data-v3-type]').forEach(x=>s.types[x.dataset.v3Type]=x.checked);root.querySelectorAll('[data-v3-priority]').forEach(x=>s.priorities[x.dataset.v3Priority]=x.value);root.querySelectorAll('[data-v3-popup-setting]').forEach(x=>s.popup[x.dataset.v3PopupSetting]=x.checked);root.querySelectorAll('[data-v3-sound-setting]').forEach(x=>s.soundPriority[x.dataset.v3SoundSetting]=x.checked);const pauseInput=root.querySelector('#v3-pause-until');if(pauseInput){const until=pauseInput.value;s.pauseUntil=until?new Date(until).getTime():null;}saveSettings(s);openCenter('settings',centerSettingsTab);return true;}if(action.startsWith('backup-')){const kind=action.slice(7),s=settings(),h=history();downloadJSON(kind==='settings'?{settings:s}:kind==='history'?{history:h}:{settings:s,history:h},'Horagai-notification-backup-'+kind+'.json');return true;}if(action.startsWith('restore-')){restoreJSON(action.slice(8));return true;}return false;}
window.addEventListener('keydown',e=>{if(e.key==='Escape'){const root=document.getElementById('v3-modal-root');if(root?.querySelector('.v3-dialog'))closeDialog();}});
export function handleAnalysisV3Change(el,ctx={}){if(el?.matches?.('[data-v3-rank-common],[data-v3-rank-period],[data-v3-rank-limit]')){const p=rankPreferences();if(el.hasAttribute('data-v3-rank-common')){p.common=el.value;p.dimensions={};}else if(el.hasAttribute('data-v3-rank-period'))p.dimensions[el.dataset.v3RankPeriod]=el.value;else p.limits[el.dataset.v3RankLimit]=el.value;write(RANK_KEY,p);window.dispatchEvent(new Event('render-app'));return;}if(el?.id?.startsWith('v3-trend-')||el?.matches?.('[data-v3-trend-series]')){if(el?.id?.startsWith('v3-trend-metric-')){const type=el.id.endsWith('battle')?'battle':'salmon';document.querySelectorAll('[data-v3-trend-series="'+type+'"]').forEach(x=>x.checked=x.value===el.value);}mountAnalysisV3();return;}if(el?.id==='v3-compare-type'||el?.id==='v3-compare-dim'){const type=document.getElementById('v3-compare-type').value,ds=document.getElementById('v3-compare-dim');if(el.id==='v3-compare-type'){const allowed=type==='battle'?['weapon','stage','rule','weekday','timeband','period']:type==='salmon'?['stage','danger','king','enemy','weekday','timeband','period']:['stage','weekday','timeband','period'];[...ds.options].forEach(o=>{o.hidden=!allowed.includes(o.value);o.disabled=!allowed.includes(o.value);});if(!allowed.includes(ds.value))ds.value=type==='battle'?'weapon':'stage';}const records=type==='battle'?(ctx.battles||[]):type==='salmon'?(ctx.salmons||[]):[...(ctx.battles||[]),...(ctx.salmons||[])],values=comparisonChoices(records,type,ds.value),aa=document.getElementById('v3-compare-a'),bb=document.getElementById('v3-compare-b');if(aa&&bb){aa.innerHTML=values.map(x=>'<option value="'+esc(x)+'">'+esc(x)+'</option>').join('');bb.innerHTML=values.map(x=>'<option value="'+esc(x)+'">'+esc(x)+'</option>').join('');if(values.length>1)bb.selectedIndex=1;}}}
