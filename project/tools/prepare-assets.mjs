import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const assets = fileURLToPath(new URL('../app/src/main/assets/', import.meta.url));
const context = vm.createContext({ window: {} });

for (const file of ['recipes.js', 'photos.js']) {
  const source = await readFile(join(assets, 'js', file), 'utf8');
  vm.runInContext(source, context, { filename: file });
}

const { RECIPES, PHOTOS } = context.window;
const ids = new Set(RECIPES.map(recipe => recipe.id));
if (ids.size !== RECIPES.length || Object.keys(PHOTOS).length !== ids.size) {
  throw new Error('Expected one image per recipe and unique recipe IDs.');
}

for (const id of ids) {
  if (!/^[a-z0-9_]+$/.test(id)) throw new Error('Invalid recipe ID: ' + id);
  const expected = 'images/' + id + '.webp';
  if (PHOTOS[id]?.file !== expected || PHOTOS[id].generated !== true) {
    throw new Error('Missing generated image entry for ' + id);
  }
  const image = await readFile(join(assets, expected));
  if (image.length < 20 || image.toString('ascii', 0, 4) !== 'RIFF' ||
      image.toString('ascii', 8, 12) !== 'WEBP' || image.readUInt32LE(4) !== image.length - 8) {
    throw new Error('Invalid WebP: ' + expected);
  }
}

const fonts = await readFile(join(assets, 'css', 'fonts.css'), 'utf8');
const fontFiles = [...fonts.matchAll(/url\(["']?\.\.\/fonts\/([\w-]+\.woff2)["']?\)/g)];
if (!fontFiles.length || fontFiles.length !== [...fonts.matchAll(/url\(/g)].length || /@import\b/.test(fonts)) {
  throw new Error('Expected only local WOFF2 fonts.');
}
for (const [, filename] of fontFiles) {
  const font = await readFile(join(assets, 'fonts', filename));
  if (font.toString('ascii', 0, 4) !== 'wOF2') throw new Error('Invalid WOFF2: ' + filename);
}

const stepMap = {};
for (const file of (await readdir(join(assets, 'steps'))).sort()) {
  const match = /^([a-z0-9_]+)-(\d+)\.(jpe?g|png|webp)$/i.exec(file);
  if (!match || !ids.has(match[1])) continue;
  const [, id, step] = match;
  (stepMap[id] ||= {})[Number(step)] = 'steps/' + file;
}

await writeFile(join(assets, 'js', 'step-photos.js'), 'window.STEP_PHOTOS = ' + JSON.stringify(stepMap, null, 2) + ';\n');
console.log(ids.size + ' WebP images, ' + fontFiles.length + ' local fonts');
