export function visibleWaves(coop){
 const max=coop?.rule==='BIG_RUN'||coop?.rule==='TEAM_CONTEST'?5:3;
 return (coop?.waveResults||[]).filter((w,i)=>{
  const number=Number(w?.waveNumber)||i+1;
  return number>=1&&number<=max;
 });
}
export function waveWaterLabel(level){return ['干潮','通常','満潮'][level]||'水位不明';}
