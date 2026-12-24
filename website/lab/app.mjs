import { initSite } from './site.mjs';
import { EMOTION_IDS, sleepModeFor } from '../../src/core/index.ts';
import { verifyTrace, withoutInputs, MAX_TRACE_BYTES, LEGACY_TRACE_FORMAT } from '../../src/trace.ts';
import { advance } from '../../src/bridge/index.ts';
import { demo, relationshipDemo } from './demo.mjs';

// Each standalone build embeds only its own language.
const ui = __DASHBOARD_MESSAGES__;
const $ = id => document.getElementById(id);
const text = (id, value) => {
  $(id).textContent = value;
};
const names = EMOTION_IDS.map((id) => ui[id]);
const colors = ['#d77a17','#0b9987','#8360e6','#2773f2','#e35877','#83a537','#e95630','#0f99ba'];
const labels = Object.fromEntries(EMOTION_IDS.map((id, i) => [id, names[i]]));
const word = (key) => (Object.hasOwn(ui, key) ? ui[key] : String(key));
const num = (n, d = 3) => (Number.isFinite(n) ? n.toFixed(d) : '—');
const signed = (n) => (n >= 0.0005 ? '+' : '') + (Math.abs(n) < 0.0005 ? '0.000' : num(n));
const pad = (n) => String(n).padStart(2, '0');
const clock = (f) => {
  const minutes = Math.floor(f.input.localHour * 60 + 1e-6);
  return pad(Math.floor(minutes / 60)) + ':' + pad(minutes % 60);
};
const deltas = (d) =>
  Object.entries(d)
    .map(([id, v]) => (labels[id] ?? id) + ' ' + signed(v))
    .join(' · ');
function describe(item) {
  switch (item.kind) {
    case 'affectDelta':
      return word(item.source) + ' / ' + deltas(item.deltas);
    case 'affectSet':
      return deltas(item.deltas);
    case 'appraisal':
      return (
        ui.goalImpact +
        ' ' +
        signed(item.appraisal.goalImpact) +
        ' · ' +
        ui.relevance +
        ' ' +
        num(item.appraisal.relevance, 2)
      );
    case 'relationEvent':
      return word(item.type) + ' × ' + num(item.intensity ?? 1, 2);
    case 'regulation':
      return word(item.strategy);
    case 'stressDose':
      return ui.stress + ' ' + num(item.level, 2);
    case 'output':
      return (
        ui.text +
        ' ' +
        item.text +
        ' · ' +
        ui.voice +
        ' ' +
        item.voice +
        ' · ' +
        ui.sticker +
        ' ' +
        item.sticker +
        ' · ' +
        ui.media +
        ' ' +
        item.media
      );
    case 'outputDose':
      return ui.dose + ' ' + num(item.sleep, 2) + ' · ' + ui.frictionDose + ' ' + num(item.friction, 2);
    case 'sleepTarget':
    case 'sleepState':
      return word(item.mode);
    case 'zeitgeber':
      return word(item.type) + ' × ' + num(item.intensity, 2);
    case 'dose':
      return ui.dose + ' ' + signed(item.sleep ?? 0);
    default:
      return (
        word(item.kind) +
        (item.points != null ? ' ' + num(item.points) : item.strength != null ? ' ' + num(item.strength) : '')
      );
  }
}

