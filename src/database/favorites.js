const KEY_PREFIX='hbv-favorites-';
const cache=new Map();
function favoriteSet(type){
 if(cache.has(type))return cache.get(type);
 let values;
 try{const stored=JSON.parse(localStorage.getItem(KEY_PREFIX+type)||'[]');values=new Set(Array.isArray(stored)?stored.map(String):[]);}catch{values=new Set();}
 cache.set(type,values);return values;
}
export function favoriteIds(type){return [...favoriteSet(type)];}
export function isFavorite(type,id){return favoriteSet(type).has(String(id));}
export function toggleFavorite(type,id){
 const values=favoriteSet(type),key=String(id),active=!values.has(key);
 if(active)values.add(key);else values.delete(key);
 try{localStorage.setItem(KEY_PREFIX+type,JSON.stringify([...values]));}catch(error){console.warn('お気に入りを保存できませんでした',error);}
 return active;
}
window.addEventListener('storage',event=>{
 if(event.key?.startsWith(KEY_PREFIX))cache.delete(event.key.slice(KEY_PREFIX.length));
});