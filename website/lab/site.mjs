// Aggregate chart values from the frozen study at f478fca9099859faf1d4c0744465eca327e69961.
import data from './results.json' with { type: 'json' };
const $ = id => document.getElementById(id);
const ui = __DASHBOARD_MESSAGES__;
const fmt = n => n.toFixed(2);

// Draw the static backdrop once.
function sky() {
  let lines = '<defs><linearGradient id="silk"><stop stop-color="#ffffff"/><stop offset="0.56" stop-color="#6486ff"/><stop offset="1" stop-color="#fff"/></linearGradient></defs>';
  for (let i = 0; i < 54; i++) {
    lines += '<path d="M-60 ' + (510+i*5) + ' C420 '+(40-i*4)+' 940 '+(1050+i*2)+' 1660 '+(115+i*7)+'"/>';
  }
  $('waves').innerHTML = lines;
}

function research() {
  const label = [ui.delivered,ui.broken,
    ui.acknowledged,ui.contact180,ui.repair180];
  const bar = (v, max) => '<div class="bar"><i style="width:' + (v * 100 / max) + '%"></i><b>' + fmt(v) + '</b></div>';
  $('forecasts').innerHTML = data.behavior.map((p, i) =>
    '<div class="pair"><span>' + label[i] + '</span><div>' + bar(p.control.forecast, 100) + bar(p.injected.forecast, 100) + '</div></div>').join('');
  $('loss').innerHTML = [['baseline',ui.rawTrust],['constant',ui.constant],
    ['candidate',ui.refit],['scaled',ui.rescale]]
    .map(([key,name]) => '<div class="pair"><span>'+name+'</span>'+bar(data.transfer[key],25)+'</div>').join('');
  const bias = fmt(data.breachBias);
  $('bias').textContent = ui.biasNote.replace('{bias}', bias);
  const rate = fmt(data.heldOut.candidate), median = fmt(data.heldOut.constant);
  $('finding').textContent = ui.heldNote.replace('{rate}', rate).replace('{median}', median);
}

export function initSite() {
  sky();
  function route() {
    const study = location.hash === '#research';
    $('replay').hidden = study;
    $('research').hidden = !study;
    $('replayLink').setAttribute('aria-current', study ? 'false' : 'page');
    $('researchLink').setAttribute('aria-current', study ? 'page' : 'false');
    $('language').hash = study ? 'research' : 'replay';
    if (study) research();
    window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', route);
  route();
}

