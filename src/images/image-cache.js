import {get,put,remove,all} from '../database/database.js';import {toast} from '../ui/toast.js';
export async function getCachedImage(url){return get('images',url);}
export async function cacheImage(url,blob){try{const estimate=await navigator.storage?.estimate?.();if(estimate?.quota&&estimate.usage+blob.size>estimate.quota*0.98){toast('保存容量が少ないため、新しい画像をキャッシュできません');return false;}await put('images',{url,blob,savedAt:Date.now()});return true;}catch(e){toast('画像キャッシュを保存できませんでした');return false;}}
export async function clearImageCache(){const items=await all('images');for(const x of items)await remove('images',x.url);return items.length;}
