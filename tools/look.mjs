// Screenshots through a headless browser: node tools/look.mjs out-prefix [url] [steps.js]
import { chromium } from "playwright-core";
import { readFileSync } from "node:fs";
const [out, url = "http://localhost:5199/", steps, size = "wide"] = process.argv.slice(2);
const sizes = { wide: [1440, 810, 1], phone: [390, 844, 2] };
const [width, height, scale] = sizes[size];
const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--mute-audio", "--use-angle=metal", "--enable-gpu"] });
const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale, isMobile: size === "phone", hasTouch: size === "phone" });
page.on("console", m => { if (["error", "warning"].includes(m.type())) console.log(m.type(), m.text().slice(0, 300)); });
page.on("pageerror", e => console.log("PAGE ERROR", e.message, e.stack?.slice(0, 400)));
await page.goto(url);
const shot = name => page.screenshot({ path: `${out}-${name}.png` });
const wait = ms => page.waitForTimeout(ms);
const AsyncFunction = (async () => {}).constructor;
await new AsyncFunction("page", "shot", "wait", steps ? readFileSync(steps, "utf8") : "await wait(3500); await shot('1');")(page, shot, wait);
await Promise.race([browser.close(), new Promise(done => setTimeout(done, 1500))]);
process.exit(0);
