import { initOrb } from './orb.mjs';

const $ = selector => document.querySelector(selector);
const en = document.documentElement.lang === 'en';
function legacyLinks() {
  if (['#replay','#research'].includes(location.hash)) {
    location.replace($('[data-lab]').getAttribute('href')+location.hash);
  }
}
legacyLinks();
addEventListener('hashchange',legacyLinks);

const copy=$('#copy'), command=$('code'), feedback=$('#feedback');
let timer;
copy.onclick=async()=>{
  clearTimeout(timer);
  try {
    await navigator.clipboard.writeText(command.textContent);
    feedback.textContent=en?'Copied':'已复制';
  } catch {
    const range=document.createRange();
    range.selectNodeContents(command);
    const selection=getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    feedback.textContent=en?'Selected. Copy manually.':'已选中，请手动复制';
  }
  timer=setTimeout(()=>{feedback.textContent=''},2500);
};

const logs = [...document.querySelectorAll('.after .log')];
const scene = $('#scene');
let sceneIndex = 0;
scene.addEventListener('click', () => {
  sceneIndex = (sceneIndex + 1) % logs.length;
  for (const log of logs) {
    log.hidden = log !== logs[sceneIndex];
    if (!log.hidden) log.scrollTop = 0;
  }
});

initOrb();

