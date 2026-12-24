export function trustChart() {
  const points = (broken) => Array.from({length:61},(_,day)=>`${30+day*8},${broken ? 92-Math.max(0,day-30)*.45 : 90-day*.18}`).join(' ');
  return `<svg class="trust" viewBox="0 0 520 120" role="img" aria-label="Trust changes over time"><path class="routine" d="M30 92 ${points(false)}"/><path d="M30 92 ${points(true)}"/></svg>`;
}
