/** Scientific memory scoring for DSH. A bounded ACT-R-inspired trace combines recency, rehearsal and cue match. */
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const tokens=text=>new Set(String(text??'').toLowerCase().match(/[\p{L}\p{N}]{2,}/gu)??[]);
export function memoryStrength(memory, query, now=Date.now()) {
  const age=Math.max(0,now-(Number(memory.createdAt)||now))/86400000;
  const rehearsals=Math.max(0,Number(memory.rehearsals)||0);
  const halfLife=4+Math.min(24,rehearsals*2)+(Number(memory.importance)||3)*1.5;
  const decay=Math.exp(-Math.log(2)*age/halfLife);
  const q=tokens(query), keys=[...(memory.keywords??[]),...tokens(memory.text),...[...(memory.keywords??[])].flatMap(k=>[...String(k).toLowerCase()])];
  const queryText=String(query??'').toLowerCase(); const overlap=keys.some(k=>queryText.includes(String(k).toLowerCase()))?1:0;
  const retention=clamp(Number(memory.retention)||.35,0,1);
  return clamp(.25*decay+.35*retention+.4*overlap,0,1);
}
export function retrieveScientificMemories(memories, query, now, config={}) {
  const max=Math.max(0,Number(config.maxRecall)||5);
  return (Array.isArray(memories)?memories:[]).map(m=>({...m,_strength:memoryStrength(m,query,now)}))
    .filter(m=>m._strength>=.24).sort((a,b)=>b._strength-a._strength).slice(0,max).map(({_strength,...m})=>m);
}
export function reinforceScientificMemory(memory, now=Date.now(), predictionError=0) {
  const surprise=clamp(Number(predictionError)||0,0,1);
  return {...memory,retention:clamp((Number(memory.retention)||.35)+.12+.18*surprise,0,1),rehearsals:Math.max(0,Number(memory.rehearsals)||0)+1,lastRecalledAt:now};
}




