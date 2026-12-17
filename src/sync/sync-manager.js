import {get,put,all,getRecordsPage,getCloudSyncOutbox,removeCloudSyncOutbox,queueCloudSyncChange,applyCloudRecordStates} from '../database/database.js';
import {getSupabaseClient} from '../cloud/supabase-client.js';
import {syncUserSettings} from './settings-sync.js';

const PAGE_SIZE=100;
const MIGRATION_PREFIX='cloud-migration-v1:';
const SYNC_PREFIX='cloud-sync-v1:';
const DEVICE_KEY='cloud-sync-device-key-v1';

function migrationKey(userId){return MIGRATION_PREFIX+userId;}
function syncKey(userId){return SYNC_PREFIX+userId;}
export async function getLastSync(userId){
 const value=await get('meta',syncKey(userId));
 return value?.value||null;
}
function randomId(){return globalThis.crypto?.randomUUID?.()||`${Date.now()}-${Math.random().toString(36).slice(2)}`;}

async function getDeviceKey(){
 let item=await get('meta',DEVICE_KEY);
 if(item?.value)return item.value;
 const value=randomId();
 await put('meta',{key:DEVICE_KEY,value});
 return value;
}
async function remotePage(client,userId,offset,columns){
 const {data,error}=await client.from('records')
  .select(columns)
  .eq('user_id',userId)
  .order('record_id',{ascending:true})
  .range(offset,offset+PAGE_SIZE-1);
 if(error)throw error;
 return data||[];
}
async function forEachRemotePage(client,userId,columns,onPage,onProgress=()=>{}){
 let offset=0;
 while(true){
  const page=await remotePage(client,userId,offset,columns);
  if(page.length&&onPage)await onPage(page);
  offset+=page.length;
  onProgress({stage:'クラウドの記録を確認中',done:offset,total:0});
  if(page.length<PAGE_SIZE)break;
 }
}
async function pushPendingChanges(client,userId,deviceKey){
 const pending=await getCloudSyncOutbox();
 const completed=[];
 for(const change of pending){
  const {data:existing,error:lookupError}=await client.from('records')
   .select('updated_at,device_key').eq('user_id',userId).eq('content_hash',change.entityId).maybeSingle();
  if(lookupError)throw lookupError;
  if(existing?.device_key?.startsWith('tombstone:')&&change.state!=='purge'){
   completed.push(change.changeKey);
   continue;
  }
  if(existing?.updated_at){
   const remoteRevision=Date.parse(existing.updated_at)||0;
   const baseRevision=Date.parse(change.baseRevision||'')||0;
   const localChangeTime=Date.parse(change.occurredAt||'')||0;
   if((baseRevision&&existing.updated_at!==change.baseRevision)||(!baseRevision&&remoteRevision>localChangeTime)){
    completed.push(change.changeKey);
    continue;
   }
  }
  const record=change.record||{};
  const purge=change.state==='purge';
  const localRecord=purge?null:(await get('records',change.entityId))||(await get('trash',change.entityId));
  if(!purge&&typeof localRecord?.raw!=='string')throw new Error('同期する記録のJSONが見つかりません。ローカルデータを確認してください');
  const eventPayload={state:change.state,occurred_at:change.occurredAt,content_hash:change.entityId};
  const eventRow={
   user_id:userId,device_key:deviceKey,change_key:change.changeKey,
   entity_kind:'record',entity_id:change.entityId,
   operation:change.state==='restore'?'upsert':'soft_delete',
   base_revision:change.baseRevision,payload:eventPayload
  };
  const {error:eventError}=await client.from('sync_changes')
   .upsert(eventRow,{onConflict:'user_id,device_key,change_key',ignoreDuplicates:true});
  if(eventError)throw eventError;
  const row={
   user_id:userId,
   record_id:change.entityId,
   record_type:(purge?record.type:localRecord.type)==='salmon'?'salmon':'battle',
   content_hash:change.entityId,
   summary:purge?{}:(localRecord.summary||{}),
   search_text:purge?'':(localRecord.searchText||''),
   raw_json:purge?'':localRecord.raw,
   played_at:purge?null:(localRecord.playedAt||null),
   source_path:purge?null:(localRecord.sourcePath||null),
   device_key:purge?'tombstone:'+deviceKey:deviceKey,
   deleted_at:change.state==='restore'?null:change.occurredAt
  };
  const {error:recordError}=await client.from('records').upsert(row,{onConflict:'user_id,content_hash'});
  if(recordError)throw recordError;
  completed.push(change.changeKey);
 }
 await removeCloudSyncOutbox(completed);
 return {processed:completed.length};
}

