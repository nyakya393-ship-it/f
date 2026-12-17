import {getCachedImage,cacheImage} from './image-cache.js';
const urls=new Map(),pendingURLs=new Map(),queue=[];let queueHead=0,active=0;

export async function loadImageAsset(url){
 if(!url)return '';
 if(urls.has(url))return urls.get(url);
 if(pendingURLs.has(url))return pendingURLs.get(url);
 const task=(async()=>{
  const cached=await getCachedImage(url);
  if(cached?.blob){const object=URL.createObjectURL(cached.blob);urls.set(url,object);return object;}
  const response=await fetch(url,{mode:'cors'});
  if(!response.ok)throw new Error(`image fetch failed: ${response.status}`);
  const blob=await response.blob();
  await cacheImage(url,blob);
  const object=URL.createObjectURL(blob);urls.set(url,object);return object;
 })();
 pendingURLs.set(url,task);
 try{return await task;}finally{pendingURLs.delete(url);}
}
export async function imageSource(url){if(!url)return '';try{return await loadImageAsset(url);}catch{return url;}}
function enqueue(job){
 let low=queueHead,high=queue.length;
 while(low<high){const mid=(low+high)>>>1;if(queue[mid].priority<=job.priority)low=mid+1;else high=mid;}
 queue.splice(low,0,job);
}
function pump(){
 while(active<2&&queueHead<queue.length){
  const job=queue[queueHead++];active++;
  imageSource(job.url).then(src=>{if(src&&src!==job.url&&job.node.isConnected)job.node.src=src;}).finally(()=>{
   active--;
   if(queueHead>=queue.length){queue.length=0;queueHead=0;}
   else if(queueHead>64&&queueHead*2>queue.length){queue.splice(0,queueHead);queueHead=0;}
   pump();
  });
 }
}
export function hydrateImages(root=document,{priority=5}={}){
 for(const node of root.querySelectorAll('img[src^="http"]')){
  if(node.dataset.cacheChecked)continue;
  node.dataset.cacheChecked='1';node.dataset.originalSrc=node.src;node.loading='lazy';
  node.addEventListener('error',()=>{
   if(node.dataset.errorShown)return;
   node.dataset.errorShown='1';
   const retry=document.createElement('button');retry.className='image-retry';retry.type='button';retry.textContent='再試行';
   retry.onclick=()=>{delete node.dataset.errorShown;node.src=node.dataset.originalSrc;retry.remove();};
   node.insertAdjacentElement('afterend',retry);
  });
  node.addEventListener('load',()=>{node.parentElement?.querySelector(':scope > .image-retry')?.remove();});
  enqueue({node,url:node.src,priority:Number(node.dataset.loadPriority??priority)});
 }
 pump();
}
export function clearImageObjectURLs(){for(const value of urls.values())if(value.startsWith('blob:'))URL.revokeObjectURL(value);urls.clear();}