let archive, frames, index, series, limit, plotBounds, fractions;
const hidden = new Set();
function setupSeries() {
  const mode = $('mode').selectedIndex;
  series =
    mode === 0
      ? EMOTION_IDS.map((id, i) => [names[i], (r) => r.output.core.intensities[id]])
      : mode === 1
        ? [
            [ui.sleepPressure, (r) => r.core.S],
            [ui.displaySleepiness, (r) => r.output.displaySleepiness],
            [ui.friction, (r) => r.core.friction],
          ]
        : [
            [ui.stressLoad, (r) => r.runtime.load],
            [ui.supportBuffer, (r) => r.runtime.supportBuffer],
            [ui.closeness, (r) => r.output.relation?.closeness],
            [ui.learnedTrust, (r) => r.output.relation?.trust],
            [ui.strain, (r) => r.output.relation?.strain],
          ];
  limit = mode === 1
    ? Math.max(100, ...archive.frames.map((f) => f.input.config.sleep.ceiling))
    : frames.every((r) => series.every(([, get]) => (get(r) ?? 0) <= 0.5)) ? 0.5 : 1;
  hidden.clear();
  $('legend').replaceChildren();
  series.forEach(([label], i) => {
    const b = document.createElement('button');
    b.innerHTML = '<i class="dot" style="--c:' + colors[i] + '"></i>' + label;
    b.setAttribute('aria-pressed', 'true');
    b.onclick = () => {
      if (hidden.has(i)) hidden.delete(i);
      else if (hidden.size < series.length - 1) hidden.add(i);
      b.setAttribute('aria-pressed', String(!hidden.has(i)));
      draw();
    };
    $('legend').append(b);
  });
}

// SVG markup below uses only local constants and numeric coordinates.
function draw() {
  const el = $('plot'),
    w = Math.max(240, el.clientWidth),
    h = el.clientHeight || 238;
  const left = 31,
    right = w - 19,
    top = 30,
    bottom = h - 30;
  plotBounds = { left, right };
  const x = i => left + fractions[i] * (right - left);
  const y = (v) => bottom - (v / limit) * (bottom - top);
  let svg = '<svg viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="' + ui.plotLabel + '">';
  for (let n = 0; n <= 5; n++) {
    const v = (limit * n) / 5,
      py = y(v);
    svg +=
      '<path d="M' +
      left +
      ' ' +
      py +
      'H' +
      right +
      '" stroke="#b6c7e0" stroke-dasharray="3 4"/><text x="0" y="' +
      (py + 4) +
      '">' +
      v +
      '</text>';
  }
  const months = framesSpan() === 180 * 86400000 && frames.length === 361;
  const ticks = months ? (w > 540 ? 7 : 4) : Math.min(frames.length, Math.max(2, Math.floor(w / 88)));
  let lastTick = -Infinity;
  for (let t = 0; t < ticks; t++) {
    const i = ticks === 1 ? 0 : Math.round((t * (frames.length - 1)) / (ticks - 1));
    if (x(i) - lastTick < 48) continue;
    lastTick = x(i);
    svg +=
      '<text text-anchor="middle" x="' +
      x(i) +
      '" y="' +
      (h - 5) +
      '">' +
      (framesSpan() > 86400000
        ? 'D' + Math.floor((archive.frames[i].input.now - archive.frames[0].input.now) / 86400000)
        : clock(archive.frames[i])) +
      '</text>';
  }
  archive.frames.forEach((f, i) => {
    if (f.checkpoint)
      svg += '<path d="M' + x(i) + ' 4V' + bottom + '" stroke="#ffcf68" stroke-dasharray="4 5"/>';
    if (f.input.inputs.length)
      svg += '<circle cx="' + x(i) + '" cy="' + (bottom + 7) + '" r="2" fill="#8294ad"/>';
  });
  svg += '<path d="M' + x(index) + ' 5V' + (bottom + 8) + '" stroke="#405675" opacity=".55" stroke-dasharray="4 3"/>';
  series.forEach(([, get], j) => {
    if (hidden.has(j)) return;
    let d = '',
      pen = false,
      partner;
    frames.forEach((r, i) => {
      const v = get(r),
        id = r.output.relation?.partnerId;
      if (archive.frames[i].checkpoint || ($('mode').selectedIndex === 2 && j >= 2 && id !== partner))
        pen = false;
      partner = id;
      if (!Number.isFinite(v)) {
        pen = false;
        return;
      }
      d += (pen ? 'L' : 'M') + x(i).toFixed(2) + ' ' + y(v).toFixed(2);
      pen = true;
      if (i === index)
        svg +=
          '<circle cx="' +
          x(i) +
          '" cy="' +
          y(v) +
          '" r="5.2" fill="' +
          colors[j] +
          '" stroke="#fff" stroke-width="2"/>';
    });
    if (j === 3 && $('mode').selectedIndex === 2 && d && d.split('M').length === 2 && frames.length > 1) {
      const first = d.slice(1).split(' ')[0];
      const last = d.split('L').at(-1).split(' ')[0];
      if (d.includes('L')) svg += '<defs><linearGradient id="area" x2="0" y2="1"><stop stop-color="#4883ff" stop-opacity=".18"/><stop offset="1" stop-color="#4883ff" stop-opacity=".01"/></linearGradient></defs><path d="'+d+'L'+last+' '+bottom+'H'+first+'Z" fill="url(#area)"/>';
    }
    svg +=
      '<path d="' +
      d +
      '" fill="none" stroke="' +
      colors[j] +
      '" stroke-width="2.1" stroke-linejoin="round"/>';
  });
  const tip = Math.max(left + 12, Math.min(right - 12, x(index)));
  const label = framesSpan() > 86400000
    ? 'D' + Math.floor((archive.frames[index].input.now - archive.frames[0].input.now) / 86400000)
    : clock(archive.frames[index]);
  svg += '<g transform="translate('+tip+', 12)"><rect x="-24" y="-11" width="48" height="22" rx="11" fill="#1d355b"/><text class="tip" y="4" text-anchor="middle">'+label+'</text></g>';
  el.innerHTML = svg + '</svg>';
}

