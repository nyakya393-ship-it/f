import {state} from './state.js';import {requestPersistentStorage} from '../database/database.js';import {initSettings,applyTheme} from './settings.js';import {renderNavigation} from '../ui/navigation.js';import {goTab,goDetail,goBack} from './router.js';import {loadRecords,loadRecord,moveToTrash,loadTrashRecord} from '../database/storage.js';import {battleCard,filterBattles} from '../battle/battle-list.js';import {salmonCard,filterSalmon} from '../salmon/salmon-list.js';import {renderBattleDetail} from '../battle/battle-detail.js';import {renderSalmonDetail} from '../salmon/salmon-detail.js';import {renderAnalysis,mountAnalysis} from '../analysis/battle-analysis.js';import {renderSettings,renderSettingsSub,bindSettingsActions} from '../settings/settings-screen.js';import {renderTrash,bindTrash} from '../settings/trash-screen.js';import {deleteCategory,deleteAllRecords} from '../settings/data-management.js';import {previewFiles,runImport,getProgress,cancelImport,findInterruptedImports,retryFailedFiles} from '../import/import-manager.js';import {showModal,closeModal} from '../ui/modal.js';import {toast} from '../ui/toast.js';import {openPlayer,closePlayerPanel} from '../ui/player-panel.js';import {hydrateImages} from '../images/image-loader.js';
let settingsKind='',analysisRange='all',searchTimer=null,detailReturn={},listLimit=60,progressMinimized=false,pendingInterrupted=[];
const $=s=>document.querySelector(s);const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
async function refreshRecords(){[state.records.battle,state.records.salmon]=await Promise.all([loadRecords('battle'),loadRecords('salmon')]);}
function pageHead(title,sub=''){return `<div class="page-head"><div><h1>${title}</h1><p>${sub}</p></div></div>`;}
function listScreen(type){const battle=type==='battle',records=state.records[type],f=state.filters[type],filtered=battle?filterBattles(records,f):filterSalmon(records,f);const title=battle?'バトル':'サーモンラン';const visible=filtered.slice(0,listLimit);const search=`<input id="record-search" class="search-input" placeholder="${battle?'プレイヤー・ブキ・ステージなどを検索':'ステージ・評価・プレイヤーなどを検索'}" value="${esc(f.query)}">`;const sort=`<select id="record-sort" class="field sort-control" style="width:auto"><option value="new" ${f.sort==='new'?'selected':''}>新しい順</option><option value="old" ${f.sort==='old'?'selected':''}>古い順</option></select>`;return `${pageHead(title,`${records.length.toLocaleString()}件の記録`)}<div class="filter-row">${search}<button class="button" id="filter-open"><span class="material-symbols-rounded">filter_list</span>絞り込み</button>${sort}</div><div class="record-meta" style="margin:0 2px 10px"><span>${filtered.length.toLocaleString()}件表示</span><span>${f.query?'検索中':''}</span></div><div class="list-stack" id="record-list">${filtered.length?visible.map(battle?battleCard:salmonCard).join('')+(filtered.length>visible.length?`<button class="button subtle" id="load-more" style="width:100%;margin-top:12px">さらに読み込む</button>`:''):`<div class="empty-state"><span class="material-symbols-rounded">${records.length?'search_off':'upload_file'}</span><h2>${records.length?'条件に一致する記録がありません':'記録がまだありません'}</h2><p>${records.length?'検索条件や絞り込みを変更してください':'ヘッダーの「ZIPインポート」からホラガイベイのZIPを読み込んでください。'}</p></div>`}</div>`;}
async function render(){renderNavigation(state.tab);const main=$('#main-content');if(state.screen==='settings'){main.innerHTML=await renderSettings();bindSettingsActions();hydrateImages(main);return;}if(state.screen==='settings-sub'){main.innerHTML=await renderSettingsSub(settingsKind);bindSettingsActions();hydrateImages(main);return;}if(state.screen==='trash'){main.innerHTML=await renderTrash();bindTrash();hydrateImages(main);return;}if(state.screen==='detail'){const record=await loadRecord(state.recordId);main.innerHTML=record?.type==='battle'?await renderBattleDetail(state.recordId):record?.type==='salmon'?await renderSalmonDetail(state.recordId):'<div class="empty-state">記録が見つかりません</div>';hydrateImages(main);if(detailReturn.openAtTop){detailReturn.openAtTop=false;requestAnimationFrame(()=>window.scrollTo(0,0));}return;}if(state.tab==='analysis'){const records=state.records[state.analysisType],analysis=renderAnalysis(records,state.analysisType,analysisRange,state.analysisDetail,state.analysisFrom,state.analysisTo,state.analysisOrder);main.innerHTML=analysis.html;await mountAnalysis(records,state.analysisType,analysisRange,state.analysisDetail,state.analysisFrom,state.analysisTo,state.analysisOrder,analysis);return;}main.innerHTML=listScreen(state.tab);bindList();hydrateImages(main);}
function bindList(){const search=$('#record-search');if(search)search.addEventListener('input',()=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>{state.filters[state.tab].query=search.value;listLimit=60;refreshListItems();},300);});const sort=$('#record-sort');if(sort)sort.onchange=()=>{state.filters[state.tab].sort=sort.value;listLimit=60;render();};$('#filter-open')?.addEventListener('click',openFilters);$('#record-list')?.addEventListener('click',e=>{if(e.target.closest('#load-more')){listLimit+=60;refreshListItems();return;}const card=e.target.closest('[data-record]');if(card){detailReturn={scroll:window.scrollY,tab:state.tab,openAtTop:state.tab==='battle'};goDetail(card.dataset.record);}});}
function openFilters(){const battle=state.tab==='battle',f=state.filters[state.tab],records=state.records[state.tab];const categories=battle?[['mode','モード',unique(records,'mode')],['rule','ルール',unique(records,'rule')],['stage','ステージ',unique(records,'stage')],['weapon','ブキ',unique(records,'weapon')],['result','結果',['WIN','LOSE','DRAW']]]:[['kind','バイト種類',unique(records,'kind')],['stage','ステージ',unique(records,'stage')],['result','結果',['クリア','失敗']],['danger','危険度',unique(records,'danger').map(String)],['grade','評価',unique(records,'grade')],['boss','オカシラシャケ',unique(records,'bossName')]];const groups=categories.map(([key,label,values])=>`<details class="filter-group"><summary>${label}</summary><div class="filter-options">${values.filter(Boolean).map(v=>`<label><input type="checkbox" data-filter-key="${key}" value="${esc(v)}" ${(f[key]||[]).includes(v)?'checked':''}> ${esc(v)}</label>`).join('')}</div></details>`).join('');const dates=`<div class="filter-group"><b>日付</b><div class="toolbar" style="margin-top:10px"><label style="flex:1;font-size:11px">開始日<input type="date" id="filter-from" class="field" value="${esc(f.from||'')}"></label><label style="flex:1;font-size:11px">終了日<input type="date" id="filter-to" class="field" value="${esc(f.to||'')}"></label></div></div>`;const modal=showModal(`<h2>絞り込み</h2><p class="muted">カテゴリ内はOR、カテゴリ間はANDで絞り込みます。</p>${dates}${groups}<div class="modal-actions"><button class="button" id="filter-clear">クリア</button><button class="button" id="filter-cancel">キャンセル</button><button class="button primary" id="filter-apply">適用</button></div>`);modal.querySelector('#filter-cancel').onclick=closeModal;modal.querySelector('#filter-clear').onclick=()=>{categories.forEach(([k])=>f[k]=[]);f.from='';f.to='';closeModal();listLimit=60;render();};modal.querySelector('#filter-apply').onclick=()=>{categories.forEach(([k])=>f[k]=[...modal.querySelectorAll(`[data-filter-key="${k}"]:checked`)].map(x=>x.value));f.from=modal.querySelector('#filter-from').value;f.to=modal.querySelector('#filter-to').value;listLimit=60;closeModal();render();};}
function refreshListItems(){const type=state.tab,battle=type==='battle',f=state.filters[type],records=state.records[type],filtered=battle?filterBattles(records,f):filterSalmon(records,f),list=$('#record-list');if(!list)return;const visible=filtered.slice(0,listLimit);list.innerHTML=visible.length?visible.map(battle?battleCard:salmonCard).join('')+(filtered.length>visible.length?`<button class="button subtle" id="load-more" style="width:100%;margin-top:12px">さらに読み込む</button>`:''):`<div class="empty-state"><h2>条件に一致する記録がありません</h2></div>`;const meta=$('#record-list')?.previousElementSibling;const countLabel=meta?.querySelector('span');if(countLabel)countLabel.textContent=`${filtered.length.toLocaleString()}件表示`; }
function unique(records,key){return [...new Set(records.map(r=>r.summary?.[key]).filter(Boolean))].sort((a,b)=>String(a).localeCompare(String(b),'ja'));}
async function openImport(){const input=document.createElement('input');input.type='file';input.accept='.zip,application/zip';input.multiple=true;input.style.position='fixed';input.style.left='-9999px';input.style.opacity='0';input.setAttribute('aria-hidden','true');input.onchange=async()=>{const files=Array.from(input.files||[]);input.remove();if(!files.length)return;const modal=showModal('<h2>ZIPを確認中</h2><p class="muted">ZIP内のJSON数を調べています。</p><div class="progress-track"><span style="width:45%"></span></div>');try{const preview=await previewFiles(files);const items=preview.map((x,i)=>({...x,selected:true,index:i}));renderPreview(items);}catch(e){closeModal();toast(`ZIPを開けません：${e.message}`);}};input.addEventListener('cancel',()=>input.remove(),{once:true});document.body.appendChild(input);try{input.click();}catch(e){input.remove();toast(`ファイル選択を開けません：${e.message}`);}}
function renderPreview(items){const rows=items.map((x,i)=>`<label class="record-meta" style="padding:12px 0;border-bottom:1px solid var(--line);justify-content:flex-start"><input type="checkbox" data-zip-index="${i}" ${x.selected?'checked':''}><span style="flex:1;min-width:0;overflow-wrap:anywhere"><b>${esc(x.name)}</b><small class="muted" style="display:block">${x.count.toLocaleString()} JSON ・ ${(x.file.size/1024/1024).toFixed(1)} MB</small></span></label>`).join('');const modal=showModal(`<h2>インポート前確認</h2><p class="muted">処理するZIPを選択してください。古い更新日時のZIPから処理します。</p><div id="zip-list">${rows}</div><div class="record-meta" style="margin-top:12px"><span id="zip-selected-count">${items.length}件選択</span><button class="button subtle" id="zip-clear">全解除</button></div><div class="modal-actions"><button class="button" id="zip-cancel">キャンセル</button><button class="button primary" id="zip-start">インポート開始</button></div>`);modal.querySelectorAll('[data-zip-index]').forEach(c=>c.onchange=()=>{items[Number(c.dataset.zipIndex)].selected=c.checked;modal.querySelector('#zip-selected-count').textContent=`${items.filter(x=>x.selected).length}件選択`;});modal.querySelector('#zip-clear').onclick=()=>{items.forEach(x=>x.selected=false);modal.querySelectorAll('[data-zip-index]').forEach(c=>c.checked=false);modal.querySelector('#zip-selected-count').textContent='0件選択';};modal.querySelector('#zip-cancel').onclick=closeModal;modal.querySelector('#zip-start').onclick=async()=>{const selected=items.filter(x=>x.selected);if(!selected.length)return toast('ZIPを1つ以上選択してください');closeModal();try{await runImport(selected);}catch{}};}
function updateProgress(p){const dock=$('#progress-dock');if(!p.active&&p.stage==='完了'){dock.classList.add('hidden');const errors=(p.errorItems||[]).slice(0,40).map(x=>`<div class="record-meta" style="padding:6px 0;border-bottom:1px solid var(--line)"><span>${esc(x.zip)} / ${esc(x.path)}</span><small class="muted">${esc(x.reason)}</small></div>`).join('');const zipResults=(p.zipResults||[]).map(x=>`<div class="record-meta" style="padding:8px 0;border-bottom:1px solid var(--line)"><b>${esc(x.name)}</b><span>バトル ${x.battles} ・ サーモンラン ${x.salmon} ・ 重複 ${x.duplicates} ・ エラー ${x.errors}</span></div>`).join('');const modal=showModal(`<h2>インポート完了</h2><div class="stats-grid"><div class="kv"><b>${p.saved}</b><small>追加</small></div><div class="kv"><b>${p.duplicates}</b><small>重複</small></div><div class="kv"><b>${p.errors}</b><small>エラー</small></div></div>${zipResults?`<h3 style="margin-top:16px">ZIPごとの結果</h3>${zipResults}`:''}${p.errors?`<details style="margin-top:12px"><summary>エラー内容（最大40件表示）</summary><div style="max-height:180px;overflow:auto">${errors}</div></details>`:''}<div class="modal-actions">${p.errorItems?.some(x=>x.retryable===true)?'<button class="button" id="import-retry">再試行可能なエラーを再試行</button>':''}<button class="button primary" id="import-done">閉じる</button></div>`,{locked:true});modal.querySelector('#import-done').onclick=()=>{closeModal();if(pendingInterrupted.length){const next=pendingInterrupted;pendingInterrupted=[];showResumePrompt(next);}};modal.querySelector('#import-retry')?.addEventListener('click',()=>{closeModal();retryFailedFiles().catch(()=>{});});return;}if(!p.active){dock.classList.add('hidden');return;}dock.classList.remove('hidden');dock.classList.toggle('minimized',progressMinimized);dock.innerHTML=`<div class="record-meta"><b>ZIPインポート中</b><div class="toolbar" style="margin:0;gap:6px"><button class="button subtle" id="import-minimize" aria-label="進捗を最小化">最小化</button><button class="button subtle" id="import-cancel">キャンセル</button></div></div><div class="progress-track" style="margin:9px 0"><span style="width:${p.percent}%"></span></div><div class="record-meta"><span>${esc(p.stage)} ・ ${p.percent}%</span><span>${p.done}/${p.total}</span></div><div class="record-foot" style="margin-top:7px"><span>追加 ${p.saved}</span><span>重複 ${p.duplicates}</span><span>エラー ${p.errors}</span></div><div class="muted" style="font-size:10px;margin-top:5px">${esc(p.file)}</div>`;$('#import-cancel').onclick=()=>{if(confirm('インポートをキャンセルしますか？'))cancelImport();};$('#import-minimize').onclick=()=>{progressMinimized=!progressMinimized;dock.classList.toggle('minimized',progressMinimized);$('#import-minimize').textContent=progressMinimized?'展開':'最小化';};$('#import-minimize').textContent=progressMinimized?'展開':'最小化';}
function bindGlobal(){ $('#import-open').onclick=openImport;$('#theme-toggle').onclick=()=>{applyTheme(state.settings.theme==='dark'?'light':'dark');};$('#settings-open').onclick=()=>{state.screen='settings';render();};$('#main-content').addEventListener('click',e=>{if(e.target.closest('[data-back]')){const wasDetail=state.screen==='detail';goBack();if(wasDetail)requestAnimationFrame(()=>window.scrollTo(0,detailReturn.scroll||0));return;}const del=e.target.closest('[data-delete-record]');if(del){(async()=>{if(!confirm('この記録をゴミ箱へ移動しますか？'))return;const ok=await moveToTrash(del.dataset.deleteRecord);if(!ok)return toast('ゴミ箱の容量上限に達しているため削除できません');toast('記録をゴミ箱へ移動しました');state.screen='list';await refreshRecords();render();})();return;}const json=e.target.closest('[data-view-json]');if(json){(async()=>{const r=await loadTrashRecord(json.dataset.viewJson);if(r)showJSONViewer(r);})();return;}const nav=e.target.closest('[data-detail-nav]');if(nav){goDetail(nav.dataset.detailNav);return;}const player=e.target.closest('[data-player]');if(player){openPlayer(player.dataset.player);return;}const t=e.target.closest('[data-analysis-type]');if(t){state.analysisType=t.dataset.analysisType;state.analysisDetail='すべて';render();return;}const detail=e.target.closest('[data-analysis-detail]');if(detail){state.analysisDetail=detail.dataset.analysisDetail;render();return;}if(e.target.closest('#analysis-date-apply')){state.analysisFrom=$('#analysis-from')?.value||'';state.analysisTo=$('#analysis-to')?.value||'';render();return;}if(e.target.closest('#analysis-export'))exportAnalysis();});$('#main-content').addEventListener('change',e=>{if(e.target.id==='analysis-range'){analysisRange=e.target.value;render();}if(e.target.id==='analysis-order'){state.analysisOrder=e.target.value;render();} });window.addEventListener('tab-change',e=>{closePlayerPanel();state.screen='list';state.tab=e.detail;render();});window.addEventListener('render-app',render);window.addEventListener('records-updated',async()=>{await refreshRecords();render();});window.addEventListener('import-progress',e=>updateProgress(e.detail));window.addEventListener('settings-sub',e=>{settingsKind=e.detail;if(e.detail==='trash'){state.screen='trash';}else{state.screen='settings-sub';}render();});window.addEventListener('theme-change',e=>{applyTheme(e.detail);});window.addEventListener('delete-category',e=>deleteCategory(e.detail));window.addEventListener('delete-all-records',deleteAllRecords);window.addEventListener('trash-capacity-warning',e=>toast(`ゴミ箱の使用率が${e.detail}%を超えました`));window.addEventListener('import-temp-expired',e=>toast(`30日以上経過した中断データを自動削除しました（${(e.detail.expiredBytes/1024/1024).toFixed(1)} MB）`));window.addEventListener('keydown',e=>{if(e.key==='Escape'){const panel=document.getElementById('player-panel');if(panel?.classList.contains('open'))closePlayerPanel();else if(state.screen==='detail')goBack();}});}

