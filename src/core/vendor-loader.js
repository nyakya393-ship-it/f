const pending=new Map();
export function loadVendorScript(src,isReady){
 if(isReady())return Promise.resolve();
 if(pending.has(src))return pending.get(src);
 const promise=new Promise((resolve,reject)=>{
  const selector=`script[data-vendor-src="${src}"]`;
  let script=document.querySelector(selector);
  if(!script){script=document.createElement('script');script.src=new URL(src,document.baseURI).href;script.async=true;script.dataset.vendorSrc=src;}
  const loaded=()=>isReady()?resolve():reject(new Error(`ライブラリを読み込めません：${src}`));
  script.addEventListener('load',loaded,{once:true});
  script.addEventListener('error',()=>reject(new Error(`ライブラリを読み込めません：${src}`)),{once:true});
  if(!script.isConnected)document.head.appendChild(script);
 });
 pending.set(src,promise);
 promise.catch(()=>pending.delete(src));
 return promise;
}