function drawPlane() {
  const points = frames.map((r) => r.output.core.coreAffect);
  const scale = Math.max(
    0.1,
    Math.ceil(Math.max(...points.flatMap((p) => [Math.abs(p.valence), Math.abs(p.arousal)])) * 10) / 10,
  );
  const xy = (p) => [150 + (92 * p.valence) / scale, 119 - (92 * p.arousal) / scale];
  const here = points[index],
    [x, y] = xy(here);
  let svg =
    '<svg viewBox="0 0 300 239" role="img" aria-label="' +
    ui.planeLabel +
    '"><defs><radialGradient id="halo"><stop stop-color="white" stop-opacity=".67"/><stop offset="1" stop-color="white" stop-opacity=".03"/></radialGradient></defs>' +
    '<circle cx="150" cy="119" r="94" fill="url(#halo)" stroke="#fff" stroke-width="2"/><g fill="none" stroke="#7084ad" stroke-opacity=".56">';
  for (const r of [23, 46, 69, 92]) svg += '<circle cx="150" cy="119" r="' + r + '" stroke-dasharray="2 4"/>';
  svg +=
    '<path d="M150 22V216 M52 119H248"/></g><g text-anchor="middle"><text x="150" y="13">' +
    ui.highArousal +
    '</text><text x="150" y="235">' +
    ui.lowArousal +
    '</text><text x="26" y="123">' +
    ui.unpleasant +
    '</text><text x="274" y="123">' +
    ui.pleasant +
    '</text><text x="265" y="227">±' +
    num(scale, 1) +
    '</text></g>';
  const start = Math.max(
    0,
    archive.frames.slice(0, index + 1).findLastIndex((f) => f.checkpoint),
  );
  const tail = points
    .slice(start, index + 1)
    .map((p) => xy(p).join(','))
    .join(' ');
  svg += '<polyline points="' + tail + '" stroke="#365bcc" stroke-width="1.6" opacity=".65" fill="none"/>';
  points.slice(start, index).forEach((p) => {
    const [px, py] = xy(p);
    svg += '<circle cx="' + px + '" cy="' + py + '" r="2.4" fill="#365bcc" opacity=".55"/>';
  });
  $('plane').innerHTML =
    svg +
    '<circle cx="' +
    x +
    '" cy="' +
    y +
    '" class="pulse" r="13" fill="#365bcc" opacity=".16"/><circle cx="' +
    x +
    '" cy="' +
    y +
    '" r="5.5" stroke-width="2" stroke="#fff" fill="#365bcc"/></svg>';
  $('coords').innerHTML =
    '<span>' +
    ui.valence +
    ' <b>' +
    signed(here.valence) +
    '</b></span><span>' +
    ui.arousal +
    ' <b>' +
    signed(here.arousal) +
    '</b></span>';
}

function framesSpan() {
  return archive.frames.at(-1).input.now - archive.frames[0].input.now;
}

