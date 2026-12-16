import {loadVendorScript} from '../core/vendor-loader.js';
import {CLOUD_CONFIG,isCloudConfigured} from './config.js';

const SDK_URL='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.1/dist/umd/supabase.js';
let clientPromise=null;

export async function getSupabaseClient(){
 if(!isCloudConfigured())throw new Error('クラウド接続の設定がまだ完了していません。SupabaseのプロジェクトURLと公開キーを設定してください。');
 if(clientPromise)return clientPromise;
 clientPromise=(async()=>{
  await loadVendorScript(SDK_URL,()=>typeof window.supabase?.createClient==='function');
  const {createClient}=window.supabase;
  return createClient(CLOUD_CONFIG.supabaseUrl,CLOUD_CONFIG.supabasePublishableKey,{
   auth:{
    autoRefreshToken:true,
    persistSession:true,
    detectSessionInUrl:true,
    flowType:'pkce',
    storageKey:'hbv-supabase-auth'
   },
   global:{headers:{'X-Client-Info':'horagai-bay-viewer'}}
  });
 })();
 try{return await clientPromise;}catch(error){clientPromise=null;throw error;}
}
