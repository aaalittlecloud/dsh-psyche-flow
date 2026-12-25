/** Scientific memory scoring for DSH. A bounded ACT-R-inspired trace combines recency, rehearsal and cue match. */
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
function cueMatch(memory, query) {
  const queryText = String(query ?? '').trim().toLowerCase();
  if (queryText === '') return false;
  const keys = [
    ...(Array.isArray(memory?.keywords) ? memory.keywords : []),
    typeof memory?.text === 'string' ? memory.text : '',
  ].map((value) => String(value ?? '').trim().toLowerCase()).filter(Boolean);
  // Match complete keyword strings or a query phrase inside the memory text.
  // Never expand a keyword into individual characters, which makes unrelated
  // Chinese memories collide on common one-character fragments.
  return keys.some((key) => queryText.includes(key) || key.includes(queryText));
}
export function memoryStrength(memory, query, now=Date.now()) {
  const age=Math.max(0,now-(Number(memory.createdAt)||now))/86400000;
  const rehearsals=Math.max(0,Number(memory.rehearsals)||0);
  const halfLife=4+Math.min(24,rehearsals*2)+(Number(memory.importance)||3)*1.5;
  const decay=Math.exp(-Math.log(2)*age/halfLife);
  const overlap=cueMatch(memory, query)?1:0;
  const retention=clamp(Number(memory.retention)||.35,0,1);
  return clamp(.25*decay+.35*retention+.4*overlap,0,1);
}
export function retrieveScientificMemories(memories, query, now, config={}) {
  const max=Math.max(0,Number(config.maxRecall)||5);
  return (Array.isArray(memories)?memories:[]).map((m, index)=>({...m,_index:index,_strength:memoryStrength(m,query,now),_cue:cueMatch(m,query)}))
    .filter(m=>m._cue && m._strength>=.24).sort((a,b)=>b._strength-a._strength || a._index-b._index).slice(0,max).map(({_index,_strength,_cue,...m})=>m);
}
export function reinforceScientificMemory(memory, now=Date.now(), predictionError=0) {
  const surprise=clamp(Number(predictionError)||0,0,1);
  return {...memory,retention:clamp((Number(memory.retention)||.35)+.12+.18*surprise,0,1),rehearsals:Math.max(0,Number(memory.rehearsals)||0)+1,lastRecalledAt:now};
}




