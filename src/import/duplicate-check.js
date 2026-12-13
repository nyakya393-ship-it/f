function stableStringify(value){
 if(Array.isArray(value))return `[${value.map(stableStringify).join(',')}]`;
 if(value&&typeof value==='object')return `{${Object.keys(value).sort().map(key=>`${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`;
 return JSON.stringify(value);
}
export async function hashJSON(raw){
 const data=JSON.parse(raw);
 const bytes=new TextEncoder().encode(stableStringify(data));
 const digest=await crypto.subtle.digest('SHA-256',bytes);
 const hash=[...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,'0')).join('');
 return {hash,data};
}