let pendingTrial;
function renderAppraisal(frame, original) {
  cancelAnimationFrame(pendingTrial);
  const pos = frame.input.inputs.findIndex((item) => item.appraisal);
  const item = frame.input.inputs[pos];
  const dimensions = item?.appraisal;
  $('assessment').hidden = !dimensions;
  if (!dimensions) return;
  const legacy = archive.format === LEGACY_TRACE_FORMAT;
  const trialFields = { ...dimensions, strategy: item.regulation?.strategy ?? '', strength: item.regulation?.strength ?? 0.5 };
  const compare = () => {
    const { strategy, strength, ...appraisal } = trialFields;
    const eligible = appraisal.goalImpact < 0 && appraisal.relevance > 0;
    const regulation = strategy && eligible ? { strategy, strength } : undefined;
    if (!legacy) {
      $('sliders').querySelector('[name=strategy]').disabled = !eligible;
      $('sliders').querySelector('[name=strength]').disabled = !regulation;
    }
    const inputs = frame.input.inputs.map((entry, i) =>
      i === pos ? { ...entry, appraisal, regulation } : entry,
    );
    const trial = advance({ ...frame.input, inputs }, legacy);
    const before = original.output.core.intensities,
      after = trial.output.core.intensities;
    const chips = EMOTION_IDS.map((id, i) => [names[i], before[id], after[id]]);
    // verifyTrace recomputes using the original input objects, even for imported JSON.
    const find = (result, target) => result.evaluations.find((e) => e.dimensions === target);
    const a = find(original, dimensions), b = find(trial, appraisal);
    if (!legacy && a && b) {
      chips.unshift([ui.effectiveControl, a.effectiveControl, b.effectiveControl],
        [ui.attenuation, a.regulation?.attenuation ?? 0, b.regulation?.attenuation ?? 0]);
    }
    if (original.output.relation && trial.output.relation) {
      for (const [key, label] of [
        ['trust', ui.learnedTrust],
        ['strain', ui.strain],
        ['closeness', ui.closeness],
      ]) {
        chips.push([label, original.output.relation[key], trial.output.relation[key]]);
      }
    }
    $('trial').replaceChildren();
    for (const [label, actual, altered] of chips) {
      const box = document.createElement('span');
      box.textContent = label + ' ' + num(actual) + ' → ' + num(altered);
      if (Math.abs(actual - altered) >= 0.0005) box.className = altered > actual ? 'pos' : 'neg';
      $('trial').append(box);
    }
  };
  $('sliders').replaceChildren();
  for (const [key, title] of [
    ['goalImpact', ui.goalImpact],
    ['relevance', ui.relevance],
    ['certainty', ui.certainty],
    ['control', ui.control],
    ['unexpectedness', ui.unexpectedness],
    ['agency', ui.agency],
    ...(legacy ? [] : [['strategy', ui.regulation], ['strength', ui.strength]]),
  ]) {
    const label = document.createElement('label');
    label.textContent = title;
    const choice = key === 'agency' || key === 'strategy';
    const field = document.createElement(choice ? 'select' : 'input');
    const value = document.createElement('output');
    if (choice) {
      for (const [k, v] of Object.entries(key === 'strategy'
        ? { '': ui.noStrategy, distraction: ui.distraction, reappraisal: ui.reappraisal } : {
        self: ui.agencySelf,
        other: ui.agencyOther,
        circumstance: ui.circumstance,
        unknown: ui.unknown,
      }))
        field.add(new Option(v, k));
    } else {
      field.type = 'range';
      field.step = '0.01';
      field.min = key === 'goalImpact' ? '-1' : '0';
      field.max = '1';
      label.append(value);
    }
    field.name = key;
    field.value = trialFields[key];
    const updateFill = () => {
      if (choice) return;
      const fill = (Number(field.value) - Number(field.min)) / (Number(field.max) - Number(field.min));
      field.style.setProperty('--fill', (fill * 100) + '%');
      value.textContent = num(Number(field.value), 2);
    };
    updateFill();
    field.oninput = () => {
      trialFields[key] = choice ? field.value : Number(field.value);
      updateFill();
      cancelAnimationFrame(pendingTrial);
      pendingTrial = requestAnimationFrame(compare);
    };
    label.append(field);
    $('sliders').append(label);
  }
  $('restore').onclick = () => renderAppraisal(frame, original);
  compare();
}

