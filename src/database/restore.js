import {ensureZipSupport} from '../import/zip-reader.js';
import {put,allHashes,commitStaging,clearStaging} from './database.js';
import {hashJSON} from '../import/duplicate-check.js';
import {parseRecord} from '../import/json-parser.js';


async function restoreJSONBackup(file,replace=false,options={}){
 const batchId=`restore-json-${crypto.randomUUID()}`;
 const selectedTypes=Array.isArray(options.types)&&options.types.length?new Set(options.types):null;
 const replaceAll=replace&&!selectedTypes,replaceTypes=replace&&selectedTypes?[...selectedTypes]:null;
 const known=replaceAll?new Set():await allHashes('records');
 const seen=new Set();let added=0,duplicates=0;
 try{
  let backup;
  try{backup=JSON.parse(await file.text());}catch{throw new Error('JSONバックアップを読み取れません');}
  if(backup?.app!=='Horagai Bay Viewer'||![2,3].includes(backup?.version)||!Array.isArray(backup.records))throw new Error('JSONバックアップ形式またはバージョンが正しくありません');
  for(const item of backup.records){
   if(!item||typeof item!=='object')throw new Error('JSONバックアップに不正な記録があります');
   const raw=typeof item.raw==='string'?item.raw:(backup.version===2&&item.raw&&typeof item.raw==='object'?JSON.stringify(item.raw):'');
   if(!raw)throw new Error('JSONバックアップの記録データがありません');
   const checked=await hashJSON(raw),hash=checked.hash;
   if(backup.version===3&&(typeof item.hash!=='string'||item.hash!==hash))throw new Error('JSONバックアップのハッシュ検証に失敗しました');
   if(seen.has(hash))throw new Error('JSONバックアップ内に重複した記録があります');
   const parsed=parseRecord(checked.data,item.sourcePath||'');
   if(item.type&&item.type!==parsed.type)throw new Error('JSONバックアップの記録種類が一致しません');
   seen.add(hash);
   if(selectedTypes&&!selectedTypes.has(parsed.type))continue;
   if(!replaceTypes&&known.has(hash)){duplicates++;continue;}
   await put('staging',{
    id:`${batchId}:${hash}`,hash,batchId,type:parsed.type,summary:parsed.summary,
    searchText:parsed.searchText,raw,sourcePath:item.sourcePath||'json-backup.json',
    sourceZip:file.name||'JSONバックアップ',sourceZipKey:`json:${file.name||'backup'}`,
    playedAt:item.playedAt??parsed.summary.playedAt??null,importedAt:new Date().toISOString()
   });
   known.add(hash);added++;
  }
  if(!added&&!replaceAll&&!replaceTypes){await clearStaging(batchId);return {added:0,duplicates};}
  await commitStaging(batchId,replaceAll,null,added,()=>false,replaceTypes);
  return {added,duplicates};
 }catch(error){
  await clearStaging(batchId);
  throw error;
 }
}
export async function restoreBackup(file,replace=false,options={}){
 if(file?.name?.toLowerCase().endsWith('.json')||file?.type==='application/json')return restoreJSONBackup(file,replace,options);
 await ensureZipSupport();
 const batchId=`restore-${crypto.randomUUID()}`;
 const selectedTypes=Array.isArray(options.types)&&options.types.length?new Set(options.types):null;const replaceAll=replace&&!selectedTypes;const replaceTypes=replace&&selectedTypes?[...selectedTypes]:null;const known=replaceAll?new Set():await allHashes('records');
 const seen=new Set();
 let added=0,duplicates=0;
 const reader=new zip.ZipReader(new zip.BlobReader(file));
 try{
  const entries=await reader.getEntries();
  const manifestEntry=entries.find(e=>!e.directory&&e.filename==='manifest.json');
  if(!manifestEntry)throw new Error('manifest.jsonがありません');
  const manifestRaw=await manifestEntry.getData(new zip.TextWriter());
  let manifest;
  try{manifest=JSON.parse(manifestRaw);}catch{throw new Error('manifest.jsonを読み取れません');}
  if(manifest?.app!=='Horagai Bay Viewer'||manifest?.version!==1)throw new Error('バックアップ形式またはバージョンが正しくありません');
  if(!Number.isSafeInteger(manifest.count)||manifest.count<0||!Array.isArray(manifest.records)||manifest.records.length!==manifest.count)throw new Error('バックアップの件数情報が正しくありません');

  const recordEntries=entries.filter(e=>!e.directory&&e.filename.toLowerCase().endsWith('.json')&&e!==manifestEntry);
  if(recordEntries.length!==manifest.count)throw new Error(`バックアップの件数が一致しません（記録情報 ${manifest.count}件 / JSON ${recordEntries.length}件）`);
  const manifestByHash=new Map();
  for(const item of manifest.records){
   if(!item||typeof item.hash!=='string'||!item.hash||manifestByHash.has(item.hash))throw new Error('バックアップの記録一覧に不正または重複したハッシュがあります');
   manifestByHash.set(item.hash,item);
  }

  for(const entry of recordEntries){
   const raw=await entry.getData(new zip.TextWriter());
   const {hash}=await hashJSON(raw);
   const metadata=manifestByHash.get(hash);
   if(!metadata)throw new Error(`バックアップの検証に失敗しました：${entry.filename}`);
   if(seen.has(hash))throw new Error(`バックアップ内に重複した記録があります：${entry.filename}`);
   const parsed=parseRecord(raw,entry.filename);
   if(metadata.type!==parsed.type)throw new Error(`記録種類が一致しません：${entry.filename}`);
   seen.add(hash);
   if(selectedTypes&&!selectedTypes.has(parsed.type))continue;
   if(!replaceTypes&&known.has(hash)){duplicates++;continue;}
   await put('staging',{
    id:`${batchId}:${hash}`,hash,batchId,type:parsed.type,summary:parsed.summary,
    searchText:parsed.searchText,raw,
    sourcePath:metadata.sourcePath||entry.filename,
    sourceZip:metadata.sourceZip||file.name||'バックアップ',
    playedAt:metadata.playedAt??parsed.summary.playedAt??null,
    importedAt:new Date().toISOString()
   });
   known.add(hash);
   added++;
  }
  if(seen.size!==manifest.count||seen.size!==manifestByHash.size)throw new Error('バックアップの記録件数が一致しません');
  if(!added&&!replaceAll&&!replaceTypes){await clearStaging(batchId);return {added:0,duplicates};}
  await commitStaging(batchId,replaceAll,null,added,()=>false,replaceTypes);
  return {added,duplicates};
 }catch(e){
  await clearStaging(batchId);
  throw e;
 }finally{
  await reader.close();
 }
}
