import {get,put} from '../database/database.js';
import {getSupabaseClient} from '../cloud/supabase-client.js';
import {applyTheme,applyAnimations,applyAppIcon} from '../core/settings.js';

const META_KEY='cloud-settings-updated-at';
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
 await put('meta',{key:META_KEY,value:new Date().toISOString()});
}
export async function syncUserSettings(userId){
 const client=await getSupabaseClient();
 const {data:remote,error:readError}=await client.from('user_settings')
  .select('settings,updated_at').eq('user_id',userId).maybeSingle();
 if(readError)throw readError;
 const local=readLocal();
 const saved=await get('meta',META_KEY);
 const localUpdated=saved?.value||null;
 if(!remote){
  const {error}=await client.from('user_settings').upsert({user_id:userId,settings:local});
  if(error)throw error;
  const {data:created,error:verifyError}=await client.from('user_settings')
   .select('updated_at').eq('user_id',userId).single();
  if(verifyError)throw verifyError;
  await put('meta',{key:META_KEY,value:created.updated_at});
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
  await put('meta',{key:META_KEY,value:updated.updated_at});
  return {direction:'uploaded'};
 }
 applyRemote(remote.settings||{});
 await put('meta',{key:META_KEY,value:remote.updated_at});
 return {direction:'downloaded'};
}
