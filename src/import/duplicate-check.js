import {canonicalize} from './json-parser.js';
export async function hashJSON(raw){const parsed=JSON.parse(raw);const bytes=new TextEncoder().encode(JSON.stringify(canonicalize(parsed)));const digest=await crypto.subtle.digest('SHA-256',bytes);return [...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,'0')).join('');}
