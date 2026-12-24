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

const scene = $('#scene');
function selectScene() {
  for (const log of document.querySelectorAll('.after .log')) {
    log.hidden = log.id !== scene.value;
    if (!log.hidden) log.scrollTop = 0;
  }
}
scene.addEventListener('change', selectScene);
selectScene();

initOrb();

