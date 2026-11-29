import {cp,mkdir,readFile,readdir,writeFile} from 'node:fs/promises';

const file=name=>new URL(name,import.meta.url);
const text=name=>readFile(file(name),'utf8');
const base64=async name=>(await readFile(file(name))).toString('base64');
const sources={
 DATA:'data.js',MODEL:'model.js',ILLUSTRATION:'illustration.js',PHOTO:'photo.js',PHOTO_ORDER:'photo-order.js',
 CART:'cart.js',GALLERY_REQUEST:'gallery-request.js',APP:'app.js'
};
const sections=Object.fromEntries(await Promise.all(Object.entries(sources).map(async ([key,name])=>[key,await text(name)])));
sections.STYLE=(await text('editor.css')).replace('/*__FONT__*/',await base64('Mylienzo-Manuscrita.ttf'));
sections.ORT_MODULE=(await text('vendor/ort.wasm.min.js')).split('//# sourceMappingURL=')[0];
sections.ORT_WASM=await base64('vendor/ort-wasm-simd.wasm');
sections.FOREGROUND_MODEL=await base64('vendor/u2netp.onnx');
const licenses=(await readdir(file('vendor/'))).filter(name=>name.endsWith('.txt')).sort();
const notice=(await Promise.all(licenses.map(name=>text('vendor/'+name)))).join('\n\n').replaceAll('-->','-- >');

const template=await text('index.template');
const html=template
 .replace('<!-- THIRD_PARTY_LICENSES -->',()=>'<!--\n'+notice+'\n-->')
 .replace(/\/\*__([A-Z_]+)__\*\//g,(_,key)=>{
  if(!Object.hasOwn(sections,key))throw Error('Unexpected template section '+key);
  return sections[key];
 });
await mkdir(file('dist/'),{recursive:true});
await Promise.all([
 writeFile(file('dist/index.html'),html),
 cp(file('icons/'),file('dist/icons/'),{recursive:true}),
 cp(file('manifest.webmanifest'),file('dist/manifest.webmanifest')),
]);
