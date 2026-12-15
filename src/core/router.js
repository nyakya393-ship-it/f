import {state,setTab} from './state.js';
export function goTab(tab){setTab(tab);window.dispatchEvent(new Event('render-app'));}
export function goDetail(id){state.screen='detail';state.recordId=id;window.dispatchEvent(new Event('render-app'));}
export function goBack(){if(state.screen==='detail'||state.screen==='settings'){state.screen='list';state.recordId=null;}else if(state.screen==='trash'||state.screen==='settings-sub'){state.screen='settings';state.recordId=null;}else if(state.screen==='all-rankings'){state.screen='list';state.recordId=null;}window.dispatchEvent(new Event('render-app'));}
