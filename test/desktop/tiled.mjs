// "Tiled full screen": the page is in fullscreen, its window stays in its tile.
import { start, video, key, sleep, sh, rec, focus } from "./browser.mjs";
const b = await start(process.env.KIND); await video(b);
const win = () => sh(`hyprctl clients -j | jq -c '.[]|select(.class!="foot")|[.fullscreen,.fullscreenClient,.at,.size]'`);
const f = () => key("f"), esc = () => key("esc"), full = (i, c) => () => sh(`hyprctl dispatch 'hl.dsp.window.fullscreen_state({ internal = ${i}, client = ${c} })'`);
const big = () => sh(`hyprctl dispatch 'hl.dsp.window.fullscreen({ mode = "fullscreen" })'`);
const beside = async () => { sh("foot sh -c 'cat /etc/os-release; sleep 99' >/dev/null 2>&1 &"); await sleep(700); await focus(b); };
const button = async () => { await b.move(300, 200); await sleep(100); await b.move(320, 220); await sleep(300); await b.click(...JSON.parse(await b.ev(`(r=>JSON.stringify([r.x+r.width/2,r.y+r.height/2]))(document.querySelector('.ytp-fullscreen-button').getBoundingClientRect())`))); };
// what is pressed, whether the page is in fullscreen then, and how it got there: done: moved, no: plainly
const cases = [["in", f, true, "done"], ["tile", full(0, 2), true, ""], ["beside", beside, true, ""], ["out", f, false, "no"], ["in2", f, true, "no"], ["esc", esc, false, "no"], ["button-in", button, true, "no"], ["button-out", button, false, "no"], ["in3", f, true, "no"],
  ["super-f", big, true, ""], ["super-f-out", f, false, "no"], ["super-f2", big, false, ""], ["untile", full(0, 0), false, ""], ["in4", f, true, "done"], ["out4", f, false, "done"]];
let bad = 0; await b.ev("void(window.__log=[])");
for (const [n, s, want, how] of cases) {
  const r = await rec("tiled-" + n, 1.4, [s]); await sleep(700);
  const is = await b.ev("!!document.fullscreenElement"), said = await b.ev("__m.splice(0).join()"), left = await b.ev("document.querySelectorAll('[data-sf-up],[data-sf-mark]').length");
  const ok = is === want && !left && (how ? said.split(",").includes(how) && (how === "no") !== said.includes("covered") : !said); bad += !ok;
  console.log(ok ? "ok  " : "BAD ", n, is, win(), said, await b.ev("(l=>l.map(([t,w])=>w+' '+(t-l[0][0])).join(', '))(__log.splice(0))"));
}
console.log("bad", bad); await b.close(); process.exit(bad ? 1 : 0);
