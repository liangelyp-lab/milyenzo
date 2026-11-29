import { mkdir, readFile, writeFile } from 'node:fs/promises';

const source = (filename) => new URL(filename, import.meta.url);
const [template, stylesheet, font, data, model, cart, app] = await Promise.all([
  readFile(source('index.template'), 'utf8'),
  readFile(source('editor.css'), 'utf8'),
  readFile(source('Mylienzo-Manuscrita.ttf')),
  readFile(source('data.js'), 'utf8'),
  readFile(source('model.js'), 'utf8'),
  readFile(source('cart.js'), 'utf8'),
  readFile(source('app.js'), 'utf8'),
]);

const css = stylesheet.replace('/*__FONT__*/', font.toString('base64'));
const sections = { STYLE: css, DATA: data, MODEL: model, CART: cart, APP: app };
const html = template.replace(/\/\*__(STYLE|DATA|MODEL|CART|APP)__\*\//g, (_, name) => sections[name]);

const dist = source('dist/');
await mkdir(dist, { recursive: true });
await writeFile(new URL('index.html', dist), html);
