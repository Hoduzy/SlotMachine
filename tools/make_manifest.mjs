// assets/ 폴더의 파일 목록을 assets/manifest.json 으로 만든다. (정적 호스팅은 폴더 목록을 못 줘서, 없는 파일을 요청해 404 가 나지 않도록)
// 에셋(이미지·모델·텍스처·소리 mp3/ogg)을 추가하거나 지운 뒤에는:  npm run manifest
import { readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
const root = new URL('../assets/', import.meta.url).pathname;
const files = [];
(function walk(dir) {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) { if (n !== 'originals' && n !== 'raw') walk(p); continue; }
    const rel = 'assets/' + relative(root, p).split(sep).join('/');
    if (/\.(png|jpg|jpeg|glb|mp3|ogg|wav|woff2?|ttf)$/i.test(n)) files.push(rel);
  }
})(root);
files.sort();
writeFileSync(join(root, 'manifest.json'), JSON.stringify({ files }, null, 1) + '\n');
console.log(files.length + '개 파일 → assets/manifest.json');
