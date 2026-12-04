import {cp,mkdir,readFile,readdir,writeFile} from 'node:fs/promises';

const file=name=>new URL(name,import.meta.url);
const text=name=>readFile(file(name),'utf8');
const base64=async name=>(await readFile(file(name))).toString('base64');
const sources={
 DATA:'data.js',MODEL:'model.js',ILLUSTRATION:'illustration.js',PHOTO:'photo.js',PHOTO_ORDER:'photo-order.js',
 CART:'cart.js',GALLERY_REQUEST:'gallery-request.js',APP:'app.js'
};
const sections=Object.fromEntries(await Promise.all(Object.entries(sources).map(async ([key,name])=>[key,await text(name)])));
// Mily's size sheet (sizes.json): listed stickers come in S and M print widths, in inches.
// Each size keeps the sticker's proportions; a second print, if any, is used for M.
{
 const sizes=JSON.parse(await text('sizes.json'));
 const lines=sections.DATA.split('\n'),at=lines.findIndex(line=>line.startsWith('const inventory='));
 const inventory=JSON.parse(lines[at].slice('const inventory='.length).replace(/;\s*$/,''));
 const byId=new Map(inventory.map(row=>[row.id,row]));
 for(const [name,entry] of Object.entries(sizes)){
  if(name.startsWith('_'))continue;
  for(const id of entry.ids){
   const row=byId.get(String(id));
   if(!row)throw Error('sizes.json: no sticker '+id+' for '+name);
   const widths=[['Small',entry.S],['Medium',entry.M]].filter(([,w])=>Number.isFinite(w));
   row.variants=widths.map(([label,inches],k)=>{
    const art=row.variants[Math.min(k,row.variants.length-1)],w=Math.round(inches*254)/10;
    return {...art,id:row.id+(k?'m':''),w,h:Math.round(w*art.h/art.w*10)/10,label,measured:true};
   });
  }
 }
 lines[at]='const inventory='+JSON.stringify(inventory)+';';
 sections.DATA=lines.join('\n');
}
// Prices and the WhatsApp number are shared with the order API through shop-config.json.
sections.DATA='const shopConfig='+JSON.stringify(JSON.parse(await text('shop-config.json')))+';\n'+sections.DATA;
// stock.json is the studio's stock list, used until the shared stock store is connected.
sections.DATA='const shopStock='+JSON.stringify(JSON.parse(await text('stock.json')))+';\n'+sections.DATA;
// tokens.css holds the design system; editor.css only uses its variables.
sections.STYLE=((await text('tokens.css'))+'\n'+(await text('editor.css'))).replace('/*__FONT__*/',await base64('Mylienzo-Manuscrita.ttf'));
sections.TOKENS=JSON.stringify([...(await text('tokens.css')).matchAll(/^\s*(--[\w-]+):([^;]+);(?:[ \t]*\/\*\s*(.*?)\s*\*\/)?/gm)].map(([,name,value,note])=>[name,value.trim(),note||'']));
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
 writeFile(file('dist/styleguide.html'),(await text('styleguide.template')).replace(/\/\*__(STYLE|TOKENS)__\*\//g,(_,key)=>sections[key])),
 writeFile(file('dist/admin.html'),(await text('admin.template')).replace('/*__DATA__*/',()=>sections.DATA)),
 cp(file('icons/'),file('dist/icons/'),{recursive:true}),
 cp(file('promo/'),file('dist/promo/'),{recursive:true}).catch(error=>{if(error.code!=='ENOENT')throw error;}),
 cp(file('manifest.webmanifest'),file('dist/manifest.webmanifest')),
]);