function render(keepControl = false) {
  const f = archive.frames[index],
    { input } = f,
    r = frames[index],
    core = r.output.core;
  if (!keepControl) {
    const options = [new Option(input.inputs.length ? ui.removeAll : ui.noInputs, '')];
    if (input.inputs.length > 1)
      input.inputs.forEach((item, i) =>
        options.push(new Option(ui.removeOne + ' ' + (i + 1) + ' · ' + describe(item), String(i))),
      );
    $('omit').replaceChildren(...options);
    $('omit').disabled = options.length === 1;
  }
  const control = withoutInputs(f, $('omit').value === '' ? undefined : Number($('omit').value), archive.format);

  $('plot').setAttribute('aria-valuenow', index + 1);
  $('plot').setAttribute('aria-valuemax', frames.length);
  $('plot').setAttribute('aria-valuetext', (index + 1) + ' / ' + frames.length + ' · ' + clock(f));
  $('jumpEvent').value = String(index);
  if ($('jumpEvent').selectedIndex === -1) $('jumpEvent').selectedIndex = 0;
  text(
    'index',
    ui.frame + ' ' + pad(index + 1) + ' / ' + frames.length + ' · ' + word(f.source) + (f.checkpoint ? ' · ' + ui.checkpoint : ''),
  );
  text(
    'event',
    input.inputs
      .map((i) =>
        i.kind === 'affectDelta'
          ? word(i.source) +
            ' · ' +
            Object.keys(i.deltas)
              .map((k) => labels[k])
              .join('、')
          : i.kind === 'relationEvent'
            ? word(i.type)
            : i.kind === 'regulation'
              ? word(i.strategy)
              : word(i.kind),
      )
      .join('  +  ') || (input.plan?.sleepMode ? ui.sleepRecovery : ui.timeAdvance),
  );
  text('time', clock(f) + ' · ' + ui.localTime);
  text('clock', new Date(input.now).toISOString().slice(0, 19).replace('T', ' ') + ' UTC');
  const rel = r.output.relation;
  const fields = $('mode').selectedIndex === 0
    ? EMOTION_IDS.map((id, i) => [names[i],core.intensities[id]]).sort((a,b) => b[1] - a[1]).slice(0,3)
    : rel && $('mode').selectedIndex === 2
    ? [[ui.learnedTrust,rel.trust],[ui.strain,rel.strain],[ui.closeness,rel.closeness]]
    : [[ui.displaySleepiness,r.output.displaySleepiness,1],[ui.friction,r.core.friction,1],[ui.drift,r.core.drift]];
  $('readouts').innerHTML = fields.map(([k,v,d]) => '<span><small>'+k+'</small><b>'+num(v,d)+'</b></span>').join('');
  draw();
  drawPlane();
  $('emotions').innerHTML = EMOTION_IDS.map((id, j) => {
    const v = core.intensities[id],
      diff = v - control.output.core.intensities[id];
    return (
      '<div class="bars"><span><i class="dot" style="--c:' +
      colors[j] +
      '"></i>' +
      names[j] +
      '</span><div class="track"><span style="width:' +
      v * 100 +
      '%;background:' +
      colors[j] +
      '"></span></div><span>' +
      num(v) +
      '</span><span class="' +
      (Math.abs(diff) < 0.0005 ? 'zero' : diff > 0 ? 'pos' : 'neg') +
      '">' +
      signed(diff) +
      '</span></div>'
    );
  }).join('');
  const a = input.runtime,
    b = r.runtime,
    partner = b.activePartnerId ?? a.activePartnerId;
  const metrics = [
    [ui.learnedTrust, a.relations[partner]?.trust, b.relations[partner]?.trust],
    [ui.strain, a.relations[partner]?.strain, b.relations[partner]?.strain],
    [ui.pressureS, input.core.S, r.core.S, 1],
    [ui.friction, input.core.friction, r.core.friction, 1],
    [ui.drift, input.core.drift, r.core.drift],
    [ui.phaseOffset, a.phaseOffset, b.phaseOffset],
    [ui.stressLoad + (input.loadEnabled === false ? ' · ' + ui.disabled : ''), a.load, b.load],
    [ui.supportBuffer, a.supportBuffer, b.supportBuffer],
    [ui.partnerCloseness, a.relations[partner]?.closeness, b.relations[partner]?.closeness],
    [ui.interactions, a.relations[partner]?.interactions, b.relations[partner]?.interactions, 0],
  ];
  $('metrics').innerHTML = metrics
    .map(
      ([name, from, to, d]) =>
        '<div class="metric"><span>' +
        name +
        '</span><b><i>' +
        num(from, d) +
        ' →</i>' +
        num(to, d) +
        '</b></div>',
    )
    .join('');
  text('accepted', ui.pulseSummary.replace('{applied}', core.applied).replace('{ignored}', core.ignored));
  const effective = r.events.filter(e => e.kind !== 'localHour' && e.kind !== 'rateInterval');
  const schedule = input.intervals?.length
    ? input.intervals.length + ' ' + ui.intervals + ' · ' + ui.asleep + ' ' +
      num(input.intervals.reduce((sum, span, i, all) => sum + (span.asleep ?
        Math.max(0, span.until - Math.max(input.core.sleepAt, all[i - 1]?.until ?? 0)) : 0), 0) / 3600000, 2) + ' h'
    : word(sleepModeFor(r.events));
  const elapsed = (input.now - input.core.affectAt) / 60000;
  const path = [
    [ui.explicitInputs, input.inputs.map(describe).join(' ｜ ') || ui.noExplicitInputs],
    [
      ui.scheduleStep,
      ui.elapsed +
        ' ' +
        num(Math.max(0, elapsed), 1) +
        ' ' +
        ui.minutes +
        ' · ' +
        schedule +
        (input.plan?.zeitgeber ? ' · ' + word(input.plan.zeitgeber) : ''),
    ],
    [ui.coreEvents, effective.map(describe).join(' ｜ ') || ui.clockOnly],
    [
      ui.expressionStep,
      ui.displaySleepiness +
        ' ' +
        num(r.output.displaySleepiness, 1) +
        (r.output.relation
          ? ' · ' +
            ui.partner +
            ' ' +
            r.output.relation.partnerId.slice(0, 7) +
            ' · ' +
            word(r.output.relation.style)
          : ' · ' + ui.noPartner),
    ],
  ];
  for (const [i, item] of r.evaluations.entries()) {
    const title = item.basis === 'reported' ? ui.reported : ui.eventPrior;
    const details = [deltas(item.deltas) || ui.noCandidates];
    if (item.effectiveControl !== undefined) {
      details.push(ui.effectiveControl + ' ' + num(item.dimensions.control) + ' → ' + num(item.effectiveControl));
    }
    if (item.regulation) details.push(word(item.regulation.strategy) + ' · ' + ui.attenuation + ' ' + num(item.regulation.attenuation));
    path.splice(2 + i, 0, [
      title + ' · ' + ui.threatGain + num(item.threatGain, 2),
      details.join(' · '),
    ]);
  }
  if (r.runtime.activePartnerId) {
    const repair = r.runtime.relations[r.runtime.activePartnerId]?.repair;
    if (repair) path.push([ui.eligibleStrain, num(repair.remaining)]);
  }
  if (!keepControl) renderAppraisal(f, r);
  $('path').replaceChildren();
  for (const [title, value] of path) {
    const div = document.createElement('div');
    div.className = 'stage';
    const b = document.createElement('b'),
      p = document.createElement('p');
    b.textContent = title;
    p.textContent = value;
    div.append(b, p);
    $('path').append(div);
  }
  if ($('raw').parentNode.open) text('raw', JSON.stringify(f, null, 2));
}

