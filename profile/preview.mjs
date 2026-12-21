// One self-contained page showing every card in light and dark at GitHub's README width.
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const config = JSON.parse(await readFile('profile/config.json', 'utf8'));
const readme = await readFile('README.md', 'utf8');
const src = async file => `data:image/svg+xml;base64,${(await readFile(file)).toString('base64')}`;

async function column(theme) {
  let html = readme.replace(/<!--.*?-->/s, '').replace(/<source[^>]*>/g, '').replaceAll('-light.svg', `-${theme}.svg`);
  for (const file of new Set(html.match(/profile\/cards\/[\w-]+\.svg/g))) html = html.replaceAll(file, await src(file));
  const unset = config.links.filter(l => !readme.includes(`link-${l.name.toLowerCase()}-`));
  const buttons = await Promise.all(unset.map(async l =>
    `<img src="${await src(`profile/cards/link-${l.name.toLowerCase()}-${theme}.svg`)}" width="23%" alt="${l.name}">`));
  const waiting = buttons.length ? `<p class="note">These buttons join the README once their links are set.</p><p align="center">${buttons.join('\n')}</p>` : '';
  return `<section class="${theme}"><div><h2>${theme === 'light' ? 'Light mode' : 'Dark mode'}</h2>${html}${waiting}</div></section>`;
}

await mkdir('profile/data', { recursive: true });
await writeFile('profile/data/preview.html', `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>GitHub profile preview</title>
<meta name="claude:search" content="Preview of a GitHub profile README made of animated cards built from small squares, shown in light mode and then dark mode at the width GitHub uses.">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
body{margin:0;font:16px/1.5 -apple-system,"Segoe UI",Helvetica,Arial,sans-serif}
section{padding:24px 16px 40px}
section>div{max-width:846px;margin:auto}
.light{background:#fff;color:#1f2328}
.dark{background:#0d1117;color:#f0f6fc}
h2{font-size:20px;margin:0 0 16px}
p{margin:0 0 16px}
img{max-width:100%;vertical-align:middle}
</style></head><body>
${await column('light')}
${await column('dark')}
</body></html>
`);
console.log('Open profile/data/preview.html in your browser.');
