// In and out of fullscreen in every way, one film for each: how it ended, and what page and desktop said.
import { start, video, key, sleep, sh, rec, focus } from "./browser.mjs"; const kind = process.env.KIND;
// MASKED=1: a browser that hides the size of the screen from websites: there it is plain fullscreen.
const b = await start(kind, process.env.MASKED ? { prefs: { "privacy.resistFingerprinting": true } } : {}); await video(b, process.env.URL); console.log(kind, sh("hyprctl clients -j | jq -c '.[]|[.class,.pid,.at,.size]'"));
await b.ev("void(window.__size=0,document.addEventListener('smooth-fullscreen-desk',e=>{if(/\\d/.test(e.detail))__size++}))");
console.log("page", await b.ev("[screen.width,screen.height,devicePixelRatio,innerWidth,innerHeight,window.mozInnerScreenX,window.mozInnerScreenY,document.hasFocus(),navigator.userActivation?.isActive].join()"));
if (process.env.PROBE) { console.log("probe", await b.ev(process.env.PROBE)); await b.close(); process.exit(0); }
console.log("clip", await b.ev("document.querySelector('video').src.slice(0,30)+' '+document.querySelector('video').videoWidth"));
// SCROLL=200: the page scrolled down so far, the video partly out of sight. SCROLL=-500: the video so far down.
const scroll = Number(process.env.SCROLL ?? 0), rect = "(r=>[scrollY,...[r.x,r.y,r.width,r.height].map(Math.round)].join())(document.querySelector('video').getBoundingClientRect())";
if (scroll) { await b.ev(scroll > 0 ? `scrollTo(0,${scroll})` : `void(document.querySelector('#page-manager').style.paddingTop='${-scroll}px')`); await sleep(700); console.log("scroll and video", await b.ev(rect), "of", await b.ev("[innerWidth,innerHeight].join()")); }
const twitch = /twitch/.test(process.env.URL ?? ""), sel = twitch ? '[data-a-target=player-fullscreen-button]' : '.ytp-fullscreen-button';
const button = async () => { const r = JSON.parse(await b.ev(`(r=>JSON.stringify([r.x+r.width/2,r.y+r.height/2]))(document.querySelector('${sel}').getBoundingClientRect())`)); const over = await b.ev(`(e=>e?.closest('${sel}')?'':e?e.tagName+' '+(e.className?.baseVal??e.className)+' '+(e.textContent??'').slice(0,60):'nothing')(document.elementFromPoint(${r}))`); if (over) console.log("Error: over the button lies", over); await b.click(...r); };
const wake = async () => { await b.move(300, 200); await sleep(100); await b.move(320, 220); await sleep(300); };
const f = () => key("f"), esc = () => key("esc");
const state = async () => ({ full: await b.ev("!!document.fullscreenElement"), hypr: sh(`hyprctl activewindow -j | jq -r .fullscreen`), said: await b.ev("__m.splice(0).join()"), left: await b.ev("document.querySelectorAll('[data-sf-up],[data-sf-mark]').length"), t: await b.ev("document.querySelector('video').currentTime.toFixed(1)") });
const cases = { "in-key": [[f], true], "out-key": [[f], false], "in-button": [[button], true], "out-button": [[button], false], "in2": [[f], true], "out-esc": [[esc], false],
  "turn-in": [[f, 230, f], false], "turn-late": [[f, 450, f], false], "turn-in-esc": [[f, 230, esc], false], "in3": [[f], true], "turn-out": [[f, 230, f], true], "out-esc2": [[esc], false], "in4": [[f], true], "esc-twice": [[esc, 260, esc], false] };
if (twitch) { const c = { "tw-in": [[f], true], "tw-esc": [[esc], false], "tw-btn-in": [[button], true], "tw-btn-out": [[button], false], "tw-turn": [[f, 230, f], false], "tw-in2": [[f], true], "tw-out": [[f], false] }; for (const k in cases) delete cases[k]; Object.assign(cases, c); }
// Asked for without a press: the browser says no, and so must we at once, not after a wait for the desktop.
if (!process.env.ONLY && !process.env.GAPS) { await sleep(5500); console.log("unpressed", await b.ev("(async()=>{const t=performance.now(),p=document.querySelector('video').closest('.html5-video-player,.video-player__container')??document.querySelector('video').parentElement;let how='let in';try{await p.requestFullscreen()}catch(e){how=e.name}return how+' after '+Math.round(performance.now()-t)+' ms, heard '+__m.splice(0)})()")); }
// GAPS=230,700+230: f pressed again after so many ms, and again. Every press must turn it round.
let lost = 0;
for (const gaps of process.env.GAPS?.split(",") ?? []) {
  const before = await b.ev("!!document.fullscreenElement"), waits = gaps.split("+").map(Number); await b.ev("__m.splice(0)"); f(); for (const ms of waits) { await sleep(ms); f(); } await sleep(3500);
  const s = await state(), ok = s.full === (waits.length % 2 ? before : !before) && s.left === 0 && /done/.test(s.said); lost += !ok; console.log(ok ? "ok  " : "BAD ", "gap", gaps, before ? "from full" : "from home", s.said); await b.ev("__m.splice(0)");
}
if (process.env.GAPS) { console.log("bad", lost); await b.close(); process.exit(lost ? 1 : 0); }
if (process.env.PLAIN) await b.ev('void(delete HTMLVideoElement.prototype.requestVideoFrameCallback)');
if (process.env.STEPS) for (const n of [5, 6, 7]) Object.assign(cases, { ['in' + n]: [[f], true], ['out' + n]: [[f], false] });
if (process.env.STEPS) await b.ev('void(window.__log=[])');
const only = process.env.ONLY?.split(","); let bad = 0;
for (const [name, [steps, want]] of Object.entries(cases)) { if (only && !only.includes(name)) continue; if (/button|btn/.test(name)) await wake(); const r = await rec(`${name}`, Number(process.env.LEN ?? 1.6), steps); await sleep(1300); const s = await state(), ok = s.full === want && (s.hypr !== "0") === want && s.left === 0 && (process.env.MASKED ? /no/.test(s.said) : /done/.test(s.said) && !/no/.test(s.said)); bad += !ok;
  console.log(ok ? "ok  " : "BAD ", name, JSON.stringify(s), r, scroll ? await b.ev(rect) : ""); if (process.env.STEPS) console.log(' page', await b.ev(`(l=>l.map(([t,w])=>w+' '+(t-l[0][0])).join(', '))(__log.splice(0))`)); if (s.full !== want) { key("f"); await sleep(2500); await b.ev("__m.splice(0)"); } }
const told = await b.ev("__size"); if (told) { bad++; console.log("BAD  the page was told the size of the screen", told, "times"); }
console.log("bad", bad, "covered after ms", await b.ev("__t.join()")); await b.close(); process.exit(bad ? 1 : 0);