function jump(i) {

  index = Math.min(frames.length - 1, Math.max(0, i));
  render();
}
let currentScenario;
function load(data, imported = false, selected) {
  const results = verifyTrace(data);

  currentScenario = imported ? null : $('scenario').value;
  archive = data;
  frames = results;
  // Use elapsed time when clocks increase. Preserve every selectable frame
  // in traces with duplicate timestamps, checkpoints or a clock rollback.
  const monotone = frames.length > 1 && data.frames.every((f, i, all) => !i || f.input.now > all[i - 1].input.now);
  fractions = data.frames.map((f,i) => monotone ? (f.input.now - data.frames[0].input.now) / framesSpan()
    : frames.length > 1 ? i / (frames.length - 1) : 0.5);
  $('error').hidden = true;

  text('description', imported ? ui.importDescription : ui.dayDescription);
  text('match', '✓　' + frames.length + ' / ' + frames.length + ' ' + ui.matched);
  const long = !imported && $('scenario').value !== 'day';
  if (long) text('description', ui.longDescription);
  $('jumpEvent').replaceChildren(new Option(ui.jump, ''));
  data.frames.forEach((frame, i) => {
    if (!frame.input.inputs.length) return;
    const time =
      framesSpan() > 86400000
        ? 'D' + Math.floor((frame.input.now - data.frames[0].input.now) / 86400000)
        : clock(frame);
    $('jumpEvent').add(new Option(time + ' · ' + describe(frame.input.inputs[0]).slice(0, 36), String(i)));
  });
  $('jumpEvent').disabled = $('jumpEvent').options.length === 1;
  $('mode').selectedIndex = long ? 2 : 0;
  setupSeries();
  jump(selected ?? (imported ? frames.length - 1 : long ? 60 : 14));
}
$('omit').onchange = () => {

  render(true);
};
function switchDemo() {
  const profile = $('profile').value || 'balanced';
  const scenario = $('scenario').value || 'repair';
  $('scenario').value = scenario;
  $('profile').value = profile;
  const preserve = currentScenario && ((currentScenario === 'day') === (scenario === 'day'));
  const prev = index;
  load(scenario === 'day' ? demo(profile) : relationshipDemo(profile, scenario === 'repair'), false, preserve ? prev : undefined);
}
$('profile').onchange = switchDemo;
$('scenario').onchange = switchDemo;
$('jumpEvent').onchange = (e) => {
  if (e.target.value !== '') jump(Number(e.target.value));
};
$('mode').onchange = () => {
  setupSeries();
  render(true);
};
$('raw').parentNode.ontoggle = () =>
  text('raw', $('raw').parentNode.open ? JSON.stringify(archive.frames[index], null, 2) : '');
