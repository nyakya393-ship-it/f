import {get} from '../database/database.js';
import {getCurrentUser,onAuthStateChange} from '../account/auth.js';
import {syncRecords} from './sync-manager.js';
import {isCloudConfigured} from '../cloud/config.js';

const MIGRATION_PREFIX='cloud-migration-v1:';
let registered=false,unsubscribeAuth=null,timer=null,lastAttempt=0;

function schedule(reason){
 if(!navigator.onLine)return;
 if(timer)clearTimeout(timer);
 timer=setTimeout(()=>run(reason),900);
}
async function run(reason){
 timer=null;
 if(!navigator.onLine||document.visibilityState==='hidden'||!isCloudConfigured())return;
 if(Date.now()-lastAttempt<60000)return;
 try{
  const user=await getCurrentUser();
  if(!user)return;
  const migration=await get('meta',MIGRATION_PREFIX+user.id);
  if(migration?.value?.state!=='completed')return;
  lastAttempt=Date.now();
  const result=await syncRecords();
  window.dispatchEvent(new CustomEvent('cloud-auto-sync-completed',{detail:{reason,...result}}));
 }catch(error){
  console.warn('自動クラウド同期を完了できませんでした',error);
  window.dispatchEvent(new CustomEvent('cloud-auto-sync-error',{detail:{reason,message:error.message||'同期に失敗しました'}}));
 }
}
export function registerAutoSync(){
 if(registered||!isCloudConfigured())return;
 registered=true;
 window.addEventListener('online',()=>schedule('online'));
 window.addEventListener('cloud-migration-completed',()=>{lastAttempt=0;schedule('migration');});
 window.addEventListener('cloud-settings-changed',()=>schedule('settings'));
 window.addEventListener('records-updated',event=>{if(event.detail?.source==='import')schedule('local-records');});
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')schedule('visible');});
 schedule('startup');
 onAuthStateChange((_event,session)=>{
  if(session){lastAttempt=0;schedule('auth');}
 }).then(unsubscribe=>{unsubscribeAuth=unsubscribe;}).catch(error=>console.warn('自動同期の認証監視を開始できませんでした',error));
}
export function stopAutoSync(){
 if(timer)clearTimeout(timer);
 timer=null;
 if(unsubscribeAuth)unsubscribeAuth();
 unsubscribeAuth=null;
 registered=false;
}
