import {all,get,put,remove,openDB} from '../database/database.js';
import {loadRecords,loadRecord} from '../database/storage.js';
import {createBackup} from '../database/backup.js';
import {restoreBackup} from '../database/restore.js';
import {toast} from '../ui/toast.js';
const fmt=n=>n<1024**2?(n/1024).toFixed(1)+' KB':(n/1024**2).toFixed(1)+' MB';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function download(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),5000);}
async function exportData(scope,format){
 const refs=await loadRecords(scope==='all'?null:scope),records=[];
 for(const ref of refs){const record=await loadRecord(ref.id);if(record?.raw)records.push({id:record.id,type:record.type,summary:record.summary,playedAt:record.playedAt,sourcePath:record.sourcePath,raw:record.raw});}
 const date=new Date().toISOString().slice(0,10),base='HoragaiBackup_'+scope+'_'+date;
 if(format==='zip')return {blob:await createBackup(scope==='all'?{}:{type:scope}),name:base+'.zip'};
 if(format==='json')return {blob:new Blob([JSON.stringify({app:'Horagai Bay Viewer',version:2,scope,createdAt:new Date().toISOString(),records:records.map(x=>({...x,raw:JSON.parse(x.raw)}))},null,2)],{type:'application/json'}),name:base+'.json'};
 const rows=[['type','playedAt','stage','mode','rule','result','weapon','kills','deaths','paint','goldEggs','powerEggs']];
 records.forEach(r=>{const s=r.summary||{};rows.push([r.type,r.playedAt||'',s.stage||'',s.mode||s.kind||'',s.rule||s.danger||'',s.result||(s.clear?'CLEAR':'FAILED'),s.weapon||'',s.kills??'',s.deaths??'',s.paint??'',s.goldEggs??'',s.powerEggs??'']);});
 const csv='\ufeff'+rows.map(row=>row.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\r\n');
 return {blob:new Blob([csv],{type:'text/csv;charset=utf-8'}),name:base+'.csv'};
}
async function saveHistory(name,scope,format,blob,kind='export'){
 const item={id:crypto.randomUUID(),name,scope,format,kind,createdAt:new Date().toISOString(),size:blob.size,blob};
 await put('backups',item);return item;
}
async function renderHistory(root){
 const target=root.querySelector('#backup-history-list');if(!target)return;
 const items=(await all('backups')).sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt));
 target.innerHTML='<h4>バックアップ履歴</h4>'+(items.length?items.map(x=>'<div class="v2-backup-row"><div><b>'+esc(x.name)+'</b><small>'+new Date(x.createdAt).toLocaleString('ja-JP')+' ・ '+esc(x.scope)+' ・ '+esc(x.format.toUpperCase())+' ・ '+fmt(x.size)+'</small></div><div class="v2-backup-actions">'+(x.format==='zip'?'<button class="button subtle" data-backup-action="restore" data-id="'+x.id+'">復元</button>':'')+'<button class="button subtle" data-backup-action="rename" data-id="'+x.id+'">名前変更</button><button class="button subtle" data-backup-action="delete" data-id="'+x.id+'">削除</button></div></div>').join(''):'<p class="muted">バックアップ履歴はありません。</p>');
 const undo=root.querySelector('#backup-undo');if(undo)undo.hidden=!localStorage.getItem('hbv-restore-undo-id');
}
export async function bindDataManager(root){
 await renderHistory(root);
 const create=root.querySelector('#backup-create');if(create)create.onclick=async()=>{try{create.disabled=true;const scope=root.querySelector('#backup-scope')?.value||'all',format=root.querySelector('#backup-format')?.value||'zip',out=await exportData(scope,format);await saveHistory(out.name,scope,format,out.blob);download(out.blob,out.name);toast('バックアップを作成しました');await renderHistory(root);}catch(e){toast('バックアップに失敗しました：'+e.message);}finally{create.disabled=false;}};
 root.querySelector('#backup-history-list')?.addEventListener('click',async e=>{const button=e.target.closest('[data-backup-action]');if(!button)return;const item=await get('backups',button.dataset.id);if(!item)return;const action=button.dataset.backupAction;
  if(action==='rename'){const name=prompt('バックアップ名',item.name);if(name?.trim()){item.name=name.trim();await put('backups',item);await renderHistory(root);}return;}
  if(action==='delete'){if(confirm('このバックアップを削除しますか？')){await remove('backups',item.id);await renderHistory(root);}return;}
  if(action==='restore'){if(!confirm('このバックアップを既存データに追加・統合しますか？'))return;try{const before=await createBackup();const undo=await saveHistory('復元前自動バックアップ','all','zip',before,'restore-undo');localStorage.setItem('hbv-restore-undo-id',undo.id);const scope=root.querySelector('#restore-scope')?.value||'all';const result=await restoreBackup(item.blob,false,scope==='all'?{}:{types:[scope]});toast(result.added+'件を復元しました');window.dispatchEvent(new Event('records-updated'));await renderHistory(root);}catch(error){toast('復元に失敗しました：'+error.message);}return;}
 });
 const undo=root.querySelector('#backup-undo');if(undo)undo.onclick=async()=>{const id=localStorage.getItem('hbv-restore-undo-id'),item=id?await get('backups',id):null;if(!item)return toast('取り消し用バックアップがありません');if(!confirm('復元前のデータに戻しますか？現在のデータは置き換えられます。'))return;try{await restoreBackup(item.blob,true);localStorage.removeItem('hbv-restore-undo-id');toast('復元を取り消しました');window.dispatchEvent(new Event('records-updated'));await renderHistory(root);}catch(e){toast('取り消しに失敗しました：'+e.message);}};
 const file=root.querySelector('#restore-file');for(const [id,replace] of [['restore-merge',false],['restore-replace',true]]){const button=root.querySelector('#'+id);if(button)button.onclick=async()=>{if(!file?.files?.[0])return toast('ZIPファイルを選択してください');const scope=root.querySelector('#restore-scope')?.value||'all';if(replace&&!confirm((scope==='all'?'すべてのデータ':scope==='battle'?'バトルデータ':'サーモンランデータ')+'を置き換えます。続行しますか？'))return;try{const before=await createBackup();const undo=await saveHistory('復元前自動バックアップ','all','zip',before,'restore-undo');localStorage.setItem('hbv-restore-undo-id',undo.id);const scope=root.querySelector('#restore-scope')?.value||'all';const result=await restoreBackup(file.files[0],replace,scope==='all'?{}:{types:[scope]});toast(result.added+'件を復元しました');window.dispatchEvent(new Event('records-updated'));await renderHistory(root);}catch(e){toast('復元に失敗しました：'+e.message);} };}
}