function showResumePrompt(records,index=0){
 if(index>=records.length)return;
 const meta=records[index],savedFiles=meta.files||[],files=savedFiles.map((f,index)=>({name:f.name,index:Number.isInteger(f.index)?f.index:index,count:f.count,file:new File([f.blob],f.name,{lastModified:f.lastModified||Date.now()})})),remaining=records.slice(index+1);
 const modal=showModal(`<h2>中断されたインポートがあります</h2><p class="muted">${files.length}個のZIPの処理が中断されています。保存済みの一時データから再開できます。${records.length-index>1?`（残り${records.length-index}件）`:''}</p><div class="modal-actions"><button class="button" id="resume-restart">最初からやり直す</button><button class="button primary" id="resume-continue">続きから再開</button></div>`,{locked:true});
 modal.querySelector('#resume-continue').onclick=async()=>{closeModal();try{await runImport(files,{batchId:meta.id,createdAt:meta.createdAt,savedProgress:meta.savedProgress});pendingInterrupted=remaining;}catch{if(remaining.length)showResumePrompt(remaining);}};
 modal.querySelector('#resume-restart').onclick=async()=>{closeModal();try{const {discardImport}=await import('../database/database.js');await discardImport(meta.id);await runImport(files);pendingInterrupted=remaining;}catch{if(remaining.length)showResumePrompt(remaining);}};
}

