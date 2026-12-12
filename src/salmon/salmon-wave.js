export function visibleWaves(coop){return (coop?.waveResults||[]).filter(w=>coop?.rule==='TEAM_CONTEST'||Number(w.waveNumber)<=3);}
export function waveWaterLabel(level){return ['干潮','通常','満潮'][level]||'水位不明';}
