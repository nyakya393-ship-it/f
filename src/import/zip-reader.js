import {loadVendorScript} from '../core/vendor-loader.js';
let configured=false;
export async function ensureZipSupport(){
 await loadVendorScript('./vendor/zip.min.js',()=>Boolean(globalThis.zip?.configure));
 if(configured)return;
 try{
  if(typeof DecompressionStream!=='function'||typeof CompressionStream!=='function')throw new Error('圧縮ストリーム非対応');
  new DecompressionStream('deflate-raw');
  new CompressionStream('deflate-raw');
 }catch{
  throw new Error('このブラウザはZIPの解凍・圧縮に必要な機能に対応していません。ChromeまたはSafariを最新版に更新してください。');
 }
 globalThis.zip.configure({useWebWorkers:false,useCompressionStream:true});
 configured=true;
}
export async function inspectZip(file){
 await ensureZipSupport();
 const reader=new zip.ZipReader(new zip.BlobReader(file));
 try{
  const entries=await reader.getEntries();
  const json=entries.filter(e=>!e.directory&&e.filename.toLowerCase().endsWith('.json'));
  return {reader,entries,jsonCount:json.length};
 }catch(e){await reader.close();throw e;}
}
export async function readEntry(entry){
 const bytes=await entry.getData(new zip.Uint8ArrayWriter());
 try{return new TextDecoder('utf-8',{fatal:true}).decode(bytes);}
 catch{try{return new TextDecoder('shift_jis').decode(bytes);}catch{return new TextDecoder('utf-8').decode(bytes);}}
}
