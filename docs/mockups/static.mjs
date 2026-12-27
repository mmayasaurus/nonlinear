// Local look only: fills in the template values so a plain browser can show each artboard.
import fs from 'fs';
const dir='project/', out='static/'; fs.mkdirSync(out,{recursive:true});
globalThis.DCLogic=class{constructor(p){this.props=p||{}}setState(){}};
const get=(o,p)=>p.trim().split('.').reduce((a,k)=>a==null?a:a[k],o);
function render(name,props={},state={}){
  const src=fs.readFileSync(dir+name+'.dc.html','utf8');
  const js=src.match(/<script type="text\/x-dc"[^>]*>([\s\S]*?)<\/script>/)[1];
  const C=new Function(js+';return Component')(); const c=new C(props); c.props=props; Object.assign(c.state??={},state);
  const v=c.renderVals(); const helmet=src.match(/<helmet>([\s\S]*?)<\/helmet>/)[1];
  let body=src.slice(src.indexOf('</helmet>')+9,src.indexOf('</x-dc>')); const miss=new Set();
  for(let q;q!==body;){q=body;body=body.replace(/<sc-if value="\{\{([^}]*)\}\}"[^>]*>((?:(?!<sc-if)[\s\S])*?)<\/sc-if>/g,(x,p,z)=>get(v,p)?z:'')} body=body.replace(/ on[A-Z]\w+="\{\{[^}]*\}\}"/g,'').replace(/\{\{([^}]*)\}\}/g,(m,p)=>{const r=get(v,p);if(r===undefined)miss.add(p);return r});
  body=body.replace(/<dc-import name="(\w+)" theme="([^"]*)" mode="([^"]*)" icons="([^"]*)"[^>]*><\/dc-import>/g,(m,n,t,o,i)=>render(n,{theme:t,mode:o,icons:i}).body);
  if(miss.size)console.log(name,'missing',[...miss]); return {helmet,body};
}
const page=(n,r)=>fs.writeFileSync(out+n+'.html',`<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width">${r.helmet}${r.body}<script>document.querySelectorAll('select[value]').forEach(s=>s.value=s.getAttribute('value'))</script>`);
for(const f of fs.readdirSync(dir).filter(f=>f.endsWith('.dc.html'))){const n=f.slice(0,-8);page(n,render(n))}
page('Appearance-yours',render('Appearance',{}, {theme:'Madder',mode:'Dark',icons:'Yarn'}));page('Appearance-custom',render('Appearance',{}, {c:{l:{panel:'#EAF4F1',side:'#CFE6DF',ink:'#12312A',acc:'#0E6B57'},d:{}}}));page('Appearance-faint',render('Appearance',{}, {c:{l:{ink:'#B9C4C0'},d:{}}}));
page('Docs-dark',render('Docs',{theme:'Fleece',mode:'Dark',icons:'Stamp'}));page('Mockup-dark',render('Mockup',{theme:'Indigo',mode:'Dark'}));
page('UsageFull-account',render('UsageFull',{}, {by:'account'}));page('UsageAccounts-agent',render('UsageAccounts',{}, {by:'agent'}));
page('Appearance-fonts',render('Appearance',{}, {f:{all:'Atkinson Hyperlegible Next',head:'Shantell Sans',side:'Nunito',list:'',read:'Literata',btn:'Lexend',code:'Atkinson Hyperlegible Mono'}}));
console.log(fs.readdirSync(out).length,'pages');
