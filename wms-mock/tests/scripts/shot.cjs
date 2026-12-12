const { chromium } = (() => { try { return require('@playwright/test') } catch { return require('/opt/node22/lib/node_modules/playwright') } })();
(async()=>{const b=await chromium.launch((process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}));const p=await b.newPage({viewport:{width:1280,height:800}});const base='http://localhost:5199';
const errs=[];p.on('pageerror',e=>errs.push('PAGEERR '+e.message));p.on('console',m=>{if(m.type()==='error'&&!/Failed to load resource/.test(m.text()))errs.push('CONSOLE '+m.text())});
await p.goto(base+'/login');await p.waitForTimeout(800);await p.fill('#em',process.env.U||'sa@demo.umpesl.in');await p.fill('#pw','Demo@1234');await p.click('button[type=submit]');await p.waitForTimeout(900);if(!/dashboard/.test(p.url())){await p.keyboard.type('123456');await p.waitForTimeout(1200);}
const list=process.argv.slice(2);for(const [i,r] of list.entries()){await p.goto(base+r);await p.waitForTimeout(+process.env.W||1800);await p.screenshot({path:'/tmp/shots/x'+i+'.png'});}
console.log(errs.join('\n'));await b.close()})();
