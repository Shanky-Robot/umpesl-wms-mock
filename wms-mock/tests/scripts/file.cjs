const { chromium } = require('/opt/node22/lib/node_modules/playwright');
(async()=>{const b=await chromium.launch({executablePath:'/usr/bin/google-chrome'});const p=await b.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error')errs.push(m.text())});
await p.goto('file:///home/user/work/cortex-base/wms-mock/dist-file/index.html#/login');await p.waitForTimeout(1500);
await p.fill('#em','fe.jhansi@demo.umpesl.in');await p.fill('#pw','Demo@1234');await p.click('button[type=submit]');await p.waitForTimeout(1500);
console.log(p.url(), await p.evaluate(()=>document.body.innerText.slice(0,300)));console.log(errs.slice(0,5).join('\n'));await b.close();})();
