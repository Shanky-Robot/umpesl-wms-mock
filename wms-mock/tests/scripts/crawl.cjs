const { chromium } = (() => { try { return require('@playwright/test') } catch { return require('/opt/node22/lib/node_modules/playwright') } })();
const screens=require('/home/user/work/cortex-base/wms-mock/mock/screens.json').screens;
(async()=>{const b=await chromium.launch((process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}));const p=await b.newPage({viewport:{width:1280,height:800}});
let errs=[];p.on('pageerror',e=>errs.push('PAGEERR '+e.message));p.on('console',m=>{if(m.type()==='error')errs.push('CONSOLE '+m.text())});
const base='http://localhost:5199';
await p.goto(base+'/login');await p.waitForTimeout(800);await p.fill('#em',process.argv[2]||'sa@demo.umpesl.in');await p.fill('#pw','Demo@1234');await p.click('button[type=submit]');await p.waitForTimeout(800);
if(await p.$('input[aria-label="Six-digit code"]')){await p.fill('input[aria-label="Six-digit code"]','123456');await p.waitForTimeout(1200);}
const bad=[];let hs=0;
for(const s of screens){errs=[];await p.goto(base+s.route);await p.waitForTimeout(350);
 const t=await p.evaluate(()=>({nf:document.body.innerText.includes('404 · Page not found'),fb:document.body.innerText.includes('403 · Access denied'),id:document.querySelector('[data-screen-id]')?.getAttribute('data-screen-id'),hs:document.documentElement.scrollWidth>window.innerWidth+1}));
 if(t.hs)hs++;
 if(t.nf||t.fb||errs.length||!t.id)bad.push([s.id,s.route,JSON.stringify(t),errs.slice(0,2).join(' | ')]);}
console.log('screens',screens.length,'bad',bad.length,'hscroll',hs);bad.slice(0,40).forEach(x=>console.log(x.join('  ')));await b.close();})();
