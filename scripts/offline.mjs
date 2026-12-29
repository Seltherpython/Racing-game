import {readFile,writeFile} from 'node:fs/promises';
let html=await readFile('dist/index.html','utf8');
const js=html.match(/<script type="module"[^>]*src="([^" ]+)"[^>]*><\/script>/),css=html.match(/<link rel="stylesheet"[^>]*href="([^" ]+)"[^>]*>/);
if(!js||!css)throw new Error('Expected Vite single-entry build');
const [code,styles,art,license]=await Promise.all([readFile('dist'+js[1],'utf8'),readFile('dist'+css[1],'utf8'),readFile('public/harbor.jpg'),readFile('node_modules/three/LICENSE','utf8')]);
html=html.replace(js[0],()=>`<script type="module">${code.replace(/<\/script/gi,'<\\/script')}</script>`).replace(css[0],()=>`<style>${styles.replace('/harbor.jpg',`data:image/jpeg;base64,${art.toString('base64')}`)}</style>`);
await writeFile('dist/nightshift-realistic.html',html+`\n<!-- Three.js license:\n${license.replace(/--/g,'- -')}\n-->\n`);
