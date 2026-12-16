import {inspectZip,readEntry} from './zip-reader.js';
import {parseRecord} from './json-parser.js';
import {hashJSON} from './duplicate-check.js';
import {all,allHashes,getStagingInfo,put,commitStaging,expireImport,discardImport} from '../database/database.js';
import {toast} from '../ui/toast.js';

let running=false,cancelRequested=false,lastItems=[],lastErrors=[];
let progress={active:false,percent:0,stage:'待機中',done:0,total:0,saved:0,duplicates:0,errors:0,errorItems:[],zipResults:[],file:''};
const emit=()=>window.dispatchEvent(new CustomEvent('import-progress',{detail:{...progress}}));
const zipResult=(name,index)=>({name,index,battles:0,salmon:0,other:0,duplicates:0,errors:0});
const TEMP_LIMIT_MESSAGE='ZIP・展開済みJSON・進捗情報の合計が一時保存容量の上限4GBに達しました';
const tempLimitError=()=>Object.assign(new Error(TEMP_LIMIT_MESSAGE),{code:'IMPORT_TEMP_LIMIT'});

export function getProgress(){return {...progress};}
export function cancelImport(){if(!running||cancelRequested)return;cancelRequested=true;progress.stage='キャンセル処理中';emit();}
export async function retryFailedFiles(){
 const retryable=lastErrors.filter(item=>item.retryable===true);
 if(!retryable.length||!lastItems.length)return toast('再試行できるエラーはありません');
 return runImport(lastItems,{retryPaths:retryable});
}
export async function previewFiles(files){
 const sorted=[...files].sort((a,b)=>{
  const x=a.lastModified||0,y=b.lastModified||0;
  if(x&&y&&x!==y)return x-y;
  if(!x&&!y)return a.name.localeCompare(b.name,'ja');
  if(!x)return 1;if(!y)return -1;
  return a.name.localeCompare(b.name,'ja');
 });
 const out=[];
 for(let index=0;index<sorted.length;index++){const file=sorted[index],z=await inspectZip(file);out.push({file,name:file.name,count:z.jsonCount,index});await z.reader.close();}
 return out;
}
export async function findInterruptedImports(){
 const records=await all('imports'),savedProgress=await all('importProgress');
 const progressMap=new Map(savedProgress.map(x=>[x.id,x])),now=Date.now(),valid=[];
 for(const record of records){
  if(record.status!=='in-progress')continue;
  const saved=progressMap.get(record.id);
  if(now-((saved?.updatedAt)||record.updatedAt||record.createdAt||0)>=30*86400000){
   const expiredBytes=(record.files||[]).reduce((sum,file)=>sum+(Number(file.size)||Number(file.blob?.size)||0),0)+(Number((await getStagingInfo(record.id)).bytes)||0);
   const expired={
    id:record.id,status:'expired',createdAt:record.createdAt||null,
    expiredAt:new Date(now).toISOString(),zipNames:(record.files||[]).map(file=>file.name),
    expiredBytes,deletedTemporaryData:true
   };
   await expireImport(record.id,expired);
   window.dispatchEvent(new CustomEvent('import-temp-expired',{detail:expired}));
   continue;
  }
  record.savedProgress=saved?.progress||record.progress;valid.push(record);
 }
 return valid;
}

