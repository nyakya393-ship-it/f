import {ensureZipSupport} from '../import/zip-reader.js';
import {loadRecords,loadRecord} from './storage.js';
import {hashJSON} from '../import/duplicate-check.js';
import {parseRecord} from '../import/json-parser.js';

export async function createBackup(options={}){
 await ensureZipSupport();
 const refs=await loadRecords(options.type||null);
 const ids=new Set();
 const hashes=new Set();
 const records=[];
 for(const ref of refs){
  if(!ref.id||!ref.hash||ids.has(ref.id)||hashes.has(ref.hash))throw new Error('保存データの一覧に不正または重複した記録があります。バックアップを中止しました');
  ids.add(ref.id);
  hashes.add(ref.hash);
 }
 const writer=new zip.ZipWriter(new zip.BlobWriter('application/zip'));
 try{
  for(const ref of refs){
   const record=await loadRecord(ref.id);
   if(!record||typeof record.raw!=='string'||!record.raw)throw new Error(`記録を読み出せません：${ref.id}`);
   const {hash}=await hashJSON(record.raw);
   if(hash!==ref.hash||hash!==record.hash)throw new Error(`記録のハッシュが一致しません：${ref.id}`);
   const parsed=parseRecord(record.raw,record.sourcePath||'');
   if(parsed.type!==record.type||parsed.type!==ref.type)throw new Error(`記録の種類が一致しません：${ref.id}`);
   records.push({id:ref.id,type:record.type,playedAt:record.playedAt??null,sourcePath:record.sourcePath||null,sourceZip:record.sourceZip||null,hash});
   const folder=record.type==='battle'?'battles':record.type==='salmon'?'salmon':'original';
   await writer.add(`${folder}/${hash}.json`,new zip.TextReader(record.raw));
  }
  if(records.length!==refs.length)throw new Error('バックアップ対象の件数が一致しません');
  const manifest={app:'Horagai Bay Viewer',version:1,createdAt:new Date().toISOString(),scope:options.type||'all',count:records.length,records};
  await writer.add('manifest.json',new zip.TextReader(JSON.stringify(manifest,null,2)));
  return await writer.close();
 }catch(error){
  try{await writer.close();}catch{}
  throw error;
 }
}
