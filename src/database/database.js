import {DB_VERSION} from './schema.js';
import {parseRecord} from '../import/json-parser.js';
const DB_NAME='horagai-bay-viewer';
let dbPromise;
export function openDB(){if(dbPromise)return dbPromise;dbPromise=new Promise((resolve,reject)=>{const req=indexedDB.open(DB_NAME,DB_VERSION);req.onupgradeneeded=(event)=>{const db=req.result;if(!db.objectStoreNames.contains('records')){const s=db.createObjectStore('records',{keyPath:'id'});s.createIndex('type','type');s.createIndex('playedAt','playedAt');s.createIndex('hash','hash',{unique:false});}if(!db.objectStoreNames.contains('staging'))db.createObjectStore('staging',{keyPath:'id'});if(!db.objectStoreNames.contains('imports'))db.createObjectStore('imports',{keyPath:'id'});if(!db.objectStoreNames.contains('importProgress'))db.createObjectStore('importProgress',{keyPath:'id'});if(!db.objectStoreNames.contains('trash'))db.createObjectStore('trash',{keyPath:'id'});if(!db.objectStoreNames.contains('images'))db.createObjectStore('images',{keyPath:'url'});if(!db.objectStoreNames.contains('meta'))db.createObjectStore('meta',{keyPath:'key'});
if(!db.objectStoreNames.contains('recordIndex')){
 const indexStore=db.createObjectStore('recordIndex',{keyPath:'id'});
 indexStore.createIndex('type','type');
 const records=req.transaction.objectStore('records');
 const cursor=records.openCursor();
 cursor.onsuccess=()=>{const item=cursor.result;if(!item)return;const r=item.value;indexStore.put({id:r.id,type:r.type,summary:r.summary,playedAt:r.playedAt,searchText:r.searchText||'',hash:r.hash,rawBytes:(r.raw?.length||0)*2});item.continue();};
}
if(event.oldVersion<5){
 const transaction=req.transaction;
 const refreshSalmon=(storeName,updateIndex)=>{
  const store=transaction.objectStore(storeName),cursor=store.openCursor();
  cursor.onsuccess=()=>{
   const item=cursor.result;if(!item)return;
   const record=item.value;
   if(record.type==='salmon'&&typeof record.raw==='string'){
    try{
     const parsed=parseRecord(record.raw,record.sourcePath||'');
     if(parsed.type==='salmon'){
      record.summary=parsed.summary;
      record.searchText=parsed.searchText;
      item.update(record);
      if(updateIndex)transaction.objectStore('recordIndex').put({id:record.id,type:record.type,summary:record.summary,playedAt:record.playedAt,searchText:record.searchText||'',hash:record.hash,rawBytes:(record.raw?.length||0)*2});
     }
    }catch(error){console.warn('サーモンラン分析データの更新をスキップしました',error);}
   }
   item.continue();
  };
 };
 refreshSalmon('records',true);
 refreshSalmon('trash',false);
}};req.onsuccess=()=>{const db=req.result;db.onversionchange=()=>{db.close();dbPromise=null;};resolve(db);};req.onerror=()=>reject(req.error);});return dbPromise;}
export async function tx(storeNames,mode,fn){const db=await openDB();return new Promise((resolve,reject)=>{const t=db.transaction(storeNames,mode);let result;try{result=fn(t);}catch(e){t.abort();reject(e);return;}t.oncomplete=()=>resolve(result);t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error||new Error('transaction aborted'));});}
export async function put(store,value){return tx([store],'readwrite',t=>t.objectStore(store).put(value));}
export async function get(store,key){const db=await openDB();return new Promise((resolve,reject)=>{const r=db.transaction(store).objectStore(store).get(key);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
export async function all(store){const db=await openDB();return new Promise((resolve,reject)=>{const r=db.transaction(store).objectStore(store).getAll();r.onsuccess=()=>resolve(r.result||[]);r.onerror=()=>reject(r.error);});}
export async function count(store){const db=await openDB();return new Promise((resolve,reject)=>{const r=db.transaction(store).objectStore(store).count();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
export async function remove(store,key){return tx([store],'readwrite',t=>t.objectStore(store).delete(key));}

const CLOUD_OUTBOX_KEY='cloud-sync-outbox-v1';
function randomChangeKey(){return globalThis.crypto?.randomUUID?.()||`${Date.now()}-${Math.random().toString(36).slice(2)}`;}
function makeCloudChange(record,state){
 const hash=String(record.hash||record.id||'');
 const purge=state==='purge';
 return {
  changeKey:randomChangeKey(),
  entityId:hash,
  state,
  occurredAt:state==='purge'?new Date().toISOString():(record.deletedAt||new Date().toISOString()),
  baseRevision:record.cloudUpdatedAt||null,
  record:{id:hash,hash,type:record.type}
 };
}
function queueCloudChangesInTransaction(transaction,changes){
 if(!changes.length)return;
 const store=transaction.objectStore('meta');
 const request=store.get(CLOUD_OUTBOX_KEY);
 request.onsuccess=()=>{
  const queue=Array.isArray(request.result?.value)?request.result.value:[];
  for(const change of changes){
   const existing=queue.findIndex(item=>item.entityId===change.entityId);
   if(existing>=0)queue.splice(existing,1);
   queue.push(change);
  }
  store.put({key:CLOUD_OUTBOX_KEY,value:queue});
 };
}
export async function queueCloudSyncChange(record,state){
 const change=makeCloudChange(record,state);
 await tx(['meta'],'readwrite',transaction=>queueCloudChangesInTransaction(transaction,[change]));
}
export async function getCloudSyncOutbox(){
 const item=await get('meta',CLOUD_OUTBOX_KEY);
 return Array.isArray(item?.value)?item.value:[];
}
export async function removeCloudSyncOutbox(changeKeys){
 if(!changeKeys?.length)return;
 const keys=new Set(changeKeys);
 await tx(['meta'],'readwrite',transaction=>{
  const store=transaction.objectStore('meta'),request=store.get(CLOUD_OUTBOX_KEY);
  request.onsuccess=()=>{
   const queue=Array.isArray(request.result?.value)?request.result.value:[];
   store.put({key:CLOUD_OUTBOX_KEY,value:queue.filter(item=>!keys.has(item.changeKey))});
  };
 });
}
export async function commitStaging(batchId,replace=false,history=null,expectedCount=null,shouldCancel=()=>false){const db=await openDB();if(expectedCount!==null&&(!Number.isSafeInteger(expectedCount)||expectedCount<0))throw new Error('確定予定件数が正しくありません');return new Promise((resolve,reject)=>{const t=db.transaction(['staging','records','recordIndex','imports','importProgress'],'readwrite'),s=t.objectStore('staging'),r=t.objectStore('records'),i=t.objectStore('imports'),p=t.objectStore('importProgress'),ix=t.objectStore('recordIndex');let moved=0,failure=null;if(replace){r.clear();ix.clear();}const cursor=s.openCursor();cursor.onsuccess=()=>{if(shouldCancel()){failure=new DOMException('キャンセルされました','AbortError');t.abort();return;}const c=cursor.result;if(!c){if(expectedCount!==null&&moved!==expectedCount){failure=new Error(`一時保存データの件数が一致しません（予定 ${expectedCount}件 / 実際 ${moved}件）`);t.abort();}return;}const v=c.value;if(v.batchId===batchId){const {batchId:_,...record}=v;record.id=v.hash;r.put(record);ix.put({id:record.id,type:record.type,summary:record.summary,playedAt:record.playedAt,searchText:record.searchText||'',hash:record.hash,rawBytes:(record.raw?.length||0)*2});c.delete();moved++;}c.continue();};t.oncomplete=()=>resolve(moved);t.onerror=()=>reject(failure||t.error||new Error('commit failed'));t.onabort=()=>reject(failure||t.error||new Error('commit aborted'));if(history)i.put(history);p.delete(batchId);});}
export async function clearStaging(batchId){const db=await openDB();return new Promise((resolve,reject)=>{const t=db.transaction('staging','readwrite'),s=t.objectStore('staging'),r=s.openCursor();r.onsuccess=()=>{const c=r.result;if(!c)return;if(!batchId||c.value.batchId===batchId)c.delete();c.continue();};t.oncomplete=resolve;t.onerror=()=>reject(t.error);});}
export async function saveImportHistory(item){return put('imports',item);}
export async function getTrashUsageBytes(){const db=await openDB();return new Promise((resolve,reject)=>{let bytes=0;const t=db.transaction('trash'),r=t.objectStore('trash').openCursor();r.onsuccess=()=>{const c=r.result;if(!c)return;bytes+=(c.value.raw?.length||0)*2;c.continue();};t.oncomplete=()=>resolve(bytes);t.onerror=()=>reject(t.error);});}
export async function moveToTrash(id){const record=await get('records',id);if(!record)return false;const limit=(Number(localStorage.getItem('hbv-trash-limit-mb'))||1024)*1024**2,usage=await getTrashUsageBytes(),size=(record.raw?.length||0)*2;if(usage+size>limit)return false;record.deletedAt=new Date().toISOString();const change=makeCloudChange(record,'trash');await tx(['records','trash','recordIndex','meta'],'readwrite',t=>{t.objectStore('trash').put(record);t.objectStore('records').delete(id);t.objectStore('recordIndex').delete(id);queueCloudChangesInTransaction(t,[change]);});const ratio=(usage+size)/limit;if(ratio>=.9)window.dispatchEvent(new CustomEvent('trash-capacity-warning',{detail:90}));else if(ratio>=.8)window.dispatchEvent(new CustomEvent('trash-capacity-warning',{detail:80}));return true;}
async function ensureRecordSizeIndex(db,onProgress,total){
 return new Promise((resolve,reject)=>{
  const t=db.transaction(['records','recordIndex','meta'],'readwrite'),meta=t.objectStore('meta'),check=meta.get('record-index-raw-bytes-v1');
  let migrated=0,needed=false;
  check.onsuccess=()=>{
   if(check.result){return;}
   needed=true;
   const records=t.objectStore('records'),index=t.objectStore('recordIndex'),cursor=records.openCursor();
   cursor.onsuccess=()=>{
    const c=cursor.result;
    if(!c){meta.put({key:'record-index-raw-bytes-v1',value:true});return;}
    const r=c.value;
    index.put({id:r.id,type:r.type,summary:r.summary,playedAt:r.playedAt,searchText:r.searchText||'',hash:r.hash,rawBytes:(r.raw?.length||0)*2});
    migrated++;
    if(migrated===total||migrated%50===0)onProgress({stage:'容量情報を準備中',done:migrated,total,percent:total?Math.round(migrated/total*10):10});
    c.continue();
   };
   cursor.onerror=()=>reject(cursor.error);
  };
  check.onerror=()=>reject(check.error);
  t.oncomplete=()=>resolve(needed);
  t.onerror=()=>reject(t.error);
  t.onabort=()=>reject(t.error||new Error('容量情報の準備に失敗しました'));
 });
}
export async function moveRecordsToTrash(type=null,onProgress=()=>{}){
 const db=await openDB(),limit=(Number(localStorage.getItem('hbv-trash-limit-mb'))||1024)*1024**2;
 const usage=await getTrashUsageBytes();
 const total=await new Promise((resolve,reject)=>{
  const t=db.transaction('records'),s=t.objectStore('records'),r=type?s.index('type').count(IDBKeyRange.only(type)):s.count();
  r.onsuccess=()=>resolve(r.result||0);r.onerror=()=>reject(r.error);
 });
 onProgress({stage:'容量情報を確認中',done:0,total,percent:0});
 await ensureRecordSizeIndex(db,p=>onProgress({...p,percent:total?Math.min(10,p.percent):100}),await new Promise((resolve,reject)=>{
  const t=db.transaction('records'),s=t.objectStore('records'),r=s.count();r.onsuccess=()=>resolve(r.result||0);r.onerror=()=>reject(r.error);
 }));
 let size=0,scanned=0;
 await new Promise((resolve,reject)=>{
  const t=db.transaction('recordIndex'),s=t.objectStore('recordIndex'),source=type?s.index('type').openCursor(IDBKeyRange.only(type)):s.openCursor();
  source.onsuccess=()=>{
   const c=source.result;if(!c){resolve();return;}
   size+=Number(c.value.rawBytes)||0;scanned++;
   if(scanned===total||scanned%100===0)onProgress({stage:'ゴミ箱の容量を確認中',done:scanned,total,percent:total?10+Math.round(scanned/total*20):100});
   c.continue();
  };
  source.onerror=()=>reject(source.error);t.onerror=()=>reject(t.error);
 });
 if(usage+size>limit)return {moved:0,blocked:true,usage,required:size,limit};
 const keys=await new Promise((resolve,reject)=>{
  const t=db.transaction('records'),s=t.objectStore('records'),r=type?s.index('type').getAllKeys(IDBKeyRange.only(type)):s.getAllKeys();
  r.onsuccess=()=>resolve(r.result||[]);r.onerror=()=>reject(r.error);
 });
 let moved=0;
 onProgress({stage:'記録をゴミ箱へ移動中',done:0,total,percent:total?30:100});
 const batchSize=100;
 for(let offset=0;offset<keys.length;offset+=batchSize){
  const batch=keys.slice(offset,offset+batchSize);
  await new Promise((resolve,reject)=>{
   const t=db.transaction(['records','trash','recordIndex','meta'],'readwrite'),records=t.objectStore('records'),trash=t.objectStore('trash'),index=t.objectStore('recordIndex');
   const pendingChanges=[];let completed=0;
   for(const id of batch){
    const request=records.get(id);
    request.onsuccess=()=>{
     const record=request.result;
     if(record){
      record.deletedAt=new Date().toISOString();
      trash.put(record);records.delete(id);index.delete(id);
      pendingChanges.push(makeCloudChange(record,'trash'));moved++;
     }
     completed++;
     if(completed===batch.length)queueCloudChangesInTransaction(t,pendingChanges);
    };
   }
   t.oncomplete=resolve;t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error||new Error('ゴミ箱への移動に失敗しました'));
  });
  onProgress({stage:'記録をゴミ箱へ移動中',done:moved,total,percent:total?30+Math.round(moved/total*70):100});
  await new Promise(resolve=>setTimeout(resolve,0));
 }
 const ratio=(usage+size)/limit;
 if(ratio>=.9)window.dispatchEvent(new CustomEvent('trash-capacity-warning',{detail:90}));
 else if(ratio>=.8)window.dispatchEvent(new CustomEvent('trash-capacity-warning',{detail:80}));
 onProgress({stage:'完了',done:moved,total,percent:100});
 return {moved,blocked:false,usage:usage+size,limit};
}

export async function restoreTrash(id){const db=await openDB();return new Promise((resolve,reject)=>{const t=db.transaction(['records','trash','recordIndex','meta'],'readwrite'),records=t.objectStore('records'),trash=t.objectStore('trash'),ix=t.objectStore('recordIndex');let result={restored:false,missing:true};const item=trash.get(id);item.onsuccess=()=>{const record=item.result;if(!record)return;const existing=records.get(id);existing.onsuccess=()=>{if(existing.result){result={restored:false,duplicate:true};return;}delete record.deletedAt;queueCloudChangesInTransaction(t,[makeCloudChange(record,'restore')]);records.add(record);ix.put({id:record.id,type:record.type,summary:record.summary,playedAt:record.playedAt,searchText:record.searchText||'',hash:record.hash,rawBytes:(record.raw?.length||0)*2});trash.delete(id);result={restored:true};};};t.oncomplete=()=>resolve(result);t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error||new Error('trash restore aborted'));});}
export async function deleteTrash(id){const database=await openDB();return new Promise((resolve,reject)=>{const t=database.transaction(['trash','meta'],'readwrite'),trash=t.objectStore('trash'),request=trash.get(id);request.onsuccess=()=>{const record=request.result;if(!record)return;queueCloudChangesInTransaction(t,[makeCloudChange(record,'purge')]);trash.delete(id);};t.oncomplete=()=>resolve(true);t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error||new Error('完全削除に失敗しました'));});}
export async function allHashes(storeName='records'){const db=await openDB();return new Promise((resolve,reject)=>{const out=new Set(),s=db.transaction(storeName).objectStore(storeName),source=s.indexNames.contains('hash')?s.index('hash'):s,r=source.openKeyCursor();r.onsuccess=()=>{const c=r.result;if(!c)return;if(storeName==='records')out.add(c.key);else{const v=s.get(c.primaryKey);v.onsuccess=()=>{if(v.result?.hash)out.add(v.result.hash);};}c.continue();};r.onerror=()=>reject(r.error);const t=r.transaction;t.oncomplete=()=>resolve(out);t.onerror=()=>reject(t.error);});}
export async function getStagingInfo(batchId){const db=await openDB();return new Promise((resolve,reject)=>{const out={hashes:new Set(),count:0,bytes:0,byZip:{}},t=db.transaction('staging'),r=t.objectStore('staging').openCursor();r.onsuccess=()=>{const c=r.result;if(!c)return;const v=c.value;if(v.batchId===batchId){out.hashes.add(v.hash);out.count++;out.bytes+=v.raw?.length*2||0;const name=v.sourceZipKey||v.sourceZip||'不明';const stats=out.byZip[name]||(out.byZip[name]={battle:0,salmon:0,other:0});if(v.type==='battle')stats.battle++;else if(v.type==='salmon')stats.salmon++;else stats.other++;}c.continue();};t.oncomplete=()=>resolve(out);t.onerror=()=>reject(t.error);});}
export async function countByIndex(storeName,indexName,value){const db=await openDB();return new Promise((resolve,reject)=>{const r=db.transaction(storeName).objectStore(storeName).index(indexName).count(IDBKeyRange.only(value));r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}

export async function requestPersistentStorage(){if(!navigator.storage?.persist)return false;try{return await navigator.storage.persist();}catch{return false;}}

export async function expireImport(batchId,expiredRecord){const database=await openDB();return new Promise((resolve,reject)=>{const t=database.transaction(['staging','imports','importProgress'],'readwrite'),staging=t.objectStore('staging'),imports=t.objectStore('imports'),progress=t.objectStore('importProgress'),cursor=staging.openCursor();cursor.onsuccess=()=>{const c=cursor.result;if(!c){imports.put(expiredRecord);progress.delete(batchId);return;}if(c.value.batchId===batchId)c.delete();c.continue();};t.oncomplete=()=>resolve(true);t.onerror=()=>reject(t.error||new Error('期限切れ一時データの削除に失敗しました'));t.onabort=()=>reject(t.error||new Error('期限切れ一時データの削除が中断されました'));});}

export async function discardImport(batchId){const database=await openDB();return new Promise((resolve,reject)=>{const t=database.transaction(['staging','imports','importProgress'],'readwrite'),staging=t.objectStore('staging'),imports=t.objectStore('imports'),progress=t.objectStore('importProgress'),cursor=staging.openCursor();cursor.onsuccess=()=>{const c=cursor.result;if(!c){imports.delete(batchId);progress.delete(batchId);return;}if(c.value.batchId===batchId)c.delete();c.continue();};t.oncomplete=()=>resolve(true);t.onerror=()=>reject(t.error||new Error('インポート一時データの破棄に失敗しました'));t.onabort=()=>reject(t.error||new Error('インポート一時データの破棄が中断されました'));});}

export async function getRecordsPage(afterId=null,limit=100){
 const db=await openDB();
 return new Promise((resolve,reject)=>{
  const out=[],transaction=db.transaction('records'),store=transaction.objectStore('records');
  const range=afterId===null?undefined:IDBKeyRange.lowerBound(afterId,true);
  const cursor=store.openCursor(range);
  cursor.onsuccess=()=>{const item=cursor.result;if(!item||out.length>=limit)return;if(item.value.type==='battle'||item.value.type==='salmon')out.push(item.value);item.continue();};
  cursor.onerror=()=>reject(cursor.error);
  transaction.oncomplete=()=>resolve(out);
  transaction.onerror=()=>reject(transaction.error);
  transaction.onabort=()=>reject(transaction.error||new Error('記録の読み込みに失敗しました'));
 });
}

export async function getCloudRecordSummary(){
 const db=await openDB();
 return new Promise((resolve,reject)=>{
  const result={battles:0,salmon:0,total:0,sizeBytes:0};
  const transaction=db.transaction('recordIndex'),cursor=transaction.objectStore('recordIndex').openCursor();
  cursor.onsuccess=()=>{
   const item=cursor.result;if(!item)return;
   const record=item.value;
   if(record.type==='battle'||record.type==='salmon'){
    result[record.type==='battle'?'battles':'salmon']++;
    result.total++;
    result.sizeBytes+=Number(record.rawBytes)||0;
   }
   item.continue();
  };
  cursor.onerror=()=>reject(cursor.error);
  transaction.oncomplete=()=>resolve(result);
  transaction.onerror=()=>reject(transaction.error);
 });
}

export async function applyCloudRecordStates(rows){
 const database=await openDB();
 return new Promise((resolve,reject)=>{
  const transaction=database.transaction(['records','trash','recordIndex'],'readwrite');
  const records=transaction.objectStore('records'),trash=transaction.objectStore('trash'),index=transaction.objectStore('recordIndex');
  const result={added:0,trashed:0,restored:0,purged:0,skipped:0};
  for(const row of rows){
   const hash=String(row?.content_hash||'');
   if(!hash){result.skipped++;continue;}
   const activeRequest=records.get(hash),trashRequest=trash.get(hash);
   let ready=0;
   const apply=()=>{
    if(++ready!==2)return;
    const active=activeRequest.result,trashed=trashRequest.result;
    if(row.raw_json===''||row.device_key?.startsWith('tombstone:')){
     if(active||trashed)result.purged++;
     records.delete(hash);trash.delete(hash);index.delete(hash);
     return;
    }
    let record=active||trashed;
    if(!record){
     if(typeof row.raw_json!=='string'){result.skipped++;return;}
     try{
      const parsed=parseRecord(row.raw_json,row.source_path||'');
      if(parsed.type!=='battle'&&parsed.type!=='salmon'){result.skipped++;return;}
      record={id:hash,hash,type:parsed.type,summary:parsed.summary,searchText:parsed.searchText,raw:row.raw_json,sourcePath:row.source_path||'',playedAt:parsed.summary.playedAt||row.played_at||null,importedAt:new Date().toISOString()};
     }catch(error){result.skipped++;console.warn('クラウド記録を取り込めませんでした',error);return;}
    }
    record.cloudUpdatedAt=row.updated_at||record.cloudUpdatedAt||null;
    if(row.deleted_at){
     record.deletedAt=row.deleted_at;
     trash.put(record);records.delete(hash);index.delete(hash);
     if(!trashed)result.trashed++;
    }else{
     delete record.deletedAt;
     records.put(record);
     index.put({id:record.id,type:record.type,summary:record.summary,playedAt:record.playedAt,searchText:record.searchText||'',hash:record.hash,rawBytes:(record.raw?.length||0)*2});
     trash.delete(hash);
     if(trashed)result.restored++;
     else if(!active)result.added++;
    }
   };
   activeRequest.onsuccess=apply;
   trashRequest.onsuccess=apply;
  }
  transaction.oncomplete=()=>resolve(result);
  transaction.onerror=()=>reject(transaction.error);
  transaction.onabort=()=>reject(transaction.error||new Error('クラウド記録の状態反映に失敗しました'));
 });
}

export async function mergeCloudRecords(rows){
 const db=await openDB();
 return new Promise((resolve,reject)=>{
  const transaction=db.transaction(['records','recordIndex'],'readwrite');
  const records=transaction.objectStore('records'),index=transaction.objectStore('recordIndex');
  let added=0,skipped=0;
  for(const row of rows){
   const hash=String(row?.content_hash||'');
   if(!hash||typeof row.raw_json!=='string'){skipped++;continue;}
   const request=records.get(hash);
   request.onsuccess=()=>{
    if(request.result){skipped++;return;}
    try{
     const parsed=parseRecord(row.raw_json,row.source_path||'');
     if(parsed.type!=='battle'&&parsed.type!=='salmon'){skipped++;return;}
     const record={id:hash,hash,type:parsed.type,summary:parsed.summary,searchText:parsed.searchText,raw:row.raw_json,sourcePath:row.source_path||'',playedAt:parsed.summary.playedAt||row.played_at||null,importedAt:new Date().toISOString(),cloudUpdatedAt:row.updated_at||null};
     records.put(record);
     index.put({id:hash,type:record.type,summary:record.summary,playedAt:record.playedAt,searchText:record.searchText||'',hash,rawBytes:record.raw.length*2});
     added++;
    }catch(error){skipped++;console.warn('クラウド記録を取り込めませんでした',error);}
   };
   request.onerror=()=>{skipped++;};
  }
  transaction.oncomplete=()=>resolve({added,skipped});
  transaction.onerror=()=>reject(transaction.error);
  transaction.onabort=()=>reject(transaction.error||new Error('クラウド記録の保存に失敗しました'));
 });
}
