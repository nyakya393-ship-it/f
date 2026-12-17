import {moveRecordsToTrash,moveRecordsToTrashByPeriod,put} from '../database/database.js';import {createBackup} from '../database/backup.js';import {toast} from '../ui/toast.js';
let deleting=false;
function report(progress,active=true){window.dispatchEvent(new CustomEvent('operation-progress',{detail:{kind:'delete',active,...progress}}));}
async function runDelete(type,label){if(deleting)return;deleting=true;report({stage:'準備中',done:0,total:0,percent:0});try{const backup=await createBackup(type?{type}:{});await put('backups',{id:crypto.randomUUID(),name:'削除前自動バックアップ',scope:type||'all',format:'zip',kind:'delete-undo',createdAt:new Date().toISOString(),size:backup.size,blob:backup});const result=await moveRecordsToTrash(type,p=>report(p));if(result.blocked){report({stage:'中止',done:0,total:0,percent:0},false);toast('ゴミ箱の容量上限に達するため削除できません。ゴミ箱の容量設定を確認してください。');return;}report({stage:'完了',done:result.moved,total:result.moved,percent:100},false);toast(`${result.moved}件をゴミ箱へ移動しました`);window.dispatchEvent(new Event('records-updated'));window.dispatchEvent(new Event('render-app'));}catch(error){report({stage:'エラー',done:0,total:0,percent:0},false);toast(`データ削除に失敗しました：${error.message||'不明なエラー'}`);}finally{deleting=false;}}
export async function deleteCategory(type){const label=type==='battle'?'バトル':type==='salmon'?'サーモンラン':'すべての記録';if(!confirm(`${label}をゴミ箱へ移動しますか？`))return;await runDelete(type,label);}
export async function deleteAllRecords(){const text=prompt('全データをゴミ箱へ移動します。確認のため「全データを削除」と入力してください。');if(text!=='全データを削除')return toast('確認文字が一致しないため中止しました');await runDelete(null,'すべての記録');}

export async function deletePeriod(type,from,to){
 if(!from||!to||from>to)return toast('開始日と終了日を正しく指定してください');
 const label=type==='battle'?'バトル':type==='salmon'?'サーモンラン':'すべての記録';
 if(!confirm(from+' ～ '+to+' の'+label+'をゴミ箱へ移動しますか？'))return;
 try{
  const backup=await createBackup(type?{type}:{});await put('backups',{id:crypto.randomUUID(),name:'期間削除前自動バックアップ',scope:type||'all',format:'zip',kind:'delete-undo',createdAt:new Date().toISOString(),size:backup.size,blob:backup});
  const result=await moveRecordsToTrashByPeriod(type,from,to,p=>report(p));
  if(result.blocked){toast('ゴミ箱の容量上限に達するため削除できません');return;}
  toast(result.moved+'件をゴミ箱へ移動しました');window.dispatchEvent(new Event('records-updated'));window.dispatchEvent(new Event('render-app'));
 }catch(error){report({stage:'エラー',done:0,total:0,percent:0},false);toast('期間指定の削除に失敗しました：'+(error.message||'不明なエラー'));}
}
