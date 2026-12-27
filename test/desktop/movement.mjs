// In and out of fullscreen in every way, one film for each: how it ended, and what page and desktop said.
import { start, video, key, sleep, sh, rec, focus } from "./browser.mjs"; const kind = process.env.KIND;
const b = await start(kind); await video(b, process.env.URL); console.log(kind, sh("hyprctl clients -j | jq -c '.[]|[.class,.pid,.at,.size]'"));
console.log("page", await b.ev("[innerWidth,innerHeight,window.mozInnerScreenX,window.mozInnerScreenY,document.hasFocus(),navigator.userActivation?.isActive].join()"));
const twitch = /twitch/.test(process.env.URL ?? ""), sel = twitch ? '[data-a-target=player-fullscreen-button]' : '.ytp-fullscreen-button';
const button = async () => { const r = JSON.parse(await b.ev(`(r=>JSON.stringify([r.x+r.width/2,r.y+r.height/2]))(document.querySelector('${sel}').getBoundingClientRect())`)); await b.click(...r); };
const wake = async () => { await b.move(300, 200); await sleep(100); await b.move(320, 220); await sleep(300); };
const f = () => key("f"), esc = () => key("esc");
const state = async () => ({ full: await b.ev("!!document.fullscreenElement"), hypr: sh(`hyprctl activewindow -j | jq -r .fullscreen`), said: await b.ev("__m.splice(0).join()"), left: await b.ev("document.querySelectorAll('[data-sf-up],[data-sf-mark]').length"), t: await b.ev("document.querySelector('video').currentTime.toFixed(1)") });
const cases = { "in-key": [[f], true], "out-key": [[f], false], "in-button": [[button], true], "out-button": [[button], false], "in2": [[f], true], "out-esc": [[esc], false],
  "turn-in": [[f, 230, f], false], "turn-in-esc": [[f, 230, esc], false], "in3": [[f], true], "turn-out": [[f, 230, f], true], "out-esc2": [[esc], false], "in4": [[f], true], "esc-twice": [[esc, 260, esc], false] };
if (twitch) { const c = { "tw-in": [[f], true], "tw-esc": [[esc], false], "tw-btn-in": [[button], true], "tw-btn-out": [[button], false], "tw-turn": [[f, 230, f], false], "tw-in2": [[f], true], "tw-out": [[f], false] }; for (const k in cases) delete cases[k]; Object.assign(cases, c); }
const only = process.env.ONLY?.split(","); let bad = 0;
for (const [name, [steps, want]] of Object.entries(cases)) { if (only && !only.includes(name)) continue; if (/button|btn/.test(name)) await wake(); const r = await rec(`${name}`, 1.6, steps); await sleep(1300); const s = await state(), ok = s.full === want && (s.hypr !== "0") === want && s.left === 0 && /done/.test(s.said) && !/no/.test(s.said); bad += !ok;
  console.log(ok ? "ok  " : "BAD ", name, JSON.stringify(s), r); if (s.full !== want) { key("f"); await sleep(2500); await b.ev("__m.splice(0)"); } }
console.log("bad", bad, "covered after ms", await b.ev("__t.join()")); await b.close(); process.exit(bad ? 1 : 0);
