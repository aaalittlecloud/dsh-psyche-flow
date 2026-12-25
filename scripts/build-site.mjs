// Build standalone bilingual pages for GitHub Pages and offline use.
import { build } from 'esbuild';
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { messagesFor } from '../website/lab/i18n.mjs';

import { trustChart } from '../website/trust-chart.mjs';
import { PERSONAS, PERSONA_GROUPS } from '../lib/persona.mjs';

const read = path => readFile(path, 'utf8');
const { version } = JSON.parse(await read('package.json'));

const theme = await read('website/theme.js');
const common = await read('website/theme.css');
const toggle = `<button id="theme" data-mode="auto" aria-label="{{主题|Theme}}"><svg viewBox="0 0 24 24" aria-hidden="true">
<g class="auto"><circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 0 0 18Z" fill="currentColor"/></g>
<path class="dark" d="M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11Z"/>
<g class="light"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1"/></g>
</svg><output aria-live="polite"></output></button>`;
await mkdir('dist/site', { recursive: true });
const cloud = await read('website/cloud.svg');
await writeFile('dist/site/cloud.svg', cloud);
await cp('website/chat', 'dist/site/chat', { recursive: true });
const chart = trustChart();
const BASIC_LABELS = {
  'zh-CN': {
    moderate: '适中', balanced: '平衡', resilient: '韧性', reactive: '敏感', steady: '稳重', sensitive: '高敏感',
    optimistic: '乐观', calm: '平静', bold: '大胆', gentle: '温和', curious: '好奇', diligent: '勤勉',
    sociable: '社交', withdrawn: '内向', emotional: '感受型', fiery: '热烈', composed: '沉着', adventurous: '冒险',
  },
  en: {
    moderate: 'Moderate', balanced: 'Balanced', resilient: 'Resilient', reactive: 'Reactive', steady: 'Steady', sensitive: 'Sensitive',
    optimistic: 'Optimistic', calm: 'Calm', bold: 'Bold', gentle: 'Gentle', curious: 'Curious', diligent: 'Diligent',
    sociable: 'Sociable', withdrawn: 'Withdrawn', emotional: 'Emotional', fiery: 'Fiery', composed: 'Composed', adventurous: 'Adventurous',
  },
};
const esc = value => String(value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const trait = value => `${value > 0 ? '+' : ''}${Number(value).toFixed(2)}`;
function personaDirectory(lang) {
  const en = lang === 'en';
  const groups = [
    ['basic', en ? 'Basic personalities' : '基础人格', en ? 'Stable Big Five starting points and adjective presets' : '稳定的 Big Five 起点与形容词预设'],
    ['character', en ? 'Character personalities' : '角色人格', en ? 'Named creative portraits with illustrative vectors' : '使用真实名称的创作型人格画像，向量仅作方向示意'],
  ];
  const rows = groups.map(([key, title, note]) => {
    const header = `<tr class="persona-group"><th colspan="7">${esc(title)}<small>${esc(note)}</small></th></tr>`;
    const body = PERSONA_GROUPS[key].map(id => {
      const entry = PERSONAS[id];
      const name = key === 'basic' ? (BASIC_LABELS[lang][id] ?? id) : (entry.label ?? id);
      const vector = entry.vector;
      return `<tr><th scope="row">${esc(name)}</th><td><code>${esc(id)}</code></td>${['openness', 'conscientiousness', 'extraversion', 'agreeableness', 'neuroticism'].map(key => `<td><span class="trait-value" title="${esc(trait(vector[key]))}">${esc(trait(vector[key]))}</span></td>`).join('')}</tr>`;
    }).join('');
    return header + body;
  }).join('');
  return `<section class="persona-directory glass" aria-labelledby="persona-directory-title"><div class="directory-heading"><div><div class="eyebrow">${en ? 'One table, every personality' : '一张表，完整人格目录'}</div><h3 id="persona-directory-title">${en ? 'Choose a direction, never a prompt.' : '选择表达方向，不加载人格提示词。'}</h3></div><p>${en ? 'Every entry resolves to a Big Five vector. The page uses real character names for readability, while the model and configuration use the lowercase English id shown beside each name.' : '每个条目最终都解析为 Big Five 向量。网页直接显示角色真实名称，模型与配置使用名称旁的英文小写 id。人格只提供数值方向，不提供角色台词或人格提示词。'}</p></div><div class="persona-table-scroll"><table class="persona-directory-table"><caption>${en ? 'Directional vectors · O openness · C conscientiousness · E extraversion · A agreeableness · N neuroticism' : '方向性向量 · O 开放性 · C 尽责性 · E 外向性 · A 宜人性 · N 神经质'}</caption><thead><tr><th scope="col">${en ? 'Display name' : '显示名称'}</th><th scope="col">ID</th><th scope="col">O</th><th scope="col">C</th><th scope="col">E</th><th scope="col">A</th><th scope="col">N</th></tr></thead><tbody>${rows}</tbody></table></div><p class="directory-note">${en ? 'Personality vectors are illustrative engineering presets. They adjust expression and appraisal tendencies, never facts, permissions or a real person’s psychology.' : '人格向量是工程预设的方向性示意，只调节表达和评价倾向，不替模型编写台词，不改变权限，也不用于判断真人心理。'}</p></section>`;
}
for (const lab of [false]) {
  const dir = lab ? 'website/lab' : 'website';
  const template = (await read(dir + '/index.html'))
    .replace('<!-- CLOUD -->', () => cloud.replace('<svg ', '<svg aria-hidden="true" '))
    .replace('<!-- TRUST -->', () => chart);
  const style = await read(dir + '/style.css');
  for (const lang of ['zh-CN','en']) {
    const en = lang === 'en';
    const name = lab ? (en ? 'lab' : 'lab-zh') : (en ? 'index' : 'zh');
    const { outputFiles } = await build({
      entryPoints: [dir + (lab ? '/app.mjs' : '/home.mjs')],
      define: lab ? {
        __DASHBOARD_MESSAGES__: JSON.stringify(messagesFor(lang)),
      } : {},
      bundle:true, write:false, platform:'browser', target:'es2022', minify:true, legalComments:'none',
    });
    const page = template.replace('<!-- PERSONA_DIRECTORY -->', () => personaDirectory(lang))
      .replace('/* SWITCH */',toggle).replace('{{lang}}',lang)
      .replace('{{version}}',version).replace(/\{\{([^|{}]+)\|([^{}]+)\}\}/g,(_,zh,english)=>en ? english : zh);
    if (page.includes('{{')) throw new Error('Incomplete translation');
    const html = page.replace('/* CSS */',()=>style+'\n'+common)
      .replace('/* THEME */',()=>theme)
      .replace('/* JS */',()=>outputFiles[0].text.replace(/<\/script/gi,'<\\/script'));
    await writeFile('dist/site/'+name+'.html',html);
  }
}

// Preserve previously published English bookmarks, including #research.
for (const [old, target] of [['en','index'], ['lab-en','lab']]) {
  const redirect = `<!doctype html><html lang="en"><meta charset="utf-8"><title>PsycheFlow</title>
<script>location.replace('./${target}.html'+location.search+location.hash)</script>
<a href="./${target}.html">PsycheFlow</a></html>`;
  await writeFile('dist/site/'+old+'.html',redirect);
}

