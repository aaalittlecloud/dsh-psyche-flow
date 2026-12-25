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
const FEATURED_GROUPS = {
  'zh-CN': [
    ['basic', ['balanced', 'moderate'], '基础人格', '稳定起点'],
    ['western', ['hamlet', 'sherlock'], '西方名著', '经典人物'],
    ['chinese', ['cao_cao', 'wukong'], '中国名著', '熟悉的文学形象'],
    ['screen', ['gao_qi_qiang', 'zhen_huan'], '现代影视', '影视角色'],
    ['virtual', ['doraemon', 'pikachu'], '现代虚拟形象', '动画与虚拟角色'],
    ['ai', ['chatgpt_long', 'deepseek_fish'], 'AI 与网络形象', '当代网络角色'],
  ],
  en: [
    ['basic', ['balanced', 'moderate'], 'Basic personalities', 'Stable starting points'],
    ['western', ['hamlet', 'sherlock'], 'Western classics', 'Classic figures'],
    ['chinese', ['cao_cao', 'wukong'], 'Chinese classics', 'Familiar literary figures'],
    ['screen', ['spider_man', 'tony_stark'], 'Modern screen', 'Film and television'],
    ['virtual', ['elsa', 'sponge_bob'], 'Modern virtual icons', 'Animation and virtual characters'],
    ['popular', ['batman', 'pikachu'], 'Popular icons', 'Widely recognized figures'],
  ],
};
function personaDirectory(lang) {
  const en = lang === 'en';
  const columns = 4;
  const rows = FEATURED_GROUPS[lang].map(([key, ids, title, note]) => {
    const names = [...ids].sort().map(id => {
      const entry = PERSONAS[id];
      return key === 'basic' ? (BASIC_LABELS[lang][id] ?? id) : (entry.label ?? id);
    }).sort((a, b) => a.localeCompare(b, lang, { sensitivity: 'base' }));
    const cells = [`<th scope="row"><strong>${esc(title)}</strong><small>${esc(note)}</small></th>`, ...names.map(name => `<td>${esc(name)}</td>`)];
    while (cells.length < columns) cells.push('<td aria-hidden="true"></td>');
    return `<tr class="persona-category persona-${key}">${cells.join('')}</tr>`;
  }).join('');
  return `<section class="persona-directory glass" aria-labelledby="persona-directory-title"><div class="directory-heading"><div><div class="eyebrow">${en ? 'A familiar starting set' : '先从熟悉的角色开始'}</div><h3 id="persona-directory-title">${en ? 'Featured personas.' : '精选人格目录。'}</h3></div><p>${en ? 'This small set shows real names only. The full catalog remains in the reference and bundled skill. Personas provide Big Five direction presets, never persona prompts or character lines.' : '这里先展示一组熟悉的人格名称。完整列表保留在参考文档和随包技能中。人格只提供 Big Five 方向预设，不提供人格提示词或角色台词。'}</p></div><div class="persona-table-scroll"><table class="persona-directory-table"><caption>${en ? 'Featured personalities by type · names only' : '按类型精选人格 · 仅显示名称'}</caption><thead><tr><th scope="col">${en ? 'Type' : '类型'}</th><th scope="col" colspan="3">${en ? 'Persona names' : '人格名称'}</th></tr></thead><tbody>${rows}</tbody></table></div><p class="directory-note">${en ? 'The values behind these names are engineering presets. See the full catalog for every available id and vector.' : '这些名称背后是工程预设。完整人格 ID 和向量请查看全部列表。'}</p><a class="more" href="https://github.com/aaalittlecloud/dsh-psyche-flow/blob/main/docs/REFERENCE{{.zh-CN.md#16-人格|.md#16-personality}}">${en ? 'See the full persona list' : '查看完整人格列表'} ↗</a></section>`;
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

