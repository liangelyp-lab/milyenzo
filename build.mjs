import {cp,mkdir,readFile,readdir,writeFile} from 'node:fs/promises';

const file=name=>new URL(name,import.meta.url);
const text=name=>readFile(file(name),'utf8');
const base64=async name=>(await readFile(file(name))).toString('base64');
const sources={
 DATA:'data.js',MODEL:'model.js',ILLUSTRATION:'illustration.js',PHOTO:'photo.js',PHOTO_ORDER:'photo-order.js',
 CART:'cart.js',GALLERY_REQUEST:'gallery-request.js',APP:'app.js'
};
const sections=Object.fromEntries(await Promise.all(Object.entries(sources).map(async ([key,name])=>[key,await text(name)])));
// Prices and the WhatsApp number are shared with the order API through shop-config.json.
sections.DATA='const shopConfig='+JSON.stringify(JSON.parse(await text('shop-config.json')))+';\n'+sections.DATA;
// stock.json is the studio's stock list, used until the shared stock store is connected.
sections.DATA='const shopStock='+JSON.stringify(JSON.parse(await text('stock.json')))+';\n'+sections.DATA;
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
 writeFile(file('dist/admin.html'),(await text('admin.template')).replace('/*__DATA__*/',()=>sections.DATA)),
 cp(file('icons/'),file('dist/icons/'),{recursive:true}),
 cp(file('manifest.webmanifest'),file('dist/manifest.webmanifest')),
]);