export async function runImport(items,options={}){
 if(running)throw new Error('インポート中です');
 running=true;cancelRequested=false;
 const batchId=options.batchId||crypto.randomUUID();
 let processed=new Set(),processedHashes=new Map(),seenStagedHashes=new Set(),zipStats=new Map(),progressWrites=0;
 const retryPaths=options.retryPaths||null;
 const persist=async()=>put('importProgress',{id:batchId,progress:{...progress,processed:[...processed],processedHashes:Object.fromEntries(processedHashes),zipResults:[...zipStats.values()]},updatedAt:Date.now()});
 const updateCounters=()=>{
  progress.zipResults=[...zipStats.values()];
  progress.percent=progress.total?Math.min(100,Math.round(progress.done/progress.total*100)):100;
  emit();
 };
 const markProcessed=async(key,hash=null)=>{
  processed.add(key);if(hash)processedHashes.set(key,hash);progress.done++;
  progressWrites++;
  if(progressWrites>=25){progressWrites=0;updateCounters();await persist();}
  else if(progressWrites%5===0)updateCounters();
 };
 try{
  const stageInfo=await getStagingInfo(batchId);
  const stagedHashes=stageInfo.hashes,preexistingStagedHashes=new Set(stageInfo.hashes),known=await allHashes('records');
  for(const hash of stagedHashes)known.add(hash);
  const zipBytes=items.reduce((sum,item)=>sum+(item.file?.size||0),0);
  const progressBytes=items.reduce((sum,item)=>sum+Math.max(0,Number(item.count)||0)*512,0);
  let tempBytes=zipBytes+stageInfo.bytes+progressBytes;
  const tempLimit=4*1024**3;
  if(tempBytes>tempLimit)throw tempLimitError();

  const previous=retryPaths?null:options.savedProgress;
  const retryableErrors=(previous?.errorItems||[]).filter(item=>item.retryable===true);
  processed=new Set(previous?.processed||[]);const retryableCompletedCount=retryableErrors.filter(item=>{const itemIndex=Number.isInteger(item.zipIndex)?item.zipIndex:items.findIndex(zip=>zip.name===item.zip);return itemIndex>=0&&processed.has(JSON.stringify([itemIndex,item.zip,item.path]));}).length;for(const item of retryableErrors){const itemIndex=Number.isInteger(item.zipIndex)?item.zipIndex:items.findIndex(zip=>zip.name===item.zip);if(itemIndex>=0)processed.delete(JSON.stringify([itemIndex,item.zip,item.path]));}
  processedHashes=new Map(Object.entries(previous?.processedHashes||{}));seenStagedHashes=new Set(processedHashes.values());
  const savedByZip=new Map(Object.entries(stageInfo.byZip||{}));
  for(let itemIndex=0;itemIndex<items.length;itemIndex++){
   const item=items[itemIndex],zipIndex=Number.isInteger(item.index)?item.index:itemIndex,zipKey=`${zipIndex}:${item.name}`;
   const saved=savedByZip.get(zipKey)||savedByZip.get(item.name)||{};
   const old=(previous?.zipResults||[]).find(x=>x.index===zipIndex)||((previous?.zipResults||[]).filter(x=>x.name===item.name).length===1?(previous?.zipResults||[]).find(x=>x.name===item.name):null)||{};
   zipStats.set(zipIndex,{...zipResult(item.name,zipIndex),battles:Number(saved.battle)||0,salmon:Number(saved.salmon)||0,other:Number(saved.other)||0,duplicates:Number(old.duplicates)||0,errors:Math.max(0,(Number(old.errors)||0)-retryableErrors.filter(error=>error.zipIndex===zipIndex||(!Number.isInteger(error.zipIndex)&&error.zip===item.name)).length)});
  }
  progress={
   active:true,percent:0,stage:retryPaths?'エラーファイルを再試行中':'準備中',
   done:retryPaths?0:Math.max(0,(Number(previous?.done)||0)-retryableCompletedCount),
   total:retryPaths?retryPaths.length:items.reduce((sum,item)=>sum+(item.count||0),0),
   saved:retryPaths?0:stageInfo.count,
   duplicates:retryPaths?0:Number(previous?.duplicates)||0,
   errors:retryPaths?0:Math.max(0,(Number(previous?.errors)||0)-retryableErrors.length),
   errorItems:retryPaths?[]:[...(previous?.errorItems||[])].filter(item=>!item.retryable),zipResults:[...zipStats.values()],file:''
  };
  progress.percent=progress.total?Math.min(100,Math.round(progress.done/progress.total*100)):0;lastItems=items;emit();
  await put('imports',{id:batchId,status:'in-progress',createdAt:options.createdAt||Date.now(),updatedAt:Date.now(),files:items.map((item,index)=>({name:item.name,index:Number.isInteger(item.index)?item.index:index,size:item.file.size,lastModified:item.file.lastModified||0,count:item.count,blob:item.file})),progress:{...progress}});
  await persist();

  for(let itemIndex=0;itemIndex<items.length;itemIndex++){
   const item=items[itemIndex],zipIndex=Number.isInteger(item.index)?item.index:itemIndex,stats=zipStats.get(zipIndex)||zipResult(item.name,zipIndex);
   if(cancelRequested)throw new DOMException('キャンセルされました','AbortError');
   progress.file=item.name;progress.stage='ZIPを展開中';emit();
   const {reader,entries}=await inspectZip(item.file);
   try{
    for(const entry of entries){
     if(entry.directory||!entry.filename.toLowerCase().endsWith('.json'))continue;
     if(retryPaths&&!retryPaths.some(x=>(Number.isInteger(x.zipIndex)?x.zipIndex===zipIndex:x.zip===item.name)&&x.path===entry.filename))continue;
     const processedKey=JSON.stringify([zipIndex,item.name,entry.filename]);
     if(processed.has(processedKey)){const priorHash=processedHashes.get(processedKey);if(priorHash)seenStagedHashes.add(priorHash);continue;}
     if(cancelRequested)throw new DOMException('キャンセルされました','AbortError');
     const declaredSize=Number(entry.uncompressedSize);
     if(Number.isFinite(declaredSize)&&declaredSize>=0&&tempBytes+declaredSize*2>tempLimit)throw tempLimitError();
     progress.stage='JSONを読み込み中';
     let raw,hash;
     try{raw=await readEntry(entry);}
     catch(error){progress.errors++;stats.errors++;progress.errorItems.push({zip:item.name,zipIndex,path:entry.filename,reason:error.message||'JSONを読み込めません',retryable:true});continue;}
     if(tempBytes+raw.length*2>tempLimit)throw tempLimitError();
     let parsedData;
     try{const checked=await hashJSON(raw);hash=checked.hash;parsedData=checked.data;}
     catch(error){progress.errors++;stats.errors++;const malformed=error instanceof SyntaxError;progress.errorItems.push({zip:item.name,zipIndex,path:entry.filename,reason:malformed?'JSONの構文が正しくありません':error.message||'JSONの確認に失敗しました',retryable:!malformed});if(malformed)await markProcessed(JSON.stringify([zipIndex,item.name,entry.filename]));continue;}
     if(preexistingStagedHashes.has(hash)&&!seenStagedHashes.has(hash)){
      // A staged record from before the last checkpoint is already represented.
      seenStagedHashes.add(hash);
     }else if(known.has(hash)){
      progress.duplicates++;stats.duplicates++;
     }else if(stagedHashes.has(hash)){
      progress.duplicates++;stats.duplicates++;
     }else{
      tempBytes+=raw.length*2;
      if(tempBytes>tempLimit)throw tempLimitError();
      let parsed;
      try{parsed=parseRecord(parsedData,entry.filename);}
      catch(error){progress.errors++;stats.errors++;progress.errorItems.push({zip:item.name,zipIndex,path:entry.filename,reason:error.message||'JSON解析に失敗',retryable:false});await markProcessed(processedKey,hash);continue;}
      const record={id:hash,hash,type:parsed.type,summary:parsed.summary,searchText:parsed.searchText,raw,sourcePath:entry.filename,sourceZip:item.name,sourceZipKey:`${zipIndex}:${item.name}`,playedAt:parsed.summary.playedAt||null,importedAt:new Date().toISOString(),batchId};
      try{await put('staging',record);}
      catch(storageError){storageError.storageFailure=true;throw storageError;}
      known.add(hash);stagedHashes.add(hash);seenStagedHashes.add(hash);progress.saved++;
      if(parsed.type==='battle')stats.battles++;else if(parsed.type==='salmon')stats.salmon++;else stats.other++;
     }
     await markProcessed(processedKey,hash);
    }
   }finally{await reader.close();}
  }
  if(cancelRequested)throw new DOMException('キャンセルされました','AbortError');
  progress.stage='正式データへ保存中';emit();
  if(cancelRequested)throw new DOMException('キャンセルされました','AbortError');
  const history={id:batchId,status:'completed',completedAt:new Date().toISOString(),zipNames:items.map(item=>item.name),saved:progress.saved,duplicates:progress.duplicates,errors:progress.errors,errorItems:progress.errorItems,zipResults:[...zipStats.values()]};
  const moved=await commitStaging(batchId,false,history,progress.saved,()=>cancelRequested);
  progress.saved=moved;progress.percent=100;progress.stage='完了';progress.active=false;
  lastErrors=[...progress.errorItems];
  emit();toast(`インポート完了：${moved}件追加、${progress.duplicates}件重複、${progress.errors}件エラー`);
  window.dispatchEvent(new CustomEvent('records-updated',{detail:{source:'import',saved:moved,battles:progress.zipResults.reduce((n,x)=>n+x.battles,0),salmon:progress.zipResults.reduce((n,x)=>n+x.salmon,0)}}));
  return {...progress};
 }catch(error){
  try{await discardImport(batchId);}catch{}
  progress.active=false;progress.stage=error.name==='AbortError'?'キャンセル':'中止';emit();
  if(error.name!=='AbortError'){const message=error.name==='QuotaExceededError'?'端末の保存容量が不足しています。空き容量を確保してから再試行してください。':error.code==='IMPORT_TEMP_LIMIT'?TEMP_LIMIT_MESSAGE:error.message;toast(`インポートを中止しました：${message}`);}else toast('インポートをキャンセルしました');
  throw error;
 }finally{running=false;}
}
