// Build standalone bilingual pages for GitHub Pages and offline use.
import { build } from 'esbuild';
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { messagesFor } from '../website/lab/i18n.mjs';

import { trustChart } from '../website/trust-chart.mjs';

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
    const page = template.replace('/* SWITCH */',toggle).replace('{{lang}}',lang)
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

