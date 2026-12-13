const pending=new Map();
export function loadVendorScript(src,isReady){
 if(isReady())return Promise.resolve();
 if(pending.has(src))return pending.get(src);
 const promise=new Promise((resolve,reject)=>{
  const selector=`script[data-vendor-src="${src}"]`;
  let script=document.querySelector(selector);
  // A failed or stale script must not be reused: it may never fire another load/error event.
  if(script&&!isReady()){script.remove();script=null;}
  if(!script){
   script=document.createElement('script');
   script.src=new URL(src,document.baseURI).href;
   script.async=true;
   script.dataset.vendorSrc=src;
  }
  const cleanup=()=>{
   script.removeEventListener('load',loaded);
   script.removeEventListener('error',failed);
  };
  const loaded=()=>{
   cleanup();
   if(isReady())resolve();
   else{
    script.remove();
    reject(new Error(`ライブラリを読み込めません：${src}`));
   }
  };
  const failed=()=>{
   cleanup();
   script.remove();
   reject(new Error(`ライブラリを読み込めません：${src}`));
  };
  script.addEventListener('load',loaded,{once:true});
  script.addEventListener('error',failed,{once:true});
  if(!script.isConnected)document.head.appendChild(script);
 });
 pending.set(src,promise);
 promise.catch(()=>pending.delete(src));
 return promise;
}
