const { chromium } = (() => { try { return require('@playwright/test') } catch { return require('/opt/node22/lib/node_modules/playwright') } })();
(async()=>{const b=await chromium.launch((process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}));const p=await b.newPage({viewport:{width:1280,height:800}});const errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error')errs.push(m.text())});
const base='file:///home/user/work/cortex-base/wms-mock/dist-file/index.html#';
await p.goto(base+'/login');await p.waitForTimeout(1500);
await p.fill('#em','de@demo.umpesl.in');await p.fill('#pw','Demo@1234');await p.click('button[type=submit]');await p.waitForTimeout(900);await p.keyboard.type('123456');await p.waitForTimeout(1500);
console.log('after login', p.url());
await p.goto(base+'/gis');await p.waitForTimeout(4000);
const map=await p.evaluate(()=>{const c=document.querySelector('.maplibregl-canvas');return c?{w:c.width,h:c.height}:null});
console.log(map?'PASS map canvas on file:// '+JSON.stringify(map):'FAIL no map canvas on file://');
for(const [r,t] of [['/alarms','Alarm console'],['/water-balance','NRW overview']]){await p.goto(base+r);await p.waitForTimeout(2000);const ok=(await p.locator('body').innerText()).includes(t);console.log((ok?'PASS ':'FAIL ')+r+' on file://')}
console.log(errs.length?'FAIL console errors:\n'+errs.slice(0,5).join('\n'):'PASS no console errors');await b.close();})();
