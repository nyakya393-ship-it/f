import {get,put,getRecordsPage,mergeCloudRecords} from '../database/database.js';
import {getSupabaseClient} from '../cloud/supabase-client.js';
import {syncUserSettings} from './settings-sync.js';

const PAGE_SIZE=100;
const MIGRATION_PREFIX='cloud-migration-v1:';
const SYNC_PREFIX='cloud-sync-v1:';

function migrationKey(userId){return MIGRATION_PREFIX+userId;}
function syncKey(userId){return SYNC_PREFIX+userId;}

async function remotePage(client,userId,offset,columns){
 const {data,error}=await client.from('records').select(columns)
  .eq('user_id',userId).is('deleted_at',null)
  .order('record_id',{ascending:true}).range(offset,offset+PAGE_SIZE-1);
 if(error)throw error;
 return data||[];
}

export async function getLastSync(userId){
 const value=await get('meta',syncKey(userId));
 return value?.value||null;
}

let activeSync=null;
async function runSyncRecords({onProgress=()=>{}}={}){
 const client=await getSupabaseClient();
 const {data:authData,error:authError}=await client.auth.getUser();
 if(authError)throw authError;
 const user=authData.user;
 if(!user)throw new Error('ログインが必要です');
 const migration=await get('meta',migrationKey(user.id));
 if(migration?.value?.state!=='completed')throw new Error('先に初回データ移行を完了してください');
 let remoteHashes=new Set(),offset=0;
 onProgress({stage:'クラウドの記録を確認中',done:0,total:0});
 while(true){
  const rows=await remotePage(client,user.id,offset,'content_hash');
  for(const row of rows)remoteHashes.add(row.content_hash);
  offset+=rows.length;
  if(rows.length<PAGE_SIZE)break;
  onProgress({stage:'クラウドの記録を確認中',done:offset,total:0});
 }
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
    device_key:'manual-sync'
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
 let downloaded=0,skipped=0;
 offset=0;
 while(true){
  const rows=await remotePage(client,user.id,offset,'content_hash,record_type,raw_json,played_at,source_path,updated_at');
  if(!rows.length)break;
  const result=await mergeCloudRecords(rows);
  downloaded+=result.added;skipped+=result.skipped;
  offset+=rows.length;
  onProgress({stage:'ほかの端末の記録を取り込み中',done:offset,total:offset,downloaded});
  if(rows.length<PAGE_SIZE)break;
 }
 const settingsResult=await syncUserSettings(user.id);
 const syncedAt=new Date().toISOString();
 await put('meta',{key:syncKey(user.id),value:{syncedAt,uploaded,downloaded,skipped,settings:settingsResult.direction}});
 onProgress({stage:'同期完了',done:downloaded,total:downloaded,uploaded,downloaded,settings:settingsResult.direction});
 window.dispatchEvent(new CustomEvent('records-updated',{detail:{source:'cloud-sync',uploaded,downloaded}}));
 return {uploaded,downloaded,skipped,syncedAt,settings:settingsResult.direction};
}

export function syncRecords(options={}){
 if(activeSync)return activeSync;
 activeSync=runSyncRecords(options).finally(()=>{activeSync=null;});
 return activeSync;
}
