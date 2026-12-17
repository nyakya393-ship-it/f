import {getCloudRecordSummary,getRecordsPage,get,put} from '../database/database.js';
import {getSupabaseClient} from '../cloud/supabase-client.js';

const PAGE_SIZE=100;
const META_PREFIX='cloud-migration-v1:';

async function getUserId(){
 const client=await getSupabaseClient();
 const {data,error}=await client.auth.getUser();
 if(error)throw error;
 if(!data.user)throw new Error('ログインが必要です');
 return {client,user:data.user};
}
function metaKey(userId){return META_PREFIX+userId;}

export async function getLocalMigrationSummary(){
 return getCloudRecordSummary();
}

export async function getMigrationStatus(){
 const {user}=await getUserId();
 const status=await get('meta',metaKey(user.id));
 return {userId:user.id,status:status?.value||null};
}

export async function migrateLocalRecords({onProgress=()=>{},confirm=false}={}){
 if(!confirm)throw new Error('ローカルデータの移行を確認してください');
 const {client,user}=await getUserId();
 const key=metaKey(user.id);
 const summary=await getLocalMigrationSummary();
 if(!summary.total){
  await put('meta',{key,value:{state:'completed',total:0,uploaded:0,completedAt:new Date().toISOString()}});
  window.dispatchEvent(new CustomEvent('cloud-migration-completed',{detail:{uploaded:0,total:0}}));
  return {uploaded:0,total:0};
 }
 let saved=await get('meta',key);
 let status=saved?.value;
 if(status?.state==='completed')return {uploaded:status.uploaded,total:status.total,alreadyCompleted:true};
 if(!status||status.total!==summary.total||status.reason==='local-data-changed'){
  status={state:'uploading',total:summary.total,uploaded:0,lastId:null,startedAt:new Date().toISOString()};
  await put('meta',{key,value:status});
 }
 let uploaded=status.uploaded||0,lastId=status.lastId||null;
 onProgress({stage:'クラウドへアップロード中',done:uploaded,total:summary.total});
 try{
  while(true){
   const page=await getRecordsPage(lastId,PAGE_SIZE);
   if(!page.length)break;
   const rows=page.map(record=>({
    user_id:user.id,
    record_id:String(record.hash||record.id),
    record_type:record.type,
    content_hash:String(record.hash||record.id),
    summary:record.summary||{},
    search_text:record.searchText||'',
    raw_json:record.raw||'',
    played_at:record.playedAt||null,
    source_path:record.sourcePath||null,
    device_key:'initial-migration'
   }));
   const {data:existingRows,error:existingError}=await client.from('records').select('content_hash').eq('user_id',user.id).in('content_hash',rows.map(row=>row.content_hash));
   if(existingError)throw existingError;
   const existingHashes=new Set((existingRows||[]).map(row=>row.content_hash));
   const missingRows=rows.filter(row=>!existingHashes.has(row.content_hash));
   if(missingRows.length){
    const {error}=await client.from('records').upsert(missingRows,{onConflict:'user_id,content_hash'});
    if(error)throw error;
   }
   const {data:verifiedRows,error:verifyBatchError}=await client.from('records').select('content_hash').eq('user_id',user.id).in('content_hash',rows.map(row=>row.content_hash));
   if(verifyBatchError)throw verifyBatchError;
   const verifiedHashes=new Set((verifiedRows||[]).map(row=>row.content_hash));
   if(rows.some(row=>!verifiedHashes.has(row.content_hash)))throw new Error('アップロードした記録のハッシュ確認に失敗しました。再開して再確認できます。');
   uploaded+=page.length;
   lastId=page[page.length-1].id;
   status={...status,state:'uploading',uploaded,lastId,updatedAt:new Date().toISOString()};
   await put('meta',{key,value:status});
   onProgress({stage:'クラウドへアップロード中',done:uploaded,total:summary.total});
  }
  const finalSummary=await getLocalMigrationSummary();
  if(finalSummary.total!==summary.total){
   status={...status,state:'paused',uploaded,lastId,reason:'local-data-changed'};
   await put('meta',{key,value:status});
   throw new Error('移行中にローカル記録が増減しました。安全のため一時停止しました。再開すると先頭から照合し直します。');
  }
  const {count:verifiedCount,error:verifyError}=await client.from('records')
   .select('id',{count:'exact',head:true}).eq('user_id',user.id);
  if(verifyError)throw verifyError;
  if((verifiedCount||0)<summary.total)throw new Error('アップロード後の件数確認に失敗しました。ローカルデータはそのまま残っています。');
  status={state:'completed',total:summary.total,uploaded,verifiedCount,completedAt:new Date().toISOString()};
  await put('meta',{key,value:status});
  onProgress({stage:'移行完了',done:summary.total,total:summary.total});
  window.dispatchEvent(new CustomEvent('cloud-migration-completed',{detail:{uploaded,total:summary.total}}));
  return {uploaded,total:summary.total,verifiedCount};
 }catch(error){
  const latest=await get('meta',key);
  if(latest?.value?.state!=='completed'){
   await put('meta',{key,value:{...status,state:'paused',uploaded,lastId,error:error.message,updatedAt:new Date().toISOString()}});
  }
  throw error;
 }
}
