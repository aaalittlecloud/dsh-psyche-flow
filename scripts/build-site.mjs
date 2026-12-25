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
const FEATURED_PERSONAS = {
  'zh-CN': [
    'balanced', 'batman', 'cao_cao', 'chatgpt_long', 'data', 'deepseek_fish',
    'doraemon', 'duolingo', 'garfield', 'gojo', 'hamlet', 'li_yun_long',
    'luo_tianyi', 'mario', 'moderate', 'naruto', 'neo', 'pikachu', 'sherlock',
    'spider_man', 'sponge_bob', 'superman', 'tony_stark', 'wukong', 'zhen_huan',
  ],
  en: [
    'balanced', 'batman', 'cao_cao', 'chatgpt_long', 'data', 'deepseek_fish',
    'doraemon', 'elsa', 'garfield', 'gojo', 'hamlet', 'mario', 'moderate', 'naruto', 'neo',
    'pikachu', 'sherlock', 'sponge_bob', 'spider_man', 'superman', 'tony_stark',
    'walter_white', 'wednesday', 'wukong', 'zelda',
  ],
};
const FEATURED_NAMES = {
  'zh-CN': {
    balanced: '平衡', moderate: '适中', batman: '蝙蝠侠', cao_cao: '曹操', chatgpt_long: 'ChatGPT 龙娘',
    data: 'Data', deepseek_fish: '蓝色大肥鱼', doraemon: '哆啦A梦', duolingo: '多邻国 Duo', garfield: '加菲猫',
    gojo: '五条悟', hamlet: 'Hamlet', li_yun_long: '李云龙', luo_tianyi: '洛天依', mario: '马里奥',
    naruto: '鸣人', neo: 'Neo', pikachu: '皮卡丘', sherlock: 'Sherlock Holmes', spider_man: '蜘蛛侠',
    sponge_bob: '海绵宝宝', superman: '超人', tony_stark: '钢铁侠', wukong: '孙悟空', zelda: 'Zelda', zhen_huan: '甄嬛',
  },
  en: {
    balanced: 'Balanced', moderate: 'Moderate', batman: 'Batman', cao_cao: 'Cao Cao', chatgpt_long: 'ChatGPT',
    data: 'Data', deepseek_fish: 'DeepSeek', doraemon: 'Doraemon', elsa: 'Elsa', garfield: 'Garfield', gojo: 'Satoru Gojo',
    hamlet: 'Hamlet', mario: 'Mario', naruto: 'Naruto Uzumaki', neo: 'Neo', pikachu: 'Pikachu',
    sherlock: 'Sherlock Holmes', sponge_bob: 'SpongeBob', spider_man: 'Spider-Man', superman: 'Superman',
    tony_stark: 'Tony Stark', walter_white: 'Walter White', wednesday: 'Wednesday Addams', wukong: 'Sun Wukong', zelda: 'Zelda',
  },
};
function personaDirectory(lang) {
  const en = lang === 'en';
  const columns = 5;
  const names = FEATURED_PERSONAS[lang].map(id => FEATURED_NAMES[lang][id] ?? PERSONAS[id]?.label ?? id)
    .sort((a, b) => a.localeCompare(b, lang, { sensitivity: 'base' }));
  const rows = [];
  for (let i = 0; i < names.length; i += columns) rows.push(`<tr>${names.slice(i, i + columns).map(name => `<td>${esc(name)}</td>`).join('')}</tr>`);
  return `<section class="persona-directory glass" aria-labelledby="persona-directory-title"><div class="directory-heading"><div><div class="eyebrow">${en ? 'A familiar starting set' : '先从熟悉的人格开始'}</div><h3 id="persona-directory-title">${en ? 'Featured personas.' : '精选人格。'}</h3></div><p>${en ? 'This larger set shows familiar names only. The full catalog remains in the reference and bundled skill. Personas provide Big Five direction presets, never persona prompts or character lines.' : '这里展示一组更丰富的熟悉人格名称。完整列表保留在参考文档和随包技能中。人格只提供 Big Five 方向预设，不提供人格提示词或角色台词。'}</p></div><div class="persona-table-scroll"><table class="persona-directory-table"><caption>${en ? 'Featured personas · names only' : '精选人格 · 仅显示名称'}</caption><tbody>${rows.join('')}</tbody></table></div><p class="directory-note">${en ? 'The values behind these names are engineering presets. See the full catalog for every available id and vector.' : '这些名称背后是工程预设。完整人格 ID 和向量请查看全部列表。'}</p><a class="more" href="https://github.com/aaalittlecloud/dsh-psyche-flow/blob/main/docs/REFERENCE{{.zh-CN.md#16-人格|.md#16-personality}}">${en ? 'See the full persona list' : '查看完整人格列表'} ↗</a></section>`;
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

