function stableStringify(value){
 if(Array.isArray(value))return `[${value.map(stableStringify).join(',')}]`;
 if(value&&typeof value==='object'){
  const keys=Object.keys(value).sort();
  const indexes=keys.filter(key=>{const n=Number(key);return String(n)===key&&Number.isInteger(n)&&n>=0&&n<4294967295;});
  const ordered=[...indexes.sort((a,b)=>Number(a)-Number(b)),...keys.filter(key=>!indexes.includes(key)&&key!=='__proto__')];
  return `{${ordered.map(key=>`${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`;
 }
 return JSON.stringify(value);
}
export async function hashJSON(raw){
 const data=JSON.parse(raw);
 const bytes=new TextEncoder().encode(stableStringify(data));
 const digest=await crypto.subtle.digest('SHA-256',bytes);
 const hash=[...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,'0')).join('');
 return {hash,data};
}
