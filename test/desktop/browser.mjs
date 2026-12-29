// Drives Firefox and Zen (WebDriver BiDi) or a Chromium browser (CDP) in the same way.
// YouTube sends no video to a browser that is driven, so its own page gets a clip of ours.
import { spawn, spawnSync, execSync } from "child_process"; import fs from "fs";
const HERE = import.meta.dirname; export const OUT = process.env.OUT, WORK = process.env.WORK, sleep = ms => new Promise(r => setTimeout(r, ms));
export const key = k => spawnSync("wtype", k === "esc" ? ["-k", "Escape"] : [k]);
export const sh = c => { try { return execSync(c, { stdio: ["ignore", "pipe", "ignore"] }).toString().trim(); } catch { return ""; } };
// The browser picks a free port itself and writes it into its own profile, which was empty a moment ago.
// Before anything is sent there, the one listening must be the browser started here, or a child of it.
const parent = pid => { try { return +fs.readFileSync(`/proc/${pid}/stat`, "utf8").replace(/^.*\) /s, "").split(" ")[1]; } catch { return 0; } };
export function ours(port, pid) {
  const pids = [...sh(`ss -Hltnp 'sport = :${port}'`).matchAll(/pid=(\d+)/g)].map(m => +m[1]);
  return pids.length > 0 && pids.every(p => { while (p > 1 && p !== pid) p = parent(p); return p === pid; });
}
async function endpoint(proc, file, read) {
  for (let i = 0; i < 150; i++) {
    if (proc.exitCode !== null || proc.signalCode) throw new Error("the browser ended before it could be driven");
    let port; try { port = read(fs.readFileSync(file, "utf8")); } catch {}
    if (port > 0) { if (ours(port, proc.pid)) return port; if (sh(`ss -Hltn 'sport = :${port}'`)) throw new Error(`port ${port} is not our browser's`); }
    await sleep(100);
  }
  throw new Error("the browser named no port");
}
export async function start(kind, { profile, prefs = {}, ext = true, args = [], wrap = [] } = {}) {
  const plugin = process.env.PLUGIN, log = fs.openSync(`${OUT}/browser.log`, "w");
  const make = (bin, a) => spawn(wrap[0] ?? bin, [...wrap.slice(1), ...(wrap[0] ? [bin] : []), ...a], { stdio: ["ignore", log, log] });
  let id = 0; const wait = {}, connect = async url => { const ws = new WebSocket(url); await new Promise((r, x) => { ws.onopen = r; ws.onerror = x; }); ws.onmessage = m => { const d = JSON.parse(m.data); wait[d.id]?.(d); }; return (method, params = {}) => new Promise((r, x) => { const t = setTimeout(() => { console.log("STUCK", method); spawnSync("grim", [`${OUT}/stuck.png`]); x(new Error("stuck " + method)); }, 12000); wait[++id] = d => (clearTimeout(t), d.error) ? x(new Error(method + " " + JSON.stringify(d.error) + (d.message ?? ""))) : r(d.result); ws.send(JSON.stringify({ id, method, params })); }); };
  if (kind === "chromium") {
    if (process.env.ZOOM) { const d = `${process.env.HOME}/.config/chromium/Default`; fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(d + "/Preferences", JSON.stringify({ partition: { default_zoom_level: { x: Math.log(process.env.ZOOM) / Math.log(1.2) } } })); }
    const proc = make(process.env.BROWSER, [`--remote-debugging-port=0`, `--user-data-dir=${process.env.HOME}/.config/chromium`, "--hide-crash-restore-bubble", `--load-extension=${plugin}/browser/extension`, `--disable-extensions-except=${plugin}/browser/extension`, "--disable-features=DisableLoadExtensionCommandLineSwitch", "--no-first-run", "--no-default-browser-check", "--password-store=basic", "--mute-audio", "--autoplay-policy=no-user-gesture-required", "--lang=en-US", "--ozone-platform=wayland", ...args, "about:blank"]);
    const port = await endpoint(proc, `${process.env.HOME}/.config/chromium/DevToolsActivePort`, t => +t.split("\n")[0]);
    let list; for (let i = 0; i < 80; i++) { try { list = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).filter(t => t.type === "page"); if (list.length) break; } catch {} await sleep(200); }
    const send = await connect(list[0].webSocketDebuggerUrl); await sleep(3500); for (const t of (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).filter(t => t.type === "page" && t.id !== list[0].id)) await fetch(`http://127.0.0.1:${port}/json/close/${t.id}`); await send("Page.enable"); await send("Page.bringToFront");
    const ev = async e => { const r = await send("Runtime.evaluate", { expression: e, awaitPromise: true, returnByValue: true, userGesture: false }); if (r.exceptionDetails) console.log("page error", r.exceptionDetails.exception?.description?.slice(0, 200)); return r.result?.value; };
    return { proc, send, ev, nav: async u => { await send("Page.navigate", { url: u }); await sleep(2500); }, cookie: (name, value, domain) => send("Network.setCookie", { name, value, domain, path: "/", secure: true }),
      click: async (x, y) => { for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" ? "none" : "left", clickCount: 1 }); }, move: (x, y) => send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y }), wheel: (x, y, by) => send("Input.dispatchMouseEvent", { type: "mouseWheel", x, y, deltaX: 0, deltaY: by }), close: () => send("Browser.close").catch(() => {}) };
  }
  profile ??= `${process.env.HOME}/p-${kind}-${Date.now()}`; fs.mkdirSync(profile, { recursive: true });
  const all = { "remote.prefs.recommended": false, "browser.shell.checkDefaultBrowser": false, "browser.aboutwelcome.enabled": false, "zen.welcome-screen.seen": true, "datareporting.policy.dataSubmissionEnabled": false, "toolkit.telemetry.reportingpolicy.firstRun": false, "browser.startup.homepage_override.mstone": "ignore", "startup.homepage_welcome_url": "", "termsofuse.bypassNotification": true, "browser.sessionstore.resume_from_crash": false, "browser.sessionstore.max_resumed_crashes": 0, "datareporting.healthreport.uploadEnabled": false, "browser.preonboarding.enabled": false, "app.update.enabled": false, "media.volume_scale": "0.0", "media.autoplay.default": 0, "intl.accept_languages": "en-US", "browser.dom.window.dump.enabled": true, "devtools.console.stdout.content": true, ...prefs };
  if (profile) fs.writeFileSync(profile + "/user.js", Object.entries(all).map(([k, v]) => `user_pref(${JSON.stringify(k)}, ${JSON.stringify(v)});`).join("\n"));
  const proc = make(process.env.BROWSER, [`--remote-debugging-port=0`, "--remote-allow-system-access", "--profile", profile, ...args]);
  const port = await endpoint(proc, profile + "/WebDriverBiDiServer.json", t => JSON.parse(t).ws_port);
  let send; for (let i = 0; i < 100; i++) { try { send = await connect(`ws://127.0.0.1:${port}/session`); break; } catch { await sleep(200); } }
  await send("session.new", { capabilities: {} });
  if (ext) await send("webExtension.install", { extensionData: { type: "archivePath", path: process.env.PACKAGE }, ...(process.env.SIGNED ? { "moz:permanent": true } : {}) });
  await sleep(1200); const context = (await send("browsingContext.create", { type: "tab" })).context;
  const ev = async e => { const r = await send("script.evaluate", { expression: e, target: { context }, awaitPromise: true, userActivation: false }); if (r.type === "exception") throw new Error(r.exceptionDetails.text); return r.result?.value; };
  const mouse = acts => send("input.performActions", { context, actions: [{ type: "pointer", id: "m", actions: acts }] });
  return { proc, send, ev, context, nav: u => send("browsingContext.navigate", { context, url: u, wait: "interactive" }), cookie: (name, value, domain) => send("storage.setCookie", { cookie: { name, value: { type: "string", value }, domain, path: "/", secure: true } }),
    click: (x, y) => mouse([{ type: "pointerMove", x: Math.round(x), y: Math.round(y) }, { type: "pointerDown", button: 0 }, { type: "pointerUp", button: 0 }]), move: (x, y) => mouse([{ type: "pointerMove", x: Math.round(x), y: Math.round(y) }]),
    wheel: (x, y, by) => send("input.performActions", { context, actions: [{ type: "wheel", id: "w", actions: [{ type: "scroll", x: Math.round(x), y: Math.round(y), deltaX: 0, deltaY: by }] }] }), close: () => send("browser.close").catch(() => {}) };
}
export async function video(b, url = "https://www.youtube.com/watch?v=aqz-KE-bpKQ") {
  if (/youtube/.test(url)) for (const [n, v] of [["SOCS", "CAI"], ["PREF", "f6=400&hl=en&gl=US"]]) await b.cookie(n, v, ".youtube.com");
  if (b.context) await b.send("browsingContext.activate", { context: b.context }); await b.nav(url); for (let i = 0; i < 60 && !(await b.ev("document.querySelector('video')?.videoWidth > 0")); i++) { await sleep(250); if (i === 12) await b.ev("void [...document.querySelectorAll('button')].find(b=>/^\\s*(reject|decline)/i.test(b.ariaLabel||b.textContent))?.click()"); }
  if (/youtube/.test(url) && !process.env.REAL) { const clip = fs.readFileSync(`${WORK}/clip.webm`).toString("base64"); await b.ev("void(window.__clip='')"); for (let i = 0; i < clip.length; i += 200000) await b.ev(`void(window.__clip+="${clip.slice(i, i + 200000)}")`); await b.ev(`(async()=>{document.querySelector('#movie_player').pauseVideo?.();const ours=URL.createObjectURL(new Blob([Uint8Array.from(atob(__clip),c=>c.charCodeAt(0))],{type:"video/webm"}));const own=new WeakSet();const put=()=>{const v=document.querySelector('#movie_player video')??document.querySelector('video');if(!own.has(v)){own.add(v);v.srcObject=null;v.src=ours;v.loop=true;v.muted=true;for(const k of ['src','srcObject'])Object.defineProperty(v,k,{get:()=>k==='src'?ours:null,set(){}});v.load=()=>{};v.removeAttribute=n=>n==='src'||Element.prototype.removeAttribute.call(v,n)}if(v.paused)v.play().catch(()=>{})};put();setInterval(put,300);const p=document.querySelector('#movie_player');for(const c of ['buffering-mode','unstarted-mode','ytp-error'])p.classList.remove(c)})()`); }
  await b.ev(`(()=>{window.__t=[];window.__m=[];document.addEventListener('smooth-fullscreen-page',e=>{const o=JSON.parse(e.detail).op;__m.push('<'+o);if(o==='enter'||o==='leave')window.__a=performance.now()});document.addEventListener('smooth-fullscreen-desk',e=>{const o=JSON.parse(e.detail).op;__m.push(o);if(o==='covered')__t.push(Math.round(performance.now()-__a))})})()`);
  for (let i = 0; i < 12 && !(await b.ev("(v=>v.readyState>2&&!v.paused&&v.currentTime>(window.__c??=v.currentTime)+1)(document.querySelector('video'))")); i++) await sleep(500);
  console.log("focus", await focus(b)); await sleep(500);
}
export async function focus(b) { // the window in front, the keyboard in the page
  const c = JSON.parse(sh("hyprctl clients -j") || "[]").find(c => !/foot/.test(c.class)); if (c) sh(`hyprctl dispatch 'hl.dsp.focus({ window = "address:${c.address}" })'`);
  if (b.context) await b.send("browsingContext.activate", { context: b.context }); await sleep(300); for (let i = 0; i < 4 && !(await b.ev("document.hasFocus()")); i++) { spawnSync("wtype", ["-k", i % 2 ? "Escape" : "F6"]); await sleep(500); }
  if (!(await b.ev("document.hasFocus()"))) { await b.click(5, 500); await sleep(300); } await b.ev("document.activeElement?.blur()"); return b.ev("document.hasFocus()");
}
export async function rec(name, len, steps) { // steps: functions or pauses; makes a contact sheet
  const f = `${OUT}/${name}`, cap = spawn(`${WORK}/cap`, [f + ".raw", String(len)], { stdio: "ignore" }), over = new Promise(r => cap.on("exit", r)); await sleep(150); const t = [];
  for (const s of steps) typeof s === "number" ? await sleep(s) : (t.push(Date.now()), await s()); await over; fs.writeFileSync(f + ".keys", t.join("\n"));
  return spawnSync("python3", ["-I", `${HERE}/sheet.py`, f]).stdout.toString().trim();
}
