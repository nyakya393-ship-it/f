const KEY_PREFIX='hbv-favorites-';
export function favoriteIds(type){
 try{const value=JSON.parse(localStorage.getItem(KEY_PREFIX+type)||'[]');return Array.isArray(value)?value.map(String):[];}catch{return [];}
}
export function isFavorite(type,id){return favoriteIds(type).includes(String(id));}
export function toggleFavorite(type,id){
 const values=new Set(favoriteIds(type)),key=String(id);
 if(values.has(key)){values.delete(key);localStorage.setItem(KEY_PREFIX+type,JSON.stringify([...values]));return false;}
 values.add(key);localStorage.setItem(KEY_PREFIX+type,JSON.stringify([...values]));return true;
}