$('plot').onclick = (e) => {
  const px = e.clientX - $('plot').getBoundingClientRect().left;
  const fraction = (px - plotBounds.left) / (plotBounds.right - plotBounds.left);
  jump(fractions.reduce((best, v, i) => Math.abs(v - fraction) < Math.abs(fractions[best] - fraction) ? i : best, 0));
};
$('plot').addEventListener('keydown', (e) => {
  if ($('replay').hidden || e.target.matches('input,select')) return;
  if (e.target.id === 'plot' && ['Home','End'].includes(e.key)) {
    e.preventDefault();
    jump(e.key === 'Home' ? 0 : frames.length - 1);
  } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    e.preventDefault();
    jump(index + (e.key === 'ArrowLeft' ? -1 : 1));
  }
});
$('open').onclick = () => $('file').click();
$('file').onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;

  try {
    if (file.size > MAX_TRACE_BYTES) throw new Error(ui.tooLarge);
    const data = JSON.parse(await file.text());
    load(data, true);
    if (!$('scenario').querySelector('[disabled]')) {
      const option = new Option(ui.localTrace, '');
      option.disabled = true;
      $('scenario').add(option);
    }
    $('scenario').value = '';
    if (!$('profile').querySelector('[disabled]')) {
      const option = new Option(ui.localRecord, '');
      option.disabled = true;
      $('profile').add(option);
    }
    $('profile').value = '';
  } catch (err) {
    $('error').hidden = false;
    text('error', ui.importFailure + err.message.slice(0, 160));
  }
};
$('download').onclick = () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(archive)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'psyche-flow-trace.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
switchDemo();
initSite();
new ResizeObserver(draw).observe($('plot'));

