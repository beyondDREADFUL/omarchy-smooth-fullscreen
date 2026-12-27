// Which page is heard: worker.js and bridge.js with a pretend browser around them.
import assert from "node:assert/strict"; import fs from "node:fs"; import vm from "node:vm";
const code = name => fs.readFileSync(new URL("../browser/extension/" + name, import.meta.url), "utf8");
const event = () => { const all = []; return { addListener: f => all.push(f), fire: (...a) => all.forEach(f => f(...a)) }; };
const rest = () => new Promise(done => setTimeout(done, 20));

// ---- worker.js
const tabs = { 1: { active: true, windowId: 1 }, 2: { active: false, windowId: 1 }, 3: { active: true, windowId: 2 } }, focused = { 1: true, 2: false };
const sent = [], native = { onMessage: event(), onDisconnect: event(), postMessage: m => sent.push(m), disconnect() {} };
const onConnect = event();
vm.runInNewContext(code("worker.js"), { console: { log() {} }, Promise, Set, chrome: {
  runtime: { connectNative: () => native, onConnect },
  tabs: { get: async id => { await new Promise(r => setTimeout(r, 5)); if (!tabs[id]) throw Error("gone"); return tabs[id]; } }, windows: { get: async id => ({ focused: focused[id] }) } } });
function page(id) { const p = { sender: { tab: { id } }, got: [], onMessage: event(), onDisconnect: event(), postMessage: m => p.got.push(m.op) }; onConnect.fire(p); p.say = async (...all) => { all.forEach(m => p.onMessage.fire(m)); await rest(); }; return p; }
const ops = () => sent.splice(0).map(m => m.op).join(), got = p => p.got.splice(0).join();
const one = page(1), hidden = page(2), other = page(3);

await hidden.say({ op: "enter" }); assert.equal(ops(), ""); assert.equal(got(hidden), "no"); // a tab behind
await other.say({ op: "enter" }); assert.equal(ops(), ""); assert.equal(got(other), "no"); // a window without the keyboard
await one.say({ op: "leave" }); assert.equal(ops(), ""); assert.equal(got(one), "no"); // it never went in
await one.say({ op: "enter" }, { op: "enter", turn: true }, { op: "track" }); assert.equal(ops(), "enter,enter,track"); // in order
await other.say({ op: "cancel" }, { op: "ready" }, { op: "leave", turn: true }); assert.equal(ops(), ""); // not its video
focused[1] = false; focused[2] = true;
await other.say({ op: "enter" }); assert.equal(ops(), ""); assert.equal(got(other), "no"); // another one is moving
native.onMessage.fire({ op: "covered" }); assert.equal(got(one), "covered"); assert.equal(got(other) + got(hidden), ""); // only it is answered
await one.say({ op: "clean" }); assert.equal(ops(), "clean"); native.onMessage.fire({ op: "done" }); got(one);
await one.say({ op: "leave" }); assert.equal(ops(), ""); assert.equal(got(one), "no"); // no longer in front
await other.say({ op: "enter" }); assert.equal(ops(), "enter");
other.onDisconnect.fire(); assert.equal(ops(), "cancel"); // closed midway
focused[1] = true; await one.say({ op: "enter" }); assert.equal(ops(), "enter");
console.log("ok    worker.js: one video at a time, from the tab in front");

// ---- worker.js with Firefox/Zen's browser object
{
  const sent2 = [], native2 = { onMessage: event(), onDisconnect: event(), postMessage: m => sent2.push(m), disconnect() {} }, onConnect2 = event(), called = [];
  vm.runInNewContext(code("worker.js"), { console: { log() {} }, Promise, Set, browser: {
    runtime: { connectNative: () => { called.push("native"); return native2; }, onConnect: onConnect2 },
    tabs: { get: async id => ({ active: id === 1, windowId: 1 }) }, windows: { get: async () => ({ focused: true }) } } });
  const p = { sender: { tab: { id: 1 } }, got: [], onMessage: event(), onDisconnect: event(), postMessage: m => p.got.push(m.op) };
  onConnect2.fire(p); p.onMessage.fire({ op: "enter" }); await rest();
  assert.equal(sent2.map(m => m.op).join(), "enter"); assert.equal(called.length, 1); assert.equal(p.got.length, 0);
  native2.onMessage.fire({ op: "covered" }); assert.equal(p.got.join(), "covered");
  console.log("ok    worker.js: uses browser.* in Firefox/Zen");
}

