import {countByIndex,getRecordsPage,get,put} from '../database/database.js';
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
 const [battles,salmon]=await Promise.all([
  countByIndex('records','type','battle'),
  countByIndex('records','type','salmon')
 ]);
 return {battles,salmon,total:battles+salmon};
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
  return {uploaded:0,total:0};
 }
 let saved=await get('meta',key);
 let status=saved?.value;
 if(status?.state==='completed')return {uploaded:status.uploaded,total:status.total,alreadyCompleted:true};
 if(!status||status.total!==summary.total||status.reason==='local-data-changed'){
  status={state:'uploading',total:summary.total,uploaded:0,lastId:null,startedAt:new Date().toISOString()};
  await put('meta',{key,value:status});
 }
 const {count:remoteCount,error:countError}=await client.from('records')
  .select('id',{count:'exact',head:true}).eq('user_id',user.id);
 if(countError)throw countError;
 if((remoteCount||0)>0&&status.uploaded===0){
  throw new Error('クラウドに既存データがあります。安全確認のため初回移行を停止しました。既存データとの照合が必要です。');
 }
 let uploaded=status.uploaded||0,lastId=status.lastId||null;
 onProgress({stage:'クラウドへアップロード中',done:uploaded,total:summary.total});
 try{
  while(true){
   const page=await getRecordsPage(lastId,PAGE_SIZE);
   if(!page.length)break;
   const rows=page.map(record=>({
    user_id:user.id,
    record_id:String(record.id)+':'+String(record.hash||record.id),
    record_type:record.type,
    content_hash:String(record.hash||record.id),
    summary:record.summary||{},
    search_text:record.searchText||'',
    raw_json:record.raw||'',
    played_at:record.playedAt||null,
    source_path:record.sourcePath||null,
    device_key:'initial-migration'
   }));
   const {error}=await client.from('records').upsert(rows,{onConflict:'user_id,record_id'});
   if(error)throw error;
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
  return {uploaded,total:summary.total,verifiedCount};
 }catch(error){
  const latest=await get('meta',key);
  if(latest?.value?.state!=='completed'){
   await put('meta',{key,value:{...status,state:'paused',uploaded,lastId,error:error.message,updatedAt:new Date().toISOString()}});
  }
  throw error;
 }
}