async function runSyncRecords({onProgress=()=>{}}={}){
 const client=await getSupabaseClient();
 const {data:authData,error:authError}=await client.auth.getUser();
 if(authError)throw authError;
 const user=authData.user;
 if(!user)throw new Error('ログインが必要です');
 const migration=await get('meta',migrationKey(user.id));
 if(migration?.value?.state!=='completed')throw new Error('先に初回データ移行を完了してください');
 const deviceKey=await getDeviceKey();

 onProgress({stage:'削除・復元の変更を同期中',done:0,total:0});
 const remoteByHash=new Map();
 await forEachRemotePage(client,user.id,'content_hash,updated_at,deleted_at,device_key',page=>{
  for(const row of page)remoteByHash.set(String(row.content_hash),row);
 },onProgress);
 for(const record of await all('trash')){
  const hash=String(record.hash||record.id);
  const remote=remoteByHash.get(hash);
  if(!remote||(!remote.device_key?.startsWith('tombstone:')&&(!record.cloudUpdatedAt||record.cloudUpdatedAt===remote.updated_at))){
   await queueCloudSyncChange(record,'trash');
  }
 }
 const changeResult=await pushPendingChanges(client,user.id,deviceKey);

 const remoteHashes=new Set();
 await forEachRemotePage(client,user.id,'content_hash',page=>{
  for(const row of page)remoteHashes.add(String(row.content_hash));
 },onProgress);
 let uploaded=0,scanned=0,lastId=null;
 while(true){
  const page=await getRecordsPage(lastId,PAGE_SIZE);
  if(!page.length)break;
  const missing=page.filter(record=>!remoteHashes.has(String(record.hash||record.id)));
  if(missing.length){
   const payload=missing.map(record=>({
    user_id:user.id,
    record_id:String(record.hash||record.id),
    record_type:record.type,
    content_hash:String(record.hash||record.id),
    summary:record.summary||{},
    search_text:record.searchText||'',
    raw_json:record.raw||'',
    played_at:record.playedAt||null,
    source_path:record.sourcePath||null,
    device_key:deviceKey
   }));
   const {error}=await client.from('records').upsert(payload,{onConflict:'user_id,content_hash'});
   if(error)throw error;
   const {data:verified,error:verifyError}=await client.from('records').select('content_hash')
    .eq('user_id',user.id).in('content_hash',payload.map(row=>row.content_hash));
   if(verifyError)throw verifyError;
   const confirmed=new Set((verified||[]).map(row=>row.content_hash));
   if(payload.some(row=>!confirmed.has(row.content_hash)))throw new Error('アップロードした記録を確認できませんでした。もう一度同期してください');
   for(const row of payload)remoteHashes.add(row.content_hash);
   uploaded+=missing.length;
  }
  scanned+=page.length;
  lastId=page[page.length-1].id;
  onProgress({stage:'この端末の新しい記録を送信中',done:scanned,total:scanned,uploaded});
 }

 const applied={added:0,trashed:0,restored:0,purged:0,skipped:0};
 await forEachRemotePage(client,user.id,'record_id,record_type,content_hash,summary,search_text,raw_json,played_at,source_path,created_at,updated_at,deleted_at,device_key',async page=>{
  const result=await applyCloudRecordStates(page);
  for(const key of Object.keys(applied))applied[key]+=result[key]||0;
 },onProgress);
 const settingsResult=await syncUserSettings(user.id);
 const syncedAt=new Date().toISOString();
 const downloaded=applied.added;
 await put('meta',{key:syncKey(user.id),value:{
  syncedAt,uploaded,downloaded,trashed:applied.trashed,restored:applied.restored,
  purged:applied.purged,skipped:applied.skipped,changes:changeResult.processed,
  settings:settingsResult.direction
 }});
 onProgress({stage:'同期完了',done:downloaded,total:downloaded,uploaded,downloaded,trashed:applied.trashed,restored:applied.restored,purged:applied.purged,settings:settingsResult.direction});
 window.dispatchEvent(new CustomEvent('records-updated',{detail:{source:'cloud-sync',uploaded,downloaded}}));
 return {uploaded,downloaded,skipped:applied.skipped,trashed:applied.trashed,restored:applied.restored,purged:applied.purged,syncedAt,settings:settingsResult.direction};
}

export function syncRecords(options={}){
 if(activeSync)return activeSync;
 activeSync=runSyncRecords(options).finally(()=>{activeSync=null;});
 return activeSync;
}
let activeSync=null;
