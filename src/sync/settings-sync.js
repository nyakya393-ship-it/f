import {get,put} from '../database/database.js';
import {getSupabaseClient} from '../cloud/supabase-client.js';
import {applyTheme,applyAnimations,applyAppIcon} from '../core/settings.js';

const META_PREFIX='cloud-settings-updated-at:';
const PENDING_KEY='hbv-cloud-settings-pending';
function metaKey(userId){return META_PREFIX+userId;}
const KEYS={theme:'hbv-theme',animations:'hbv-animations',appIcon:'hbv-app-icon'};

function readLocal(){
 return {
  theme:localStorage.getItem(KEYS.theme)==='dark'?'dark':'light',
  animations:localStorage.getItem(KEYS.animations)!=='false',
  appIcon:localStorage.getItem(KEYS.appIcon)==='classic'?'classic':'conch'
 };
}
function applyRemote(settings){
 if(settings.theme==='light'||settings.theme==='dark')applyTheme(settings.theme);
 if(typeof settings.animations==='boolean')applyAnimations(settings.animations);
 if(settings.appIcon==='classic'||settings.appIcon==='conch')applyAppIcon(settings.appIcon);
}
export async function markSettingsChanged(){
 const timestamp=new Date().toISOString();
 try{
  const client=await getSupabaseClient();
  const {data,error}=await client.auth.getUser();
  if(error)throw error;
  if(data.user){await put('meta',{key:metaKey(data.user.id),value:timestamp});localStorage.removeItem(PENDING_KEY);window.dispatchEvent(new Event('cloud-settings-changed'));return;}
 }catch(error){console.warn('クラウド設定の変更時刻を保留しました',error);}
 localStorage.setItem(PENDING_KEY,timestamp);
 window.dispatchEvent(new Event('cloud-settings-changed'));
}
export async function syncUserSettings(userId){
 const client=await getSupabaseClient();
 const {data:remote,error:readError}=await client.from('user_settings')
  .select('settings,updated_at').eq('user_id',userId).maybeSingle();
 if(readError)throw readError;
 const local=readLocal();
 const saved=await get('meta',metaKey(userId));
 const pending=localStorage.getItem(PENDING_KEY)||null;
 const localUpdated=(Date.parse(pending)||0)>(Date.parse(saved?.value)||0)?pending:(saved?.value||pending);
 if(!remote){
  const {error}=await client.from('user_settings').upsert({user_id:userId,settings:local});
  if(error)throw error;
  const {data:created,error:verifyError}=await client.from('user_settings')
   .select('updated_at').eq('user_id',userId).single();
  if(verifyError)throw verifyError;
  await put('meta',{key:metaKey(userId),value:created.updated_at});
  localStorage.removeItem(PENDING_KEY);
  return {direction:'uploaded'};
 }
 const remoteTime=Date.parse(remote.updated_at)||0;
 const localTime=Date.parse(localUpdated)||0;
 if(localTime>remoteTime){
  const {error}=await client.from('user_settings').upsert({user_id:userId,settings:local});
  if(error)throw error;
  const {data:updated,error:verifyError}=await client.from('user_settings')
   .select('updated_at').eq('user_id',userId).single();
  if(verifyError)throw verifyError;
  await put('meta',{key:metaKey(userId),value:updated.updated_at});
  localStorage.removeItem(PENDING_KEY);
  return {direction:'uploaded'};
 }
 applyRemote(remote.settings||{});
 await put('meta',{key:metaKey(userId),value:remote.updated_at});
 localStorage.removeItem(PENDING_KEY);
 return {direction:'downloaded'};
}