// ---- bridge.js
const heard = {}, told = [], posted = [], user = { isActive: true }, port = { postMessage: m => posted.push(JSON.parse(JSON.stringify(m))), onMessage: event(), onDisconnect: event() };
let focus = true; const raw = [];
const world = { console, innerWidth: 1000, innerHeight: 600, devicePixelRatio: 1.5, navigator: { userActivation: user }, chrome: { runtime: { connect: () => port } }, addEventListener: (n, f) => heard["window " + n] = f,
  CustomEvent: class { constructor(type, how) { this.detail = how.detail; } }, document: { hasFocus: () => focus, addEventListener: (n, f) => heard[n] = f, dispatchEvent: e => { raw.push(e.detail); told.push(JSON.parse(e.detail).op); } } };
world.window = world.top = world; vm.runInNewContext(code("bridge.js"), world);
const ask = m => { heard["smooth-fullscreen-page"]({ detail: typeof m === "string" ? m : JSON.stringify(m) }); return [posted.splice(0), told.splice(0).join()]; };
const box = { x: 1, y: 2, width: 300, height: 200 };
assert.deepEqual(ask({ op: "enter", box: { ...box, more: "x" }, radius: 12, inner: [9, 9], dpr: 9, extra: "y".repeat(9999) }), [[{ op: "enter", box, radius: 12, inner: [1000, 600], dpr: 1.5 }], ""]);
for (const bad of ["no json", "null", "7", { op: "hello" }, { op: "anything" }, { op: "enter" }, { op: "enter", box: { ...box, x: "1" } }, { op: "enter", box: { ...box, width: 1e9 } }]) assert.deepEqual(ask(bad), [[], "no"], JSON.stringify(bad));
user.isActive = false; assert.deepEqual(ask({ op: "enter", box }), [[], "no"]); user.isActive = true; focus = false; assert.deepEqual(ask({ op: "enter", box }), [[], "no"]);
port.onMessage.fire({ op: "covered", px: [2880, 1800] }); assert.equal(raw.at(-1), '{"op":"covered"}'); told.length = 0; // the page is not told the size of the screen
assert.equal(heard["window message"], undefined); // nothing from the frames in a page
console.log("ok    bridge.js: only what is known, checked, after a press");

// ---- bridge.js with Firefox/Zen's browser object
{
  const fheard = {}, ftold = [], fposted = [], fport = { postMessage: m => fposted.push(JSON.parse(JSON.stringify(m))), onMessage: event(), onDisconnect: event() };
  const fworld = { console, innerWidth: 1000, innerHeight: 600, devicePixelRatio: 1, mozInnerScreenX: 226, mozInnerScreenY: 48, screenX: 40, screenY: 40, navigator: { userActivation: { isActive: true } }, browser: { runtime: { connect: () => fport } }, addEventListener: (n, f) => fheard["window " + n] = f,
    CustomEvent: class { constructor(type, how) { this.detail = how.detail; } }, document: { hasFocus: () => true, addEventListener: (n, f) => fheard[n] = f, dispatchEvent: e => ftold.push(JSON.parse(e.detail).op) } };
  fworld.window = fworld.top = fworld; vm.runInNewContext(code("bridge.js"), fworld);
  fheard["smooth-fullscreen-page"]({ detail: JSON.stringify({ op: "enter", box }) });
  assert.deepEqual(fposted, [{ op: "enter", box, radius: 0, inner: [1000, 600], dpr: 1, at: [186, 8] }]); assert.equal(ftold.length, 0);
  console.log("ok    bridge.js: uses browser.* in Firefox/Zen");
}
