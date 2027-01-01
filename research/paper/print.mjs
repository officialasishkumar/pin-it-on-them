// node research/paper/print.mjs: paper.html to a PDF, and a picture of each page to look at.
import { chromium } from "playwright-core";
const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--mute-audio"] }), page = await browser.newPage({ viewport: { width: 794, height: 1123 }, deviceScaleFactor: 1.6 });
await page.goto(new URL("paper.html", import.meta.url).href); await page.evaluate(() => document.fonts.ready);
await page.pdf({ path: new URL("the-doubt-stays-in-the-chat.pdf", import.meta.url).pathname, preferCSSPageSize: true, printBackground: true });
if (process.argv[2]) { let i = 1; for (const section of await page.$$("section")) await section.screenshot({ path: `${process.argv[2]}/page-${i++}.png` }); }
console.log(await page.evaluate(() => [...document.querySelectorAll("section")].map(s => [s.scrollHeight - s.clientHeight, Math.round(s.querySelector(".foot").getBoundingClientRect().top - [...s.children].filter(c => !c.classList.contains("foot")).at(-1).getBoundingClientRect().bottom)])));
await Promise.race([browser.close(), new Promise(done => setTimeout(done, 1500))]); process.exit(0);