function showJSONViewer(record){let size='中';const pretty=JSON.stringify(JSON.parse(record.raw),null,2);const escaped=esc(pretty).replace(/(&quot;[^&]*?&quot;)(?=\s*:)/g,'<span class="json-key">$1</span>').replace(/(:\s*)(&quot;[^&]*?&quot;)/g,'$1<span class="json-string">$2</span>').replace(/(:\s*)(-?\d+(?:\.\d+)?)/g,'$1<span class="json-number">$2</span>').replace(/(:\s*)(true|false|null)/g,'$1<span class="json-bool">$2</span>');const modal=showModal(`<div class="record-meta"><div><h2 style="margin:0">JSON閲覧</h2><small class="muted">${esc(record.sourcePath||record.id)} ・ ${(new Blob([record.raw]).size/1024).toFixed(1)} KB</small></div><button class="icon-button" id="json-fullscreen"><span class="material-symbols-rounded">fullscreen</span></button></div><div class="toolbar" style="margin:12px 0"><button class="button" id="json-copy">全体コピー</button><button class="button" id="json-download">ダウンロード</button><select id="json-size" class="field" style="width:auto"><option value="12">小</option><option value="14" selected>中</option><option value="17">大</option></select><button class="button" id="json-zoom-in">拡大</button><button class="button" id="json-zoom-out">縮小</button></div><pre id="json-content" class="json-content"><code>${escaped}</code></pre>`,{});const pre=modal.querySelector('#json-content');modal.querySelector('#json-size').onchange=e=>pre.style.fontSize=`${e.target.value}px`;let px=14;modal.querySelector('#json-zoom-in').onclick=()=>{px=Math.min(28,px+1);pre.style.fontSize=`${px}px`;};modal.querySelector('#json-zoom-out').onclick=()=>{px=Math.max(8,px-1);pre.style.fontSize=`${px}px`;};modal.querySelector('#json-copy').onclick=async()=>{try{await navigator.clipboard.writeText(pretty);toast('JSONをコピーしました');}catch{toast('コピーできませんでした');}};modal.querySelector('#json-download').onclick=()=>{const blob=new Blob([record.raw],{type:'application/json'}),a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=record.sourcePath?.split('/').pop()||`${record.id}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),4000);};modal.querySelector('#json-fullscreen').onclick=()=>{if(modal.requestFullscreen)modal.requestFullscreen().catch(()=>toast('全画面表示にできませんでした'));};}

async function exportAnalysis(){
 let svgUrl='';
 try{
  const source=$('#main-content');
  if(!source)throw new Error('分析画面が見つかりません');
  if(document.fonts?.ready)await document.fonts.ready;
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  const clone=source.cloneNode(true);
  const width=Math.max(360,Math.ceil(source.getBoundingClientRect().width||source.scrollWidth));
  const height=Math.max(500,Math.ceil(source.scrollHeight));
  const rootStyle=getComputedStyle(document.documentElement);
  const bodyStyle=getComputedStyle(document.body);
  const bg=rootStyle.getPropertyValue('--bg').trim()||bodyStyle.backgroundColor||'#fff';
  const fg=rootStyle.getPropertyValue('--text').trim()||bodyStyle.color||'#222';
  const originals=[...source.querySelectorAll('canvas')];
  const copies=[...clone.querySelectorAll('canvas')];
  copies.forEach((target,i)=>{
   const img=document.createElement('img');
   img.alt='分析グラフ';
   img.style.cssText='display:block;width:100%;height:100%;object-fit:contain;';
   try{img.src=originals[i]?.toDataURL('image/png')||'';}catch{img.alt='グラフを画像化できませんでした';}
   target.replaceWith(img);
  });
  const originalControls=[...source.querySelectorAll('input,select,textarea')];
  const clonedControls=[...clone.querySelectorAll('input,select,textarea')];
  originalControls.forEach((control,i)=>{
   const target=clonedControls[i];if(!target)return;
   if('value'in control)target.setAttribute('value',control.value);
   if('checked'in control){if(control.checked)target.setAttribute('checked','');else target.removeAttribute('checked');}
  });
  clone.style.cssText=`box-sizing:border-box;width:${width}px;max-width:none;min-height:${height}px;height:auto;overflow:visible;padding:28px;background:${bg};color:${fg};`;
  const stylePaths=['styles/base.css','styles/layout.css','styles/components.css','styles/screens.css'];
  const styleResults=await Promise.all(stylePaths.map(async path=>{
   const response=await fetch(new URL(path,document.baseURI));
   if(!response.ok)throw new Error(`スタイルシートを読み込めません：${path}`);
   return response.text();
  }));
  let css=styleResults.join('\n');
  css=css.replace(/url\(([^)]+)\)/g,(match,raw)=>{
   const value=raw.trim().replace(/^['"]|['"]$/g,'');
   if(!value||/^(data:|https?:|blob:|#)/i.test(value))return match;
   try{return `url("${new URL(value,document.baseURI).href}")`;}catch{return match;}
  });
  css=css.replace(/\]\]>/g,']]]]><![CDATA[>');
  const wrapperStyle=`display:block;box-sizing:border-box;width:${width}px;min-height:${height}px;padding:0;margin:0;background:${bg};color:${fg};font-family:Arial,'Noto Sans JP',sans-serif;`;
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xhtml="http://www.w3.org/1999/xhtml" width="${width}" height="${height}"><foreignObject x="0" y="0" width="${width}" height="${height}"><div xmlns="http://www.w3.org/1999/xhtml" style="${wrapperStyle}"><style><![CDATA[${css}]]></style>${clone.outerHTML}</div></foreignObject></svg>`;
  svgUrl=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml;charset=utf-8'}));
  const image=new Image();
  await new Promise((resolve,reject)=>{
   image.onload=resolve;
   image.onerror=()=>reject(new Error('分析画面を画像に変換できませんでした'));
   image.src=svgUrl;
   if(image.decode)image.decode().then(resolve).catch(()=>{});
  });
  URL.revokeObjectURL(svgUrl);svgUrl='';
  const maxSide=8192,maxPixels=40000000;
  const scale=Math.min(2,maxSide/width,maxSide/height,Math.sqrt(maxPixels/(width*height)));
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.floor(width*scale));
  canvas.height=Math.max(1,Math.floor(height*scale));
  const ctx=canvas.getContext('2d');
  if(!ctx)throw new Error('画像用キャンバスを作成できません');
  ctx.fillStyle=bg;ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.drawImage(image,0,0,canvas.width,canvas.height);
  const blob=await new Promise(resolve=>{
   if(canvas.toBlob)canvas.toBlob(resolve,'image/png');
   else resolve(null);
  });
  let output=blob;
  if(!output){
   const data=canvas.toDataURL('image/png');
   const response=await fetch(data);
   output=await response.blob();
  }
  if(!output||!output.size)throw new Error('PNG画像を作成できませんでした');
  const fileName=`Horagai-analysis-${new Date().toISOString().slice(0,10)}.png`;
  const file=new File([output],fileName,{type:'image/png'});
  if(navigator.share&&navigator.canShare){
   try{
    if(navigator.canShare({files:[file]})){
     await navigator.share({files:[file],title:'Horagai Bay Viewer 分析'});
     toast('分析画面を共有しました');
     return;
    }
   }catch(error){
    if(error?.name==='AbortError')return;
   }
  }
  const downloadUrl=URL.createObjectURL(output);
  const anchor=document.createElement('a');
  anchor.href=downloadUrl;anchor.download=fileName;
  document.body.appendChild(anchor);anchor.click();anchor.remove();
  setTimeout(()=>URL.revokeObjectURL(downloadUrl),5000);
  toast('分析画面を画像として保存しました');
 }catch(error){
  toast(`画像出力に失敗しました：${error?.message||'不明なエラー'}`);
 }finally{
  if(svgUrl)URL.revokeObjectURL(svgUrl);
 }
}

async function init(){initSettings();requestPersistentStorage().catch(()=>false);await refreshRecords();bindGlobal();await render();const p=getProgress();if(p.active)updateProgress(p);if('serviceWorker'in navigator&&location.protocol.startsWith('http')){let refreshing=false;navigator.serviceWorker.addEventListener('controllerchange',()=>{if(refreshing)return;refreshing=true;location.reload();});navigator.serviceWorker.register('./service-worker.js',{updateViaCache:'none'}).then(registration=>registration.update().catch(()=>{})).catch(()=>{});}const interrupted=await findInterruptedImports();if(interrupted.length)showResumePrompt(interrupted);}
init().catch(e=>{console.error(e);toast(`起動エラー：${e.message}`);});
