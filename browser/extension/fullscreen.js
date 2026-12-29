// A video goes in and out of fullscreen in one even movement, and plays on all the way.
//
// Three things would stop it: the website, which lays itself out again for the new size
// (YouTube needs about 0.1 s for that), the browser's window, which changes in one jump, and
// the video's place in the page, which changes with both. So:
//  - the video is lifted out of the page, into the browser's top layer, where only the
//    stylesheet below decides its place: home in the window, or all of the screen;
//  - the website hears of the switch a moment later (`holding`);
//  - the desktop (the smooth-fullscreen plugin of the shell) films the window, finds the
//    video in it by a small marker, and draws the movement above everything.
// Without the desktop's part, fullscreen works as it always did.
(() => {
  "use strict";
  const FADE = 50; // ms in which the player's buttons go
  const BACK = 140; // and come back
  const LAG = 45; // ms the desktop's film is behind
  // ms from the start in which the website is left alone, so that it does its work under a video that has nearly landed
  const REST = { calm: 380, normal: 300, fast: 240 };
  const ASK = "smooth-fullscreen-page";
  const TOLD = "smooth-fullscreen-desk";
  const request = Element.prototype.requestFullscreen;
  const exit = Document.prototype.exitFullscreen;
  const measure = Element.prototype.getBoundingClientRect;
  const rectOf = (node) => measure.call(node);
  const nextFrame = window.requestAnimationFrame.bind(window);
  const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
  // The next one, or a moment later if the browser draws none of a page that is covered.
  const frame = () =>
    new Promise((done) => {
      nextFrame(done);
      setTimeout(done, 100);
    });
  const frames = async (n) => {
    while (n--) await frame();
  };
  const tell = (message) => document.dispatchEvent(new CustomEvent(ASK, { detail: JSON.stringify(message) }));
  const note = (what) => window.__log?.push([Date.now(), what]); // only a test has it
  const lessMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

  const waits = new Map(); // what the desktop is to say next
  let desktop = false; // the desktop is with us
  let clear = false; // it lets through what is below it when the marker goes
  let rest = REST.normal; // the desktop says how fast it moves
  let astray = false; // the window came back in another place: no use in waiting
  // Ask for the answer before the question: a "no" may come at once.
  // Only time in which the page is awake counts: a busy one hears late what was said in time.
  const answer = (op, ms) =>
    new Promise((done) => {
      const stop = performance.now() + 3 * ms;
      let left = ms;
      const tick = setInterval(() => {
        left -= 50;
        if (left <= 0 || performance.now() > stop) end(false);
      }, 50);
      const end = (yes) => {
        clearInterval(tick);
        done(yes);
      };
      waits.set(op, end);
    });
  document.addEventListener(TOLD, (event) => {
    const { op } = JSON.parse(event.detail);
    if (op === "no") {
      desktop = false;
      for (const done of waits.values()) done(false);
    } else if (op === "moved") astray = true;
    else if (op === "clear") clear = true;
    else if (Object.hasOwn(REST, op)) rest = REST[op];
    else waits.get(op)?.(true);
  });

  // ---- What the website may not hear yet.
  const element = Object.getOwnPropertyDescriptor(Document.prototype, "fullscreenElement").get;
  const full = () => element.call(document);
  let holding = false;
  let believed; // the fullscreen element it still believes in meanwhile
  const toTell = new Map(); // what it is told afterwards
  const toMeasure = new Map(); // and what it has to measure again
  for (const name of [
    "fullscreenElement",
    "webkitFullscreenElement",
    "webkitCurrentFullScreenElement",
    "mozFullScreenElement",
  ])
    if (name in Document.prototype)
      Object.defineProperty(Document.prototype, name, {
        configurable: true,
        enumerable: true,
        get() {
          return this === document && holding ? believed : element.call(this);
        },
      });
  for (const name of ["webkitIsFullScreen", "mozFullScreen"])
    if (name in Document.prototype)
      Object.defineProperty(Document.prototype, name, {
        configurable: true,
        enumerable: true,
        get() {
          return !!this.fullscreenElement;
        },
      });
  const keepBack = (key, target, make) => (event) => {
    if (!holding || !event.isTrusted) return;
    event.stopImmediatePropagation();
    toTell.set(key, () => target.dispatchEvent(make(event)));
  };
  addEventListener(
    "resize",
    keepBack("window", window, () => new Event("resize")),
    true,
  );
  if (window.visualViewport)
    visualViewport.addEventListener(
      "resize",
      keepBack("viewport", visualViewport, () => new Event("resize")),
      true,
    );
  for (const type of ["fullscreenchange", "webkitfullscreenchange", "mozfullscreenchange"])
    addEventListener(
      type,
      (event) => {
        if (event.isTrusted && type === "fullscreenchange") {
          note("FS" + !!full());
          if (lifted) raise(); // what goes to fullscreen comes above it
          if (running && askedFor !== null && !!full() !== askedFor) {
            // not our doing: a new window took its place
            want = askedFor = !!full();
            tell({ op: "cancel" });
          } else if (!full() && !running) home = null; // out by the browser itself
        }
        if (!holding || !event.isTrusted) return;
        event.stopImmediatePropagation();
        const at = event.target;
        toTell.set(type, () => at.dispatchEvent(new Event(type, { bubbles: true, composed: true })));
      },
      true,
    );
  const Watcher = window.ResizeObserver;
  window.ResizeObserver = class ResizeObserver extends Watcher {
    #how = new WeakMap();
    constructor(call) {
      super((entries, me) => {
        if (!holding) return call.call(me, entries, me);
        if (!toMeasure.has(me)) toMeasure.set(me, new Set());
        for (const one of entries) toMeasure.get(me).add(one.target);
      });
    }
    observe(node, how) {
      this.#how.set(node, how);
      return super.observe(node, how);
    }
    unobserve(node) {
      toMeasure.get(this)?.delete(node);
      return super.unobserve(node);
    }
    disconnect() {
      toMeasure.delete(this);
      return super.disconnect();
    }
    static again(me, node) {
      if (!node.isConnected) return;
      Watcher.prototype.unobserve.call(me, node);
      Watcher.prototype.observe.call(me, node, me.#how.get(node));
    }
  };
  const again = window.ResizeObserver.again;
  delete window.ResizeObserver.again;
  // Only while the website listens: a list with a listener is kept by the browser for good.
  const List = MediaQueryList.prototype;
  const heard = new WeakMap();
  const add = EventTarget.prototype.addEventListener;
  const remove = EventTarget.prototype.removeEventListener;
  const wrapped = (list, call) => {
    if (!heard.has(list)) heard.set(list, new Map());
    const mine = heard.get(list);
    if (!mine.has(call))
      mine.set(call, function (event) {
        const pass = (one) => (typeof call === "function" ? call.call(list, one) : call.handleEvent(one));
        if (!holding || !event.isTrusted) return pass(event);
        toTell.set(mine.get(call), () => {
          if (mine.has(call))
            pass(new MediaQueryListEvent("change", { matches: list.matches, media: list.media }));
        });
      });
    return mine.get(call);
  };
  List.addEventListener = function addEventListener(type, call, how) {
    return add.call(this, type, type === "change" && call ? wrapped(this, call) : call, how);
  };
  List.removeEventListener = function removeEventListener(type, call, how) {
    const mine = type === "change" && heard.get(this);
    const one = mine && mine.get(call);
    if (one) mine.delete(call);
    return remove.call(this, type, one || call, how);
  };
  List.addListener = function addListener(call) {
    if (call) this.addEventListener("change", call);
  };
  List.removeListener = function removeListener(call) {
    if (call) this.removeEventListener("change", call);
  };
  const hold = () => {
    believed = full();
    holding = true;
  };
  // One after the other, as the browser itself does it, with room for the website's promises between.
  async function letGo() {
    if (!holding) return;
    holding = false;
    believed = undefined;
    const all = [
      ...toTell.values(),
      ...[...toMeasure].map(([me, nodes]) => () => {
        for (const node of nodes) again(me, node);
      }),
    ];
    toTell.clear();
    toMeasure.clear();
    for (const one of all) {
      try {
        one();
      } catch (error) {
        console.error(error);
      }
      await null;
    }
    note("told " + all.length);
  }

  // ---- The video, above its page.
  const liftSheet = new CSSStyleSheet();
  const mark = document.createElement("div");
  mark.setAttribute("popover", "manual");
  let lifted = null; // the video, while it is lifted
  // The page fills the screen: by its shape, as a zoomed page is smaller in its own pixels than the screen is.
  const shapeOfScreen = () => screen.width / screen.height;
  const wide = (much) => (shapeOfScreen() * much).toFixed(4);
  const allOfScreen = () => outerHeight >= screen.height - 2;
  const fills = () =>
    allOfScreen() && innerHeight >= home.least && Math.abs(innerWidth / innerHeight / shapeOfScreen() - 1) < 0.01;
  function lift(video, to, marked) {
    const { x: dx, y: dy } = home.cut?.by ?? { x: 0, y: 0 };
    const r = new DOMRect(home.rect.x + dx, home.rect.y + dy, home.rect.width, home.rect.height);
    const b = new DOMRect(home.box.x + dx, home.box.y + dy, home.box.width, home.box.height);
    // Fullscreen, as large as fits.
    const w = `min(100vw, 100vh * ${b.width / b.height})`;
    const h = `min(100vh, 100vw * ${b.height / b.width})`;
    liftSheet.replaceSync(`
      [data-sf-up] { position: fixed !important; inset: auto !important; left: ${r.x}px !important; top: ${r.y}px !important; width: ${r.width}px !important; height: ${r.height}px !important;
        margin: 0 !important; border: 0 !important; padding: 0 !important; max-width: none !important; max-height: none !important; min-width: 0 !important; min-height: 0 !important;
        transform: none !important; translate: none !important; scale: none !important; object-fit: contain !important; display: block !important; opacity: 1 !important; visibility: visible !important;
        background: #000 !important; overflow: clip !important; transition: none !important; border-radius: 0 !important; pointer-events: none !important }
      [data-sf-mark] { position: fixed !important; inset: auto !important; margin: 0 !important; border: 0 !important; padding: 0 !important; width: 12px !important; height: 4px !important;
        left: ${b.x}px !important; top: ${b.y}px !important; overflow: clip; display: block; background: linear-gradient(90deg, #0f0 4px, #00f 4px, #00f 8px, #f00 8px) !important; pointer-events: none !important }
      .persistent-player iframe, .html5-video-player iframe { pointer-events: none !important } /* or the page would not hear the wheel */
      @media (min-aspect-ratio: ${wide(0.99)}) and (max-aspect-ratio: ${wide(1.01)}) and (min-height: ${home.least}px) {
        :root, body { scrollbar-width: none !important }
        [data-sf-up=full] { left: 0 !important; top: 0 !important; width: 100vw !important; height: 100vh !important }
        [data-sf-mark=full] { left: calc((100vw - ${w}) / 2) !important; top: calc((100vh - ${h}) / 2) !important } }`);
    if (!document.adoptedStyleSheets.includes(liftSheet))
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, liftSheet];
    lifted = video;
    video.setAttribute("popover", "manual");
    if (marked) document.body.append(mark);
    moveTo(to);
  }
  function moveTo(to, marked) {
    if (marked && !mark.isConnected) document.body.append(mark);
    lifted.setAttribute("data-sf-up", to);
    mark.setAttribute("data-sf-mark", to);
    raise();
  }
  function raise() {
    for (const one of [lifted, mark])
      if (one.isConnected)
        try {
          if (one.matches(":popover-open")) one.hidePopover();
          one.showPopover();
        } catch (error) {
          note("raise " + error.message);
        }
  }
  // YouTube moves its player to another part of the page and back: the video is lowered by that.
  function keepUp() {
    if (lifted?.isConnected && !lifted.matches(":popover-open")) raise();
  }
  function drop() {
    if (!lifted) return;
    const video = lifted;
    lifted = null;
    // The marker stays until the cover goes: by it the desktop knows which picture is next.
    // Not where the video goes back to another place than it was lifted to: see `cutOf`.
    try {
      video.hidePopover();
    } catch {}
    video.removeAttribute("popover");
    video.removeAttribute("data-sf-up");
    if (home?.cut && !full()) mark.remove();
    note("dropped");
  }
  function wipe() {
    try {
      mark.hidePopover();
    } catch {}
    mark.remove();
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter((one) => one !== liftSheet);
  }

  // Twitch makes its player as large as the window at the press, before there is a fullscreen
  // and before the desktop has covered it. It stays where it is until the video is lifted.
  const pinSheet = new CSSStyleSheet();
  function pinTwitch(video) {
    const box = video.closest(".persistent-player");
    if (!box) return;
    const r = rectOf(box);
    const z = getComputedStyle(box).zIndex;
    pinSheet.replaceSync(
      `.persistent-player { position: fixed !important; inset: auto !important; left: ${r.x}px !important; top: ${r.y}px !important; width: ${r.width}px !important; height: ${r.height}px !important; max-height: none !important; z-index: ${z} !important; ${clipOf(r)} transform: none !important; transition: none !important }`,
    );
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, pinSheet];
  }
  // It hangs in no scrolled part of the page any more, which would hide what is outside.
  const clipOf = (r) => {
    if (!home.cut) return "";
    const s = home.cut.seen;
    const sides = [s.y - r.y, r.right - s.x - s.width, r.bottom - s.y - s.height, s.x - r.x];
    return `clip-path: inset(${sides.map((n) => `${Math.max(0, n)}px`).join(" ")}) !important;`;
  };
  const unpinTwitch = () => {
    if (document.adoptedStyleSheets.includes(pinSheet))
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter((one) => one !== pinSheet);
  };

  // ---- The desktop's film is a little behind the video. When it goes, the page itself shows the
  // video just as far behind, in a copy of its last pictures, and catches up in the next moment.
  const BEHIND = 31; // ms, and what the copy itself is behind: together as much as the film
  const STAY = 130; // ms until the desktop is surely gone
  const CATCH = 500; // ms in which it catches up then
  let echo = null;
  let slow = "mozInnerScreenX" in window; // Firefox and Zen take 15 to 40 ms for one copy: there the video skips a little instead
  function listen(video) {
    if (slow || echo || !video.requestVideoFrameCallback || video.mediaKeys || video.paused) return;
    const b = picture(video);
    // Never larger than it is shown: a 4K video would take a lot of memory.
    const part = Math.min(1, (b.width * devicePixelRatio) / video.videoWidth || 1);
    const size = [Math.round(video.videoWidth * part), Math.round(video.videoHeight * part)];
    const kept = Array.from({ length: 8 }, () => ({ at: 0, canvas: document.createElement("canvas") }));
    echo = { video, kept, next: 0, show: null, ask: 0 };
    const mine = echo;
    const one = (now) => {
      if (echo !== mine) return;
      const to = kept[mine.next++ % kept.length];
      try {
        const start = performance.now();
        if (!to.pen) {
          [to.canvas.width, to.canvas.height] = size;
          to.pen = to.canvas.getContext("2d", { alpha: false });
        }
        to.pen.drawImage(video, 0, 0, ...size);
        mine.late = performance.now() - start > 8 ? (mine.late ?? 0) + 1 : 0;
        if (mine.late > 2) return (slow = true), hush();
        to.at = now;
      } catch {
        return hush();
      }
      mine.ask = video.requestVideoFrameCallback(one);
    };
    mine.ask = video.requestVideoFrameCallback(one);
  }
  function hush() {
    if (!echo) return;
    echo.video.cancelVideoFrameCallback(echo.ask);
    echo.show?.remove();
    for (const { canvas } of echo.kept) canvas.width = canvas.height = 0;
    echo = null;
  }
  function speak() {
    const mine = echo;
    if (!mine) return false;
    const { video } = mine;
    const has = mine.kept.filter((one) => one.at);
    if (has.length < 3 || video.paused || video.seeking) return note(`no copy ${has.length} ${video.paused} ${video.seeking}`), hush(), false;
    const show = document.createElement("canvas");
    const b = picture(video);
    const r = rectOf(video);
    [show.width, show.height] = [mine.kept[0].canvas.width, mine.kept[0].canvas.height];
    show.style.cssText = `position:absolute;pointer-events:none;left:${video.offsetLeft + b.x - r.x}px;top:${video.offsetTop + b.y - r.y}px;width:${b.width}px;height:${b.height}px`;
    const pen = show.getContext("2d", { alpha: false });
    const began = performance.now();
    let last = null;
    const draw = (now) => {
      if (echo !== mine) return;
      const past = now - began;
      if (past > STAY + CATCH || video.paused || video.seeking || !video.isConnected) return note(`copy over ${Math.round(past)}`), hush();
      const at = now - BEHIND * (1 - Math.max(0, past - STAY) / CATCH);
      let best = null;
      for (const one of mine.kept) if (one.at && one.at <= at && (!best || one.at > best.at)) best = one;
      best ??= has.reduce((a, b) => (a.at < b.at ? a : b)); // none is that old: the oldest, never an empty one
      if (best.at !== last) {
        pen.drawImage(best.canvas, 0, 0, show.width, show.height);
        last = best.at;
      }
      nextFrame(draw);
    };
    draw(began);
    mine.show = show;
    video.after(show);
    note("copy");
    return true;
  }

  // ---- Where things are.
  // The picture itself, without the bars beside it.
  function picture(video) {
    const r = rectOf(video);
    const shape = video.videoWidth / video.videoHeight || r.width / r.height;
    const width = Math.min(r.width, r.height * shape);
    const height = width / shape;
    return { x: r.x + (r.width - width) / 2, y: r.y + (r.height - height) / 2, width, height };
  }
  function videoIn(root) {
    let best = null;
    let most = 100 * 100;
    for (const one of root instanceof HTMLVideoElement ? [root] : root.querySelectorAll("video")) {
      const r = rectOf(one);
      const size = r.width * r.height;
      if (size > most) {
        most = size;
        best = one;
      }
    }
    return best;
  }
  // The part of the page that is the player: a website may take the whole page into fullscreen.
  function partOf(player, video) {
    const most = rectOf(video).height * 1.15;
    let part = video;
    for (let at = video; at; at = at.parentElement) {
      if (rectOf(at).height > most) break;
      part = at;
      if (at === player) break;
    }
    return part;
  }
  function corner(video) {
    // the radius, wherever the site has put it
    for (let at = video, n = 0; at && n < 6; at = at.parentElement, n++) {
      const r = parseFloat(getComputedStyle(at).borderTopLeftRadius);
      if (r) return Math.min(r, 40);
    }
    return 0;
  }
  const shape = (video) => video.videoWidth / video.videoHeight || 0; // 0: not known yet
  const siteOf = (video) => video.closest(".html5-video-player") || video.parentElement;
  const boxOf = (video) => (shape(video) ? picture(video) : rectOf(siteOf(video))); // not loaded yet: YouTube keeps it outside the player
  // A video that is partly scrolled away, or under the bar at the top of the page. The desktop films the
  // window, and can't show what is not in it: so under the cover the video is lifted to where there is
  // room for all of it. `seen` is the part that is to be seen at home, `by` how far it is moved.
  // null: all of it is there; false: too little of it is, or the window is too small for it.
  function cutOf(video, part) {
    const b = boxOf(video);
    const wide = document.documentElement.clientWidth;
    const x0 = Math.max(b.x, 0);
    const x1 = Math.min(b.x + b.width, wide);
    let y0 = Math.max(b.y, 0);
    let y1 = Math.min(b.y + b.height, innerHeight);
    const free = (y) =>
      [0.1, 0.5, 0.9].some((x) => {
        const top = document.elementFromPoint(x0 + (x1 - x0) * x, y);
        return top && (part.contains(top) || top.contains(video));
      });
    const least = Math.min(80, b.height / 2);
    while (y1 - y0 > least && !free(y0 + 0.5)) y0++;
    while (y1 - y0 > least && !free(y1 - 0.5)) y1--;
    if (x0 - b.x < 2 && b.x + b.width - x1 < 2 && y0 - b.y < 2 && b.y + b.height - y1 < 2) return null;
    if (x1 - x0 <= least || y1 - y0 <= least || b.width > wide || b.height > innerHeight) return false;
    // By whole pixels of the screen, or it would be drawn a little softer.
    const whole = (n) => Math.round(n * devicePixelRatio) / devicePixelRatio;
    // Away from the edges, where a browser may round the page's corners: the marker would lose its own.
    const to = (at, size, room) => {
      const edge = Math.min(16, (room - size) / 2);
      return whole(Math.min(Math.max(at, edge), room - size - edge) - at);
    };
    // Sideways only if it must: most are as wide as the page.
    const by = { x: b.x < 0 || b.x + b.width > wide ? to(b.x, b.width, wide) : 0, y: to(b.y, b.height, innerHeight) };
    if (b.x + by.x < 12 && b.y + by.y < 12) return false;
    return { seen: { x: x0, y: y0, width: x1 - x0, height: y1 - y0 }, by };
  }
  // Can it be lifted? Not one that is a popover already, nor inside a web component, where the stylesheet does not reach.
  // And on Twitch not while the channel is off: a banner is shown over an empty video.
  const fits = (player, video) =>
    video &&
    (shape(video) || !video.closest(".persistent-player")) &&
    video !== player &&
    video.getRootNode() === document &&
    !video.hasAttribute("popover") &&
    "showPopover" in video;

  // Something of the page, not of the player, lies over the video: Twitch's chat and messages do.
  function hidden(video) {
    const b = home.box;
    const over = (x, y) => {
      const top = document.elementFromPoint(b.x + b.width * x, b.y + b.height * y);
      return top && !home.part.contains(top) && !top.contains(video);
    };
    return [0.05, 0.3, 0.5, 0.7, 0.95].some((x) => [0.1, 0.5, 0.9].some((y) => over(x, y)));
  }

  // ---- The player's buttons are out of sight while the video moves.
  const veiled = [];
  let veiling = 0;
  function veil(video) {
    const mine = ++veiling;
    const hide = (node) => {
      const now = getComputedStyle(node).opacity;
      for (const own of node.getAnimations())
        if (own instanceof CSSTransition && own.transitionProperty === "opacity") own.finish();
      veiled.push(node.animate([{ opacity: now }, { opacity: 0 }], { duration: FADE, fill: "both" }));
    };
    // Only in what was the player at home: in fullscreen YouTube has it in another part of the page, beside the one it returns to.
    for (let at = video; home.chain.has(at.parentElement); at = at.parentElement)
      for (const other of at.parentElement.children) if (other !== at) hide(other);
    // The label of the button just pressed is often in another part of the page.
    for (const other of document.querySelectorAll('[role="tooltip"]'))
      if (!home.part.contains(other)) hide(other);
    setTimeout(() => {
      if (mine === veiling) unveil();
    }, 8000); // never for good
  }
  function unveil() {
    veiling++;
    for (const one of veiled.splice(0)) {
      const node = one.effect.target;
      one.cancel();
      node?.animate([{ opacity: 0, offset: 0 }], { duration: BACK, easing: "ease-out" });
    }
  }
  // The website's own movements around the player (YouTube slides its top bar away) end now, out of sight.
  const atOnce = () => {
    for (const one of document.getAnimations())
      if (
        one instanceof CSSTransition &&
        one.playState === "running" &&
        !home.part.contains(one.effect.target)
      )
        one.finish();
  };

  // The browser has drawn the page at its new size.
  async function arrived(inside) {
    const stop = performance.now() + 1500;
    while (performance.now() < stop && !astray) {
      await frame();
      if (
        !!full() === inside &&
        (inside ? fills() : innerWidth === home.inner[0] && innerHeight === home.inner[1])
      )
        break;
    }
    if (!astray) await frames(2);
    note("arrived");
  }
  // YouTube scrolls to the top for fullscreen, and stays there.
  function scrollBack() {
    const [left, top] = home.scroll;
    if (Math.abs(scrollX - left) > 1 || Math.abs(scrollY - top) > 1)
      scrollTo({ left, top, behavior: "instant" });
  }
  // Who scrolls before the video has landed would move the page away behind it, and it would jump
  // after it. So the page waits, and then goes as far as was asked for, in one glide.
  // On the way in it stays where it is: the desktop has been told where the video is.
  const GLIDE = 60; // ms: after each of these about a third of the way is left
  let wheeled = null; // how far to go, and the last place of the pointer in the window
  function keepWheel(event) {
    if (!event.isTrusted || event.ctrlKey) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (want) return;
    // Firefox gives pixels to who asks for these before the mode.
    const { deltaX, deltaY } = event;
    const unit = [1, 16, innerHeight][event.deltaMode] ?? 1;
    wheeled ??= { x: 0, y: 0 };
    wheeled.x += deltaX * unit;
    wheeled.y += deltaY * unit;
    if (!full()) wheeled.at = [event.clientX, event.clientY];
  }
  function keepPage(event) {
    const way = { PageDown: 1, PageUp: -1 }[event.key];
    const { target } = event;
    if (!way || !event.isTrusted || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
    if (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (want) return;
    wheeled ??= { x: 0, y: 0 };
    wheeled.y += way * home?.inner[1] * 0.875 || 0; // as far as browsers go
  }
  let round = 0;
  const catchWheel = () => {
    round++;
    wheeled = null;
    addEventListener("wheel", keepWheel, { capture: true, passive: false });
    addEventListener("keydown", keepPage, true);
  };
  const freeWheel = () => {
    wheeled = null;
    removeEventListener("wheel", keepWheel, true);
    removeEventListener("keydown", keepPage, true);
  };
  // The part of the page that would have scrolled: on Twitch it is not the page itself.
  function scrollerOf(node, { x, y }) {
    const page = document.scrollingElement;
    const can = (at, now, most) => (at < 0 ? now > 0 : at > 0 && now < most - 1);
    for (let at = node; at && at !== page && at !== document.body; at = at.parentElement) {
      const { overflowX, overflowY } = getComputedStyle(at);
      if (/auto|scroll/.test(overflowY) && can(y, at.scrollTop, at.scrollHeight - at.clientHeight)) return at;
      if (/auto|scroll/.test(overflowX) && can(x, at.scrollLeft, at.scrollWidth - at.clientWidth)) return at;
    }
    return page;
  }
  function glide(video) {
    const mine = wheeled;
    if (!mine || full()) return freeWheel();
    mine.going = true;
    const what = scrollerOf((mine.at && document.elementFromPoint(...mine.at)) || video, mine);
    const start = performance.now();
    let last = start;
    const step = () => {
      if (wheeled !== mine) return;
      const now = performance.now();
      const part = 1 - Math.exp(((last - now) / GLIDE) * Math.min(1, (now - start) / 120)); // it sets off gently
      last = now;
      const some = (n) => Math.sign(n) * Math.min(Math.abs(n), Math.max(1, Math.round(Math.abs(n) * part)));
      const [left, top] = [some(mine.x), some(mine.y)];
      mine.x -= left;
      mine.y -= top;
      what.scrollBy({ left, top, behavior: "instant" });
      if (Math.abs(mine.x) < 1 && Math.abs(mine.y) < 1) return freeWheel();
      nextFrame(step);
    };
    nextFrame(step);
  }
  // The website is done when its own place for the video is where it was at home, or fills the
  // screen, and stays there. Some end up elsewhere: then when nothing has changed for a while.
  async function settled(video, inside) {
    const stop = performance.now() + 2500;
    const near = (a, b) => Math.abs(a - b) < 1.5;
    let last = "";
    let same = 0;
    while (performance.now() < stop && want === inside && !astray) {
      await frame();
      keepUp();
      atOnce();
      const r = rectOf(home.site);
      const s = video.style;
      const now = [r.x, r.y, r.width, r.height, s.width, s.height, s.left, s.top].join();
      same = now === last ? same + 1 : 0;
      last = now;
      if (!!full() !== inside) continue;
      if (!inside) scrollBack();
      const there = inside
        ? r.width > innerWidth - 3 || r.height > innerHeight - 3
        : near(r.x, home.at.x) &&
          near(r.y, home.at.y) &&
          near(r.width, home.at.width) &&
          near(r.height, home.at.height) &&
          s.width === home.style[0] &&
          s.height === home.style[1];
      if (same >= (there ? 2 : 20)) break;
    }
    note("settled");
  }

  // ---- In and out.
  let home = null; // where the video was before it went in
  let running = null;
  let want = false;
  let pressed = 0;
  let turnable = false; // a turn midway is still possible
  let ending = false;
  let afterwards = null; // it is only being cleared away; what was asked for since
  let unaware = false; // the website has not heard yet
  let askedFor = null; // what the browser was last asked for
  // The keyboard went elsewhere: to a menu, or to another window. The desktop knows which.
  addEventListener(
    "blur",
    (event) => {
      if (event.target === window && running && desktop) {
        note("blur");
        tell({ op: "away" });
      }
    },
    true,
  );
  const gone = () => {
    if (running && desktop) {
      note("hidden");
      tell({ op: "cancel" });
    }
  };
  addEventListener("pagehide", gone, true);
  document.addEventListener(
    "visibilitychange",
    () => {
      if (document.hidden) gone();
    },
    true,
  );
  let firstKey = null; // the key that began it
  function turn(inside) {
    want = inside;
    if (turnable && desktop) say({ turn: true });
  }
  const keyNow = () =>
    window.event?.type === "keydown" && window.event.key !== "Escape" ? window.event.code : null;
  function go(inside, player, how, code = keyNow()) {
    const now = performance.now();
    const since = now - pressed;
    pressed = now;
    if (running && ending) {
      // too late to turn: straight after
      if (want === inside) return running;
      return (afterwards ||= running
        .catch(() => {})
        .then(() => {
          afterwards = null;
          return !!full() === inside ? undefined : go(inside, player, how, code);
        }));
    }
    if (running) {
      // It asks for the same thing again, as it does not know yet: a press to turn back. Not when it asks twice for one press.
      if (unaware && want === inside && since > 120) inside = !inside;
      if (want !== inside) turn(inside);
      return running;
    }
    want = inside;
    firstKey = code;
    return (running = work(player, how).finally(() => {
      running = null;
      turnable = unaware = ending = false;
      askedFor = null;
    }));
  }
  // Firefox and Zen have no navigator.keyboard.lock: there Escape comes to the page by an option of
  // the request itself. A website that uses that option for its own ends keeps the key.
  const settle = (how) => {
    if (lock) return how;
    ownLock = (how?.keyboardLock ?? "none") !== "none";
    return ownLock ? how : { ...how, keyboardLock: "browser" };
  };
  const plainly = (player, how) =>
    (askedFor = want) ? request.call(player, settle(how)) : exit.call(document);
  const say = (extra) => tell({ op: want ? "enter" : "leave", ...extra });

  // All that is needed to bring it back to where it is now.
  function remember(player, video) {
    const site = siteOf(video);
    home = {
      player,
      video,
      site,
      at: rectOf(site),
      style: [video.style.width, video.style.height],
      part: partOf(player, video),
      rect: rectOf(shape(video) ? video : site),
      box: boxOf(video),
      inner: [innerWidth, innerHeight],
      least: innerHeight + (allOfScreen() ? 0 : 1), // what it is higher than in fullscreen
      dpr: devicePixelRatio,
      shape: shape(video),
      chain: new Set(),
      scroll: [scrollX, scrollY],
    };
    home.cut = cutOf(video, home.part);
    for (let at = video.parentElement; at && home.part.contains(at); at = at.parentElement)
      home.chain.add(at);
  }
  // YouTube sometimes puts another <video> in its player meanwhile: that one goes back to the same place.
  function replaced() {
    if (!home || home.video?.isConnected) return;
    const video = home.player.isConnected && videoIn(home.player);
    if (!video || !fits(home.player, video)) return;
    home.video = video;
    home.site = siteOf(video);
    home.part = partOf(home.player, video);
    for (let at = video.parentElement; at && home.part.contains(at); at = at.parentElement) home.chain.add(at);
  }
  // It is on another screen since, or it is another video of another shape.
  const changed = (video) =>
    home.dpr !== devicePixelRatio ||
    (home.shape && shape(video) && Math.abs(shape(video) / home.shape - 1) > 0.01);
  function canMove(player, video) {
    if (lessMotion()) return false;
    if (want) return fits(player, video) && cutOf(video, partOf(player, video)) !== false;
    return video?.isConnected && !changed(video);
  }

  // Everything up to the first `await` happens in the press itself: the browser gives fullscreen
  // only to that, and Twitch changes its page right after.
  async function work(player, how) {
    if (!want) replaced();
    const video = want ? videoIn(player) : home?.video;
    if (!canMove(player, video)) {
      home = null;
      return plainly(player, how);
    }
    if (want) remember(player, video);
    const began = performance.now();
    const first = want;
    note("ask");
    hush();
    desktop = unaware = true;
    catchWheel();
    astray = false;
    rest = REST.normal;
    // Above all that before it moves, still in its place. On Twitch always: its page changes already at the press.
    // The desktop covers the page at once, and holds the movement until this is drawn.
    const cut = want && home.cut;
    const liftFirst = !!(want && !cut && (video.closest(".persistent-player") || hidden(video)));
    const covered = answer("covered", 1500);
    const at = cut && { seen: cut.seen, lift: { x: home.box.x + cut.by.x, y: home.box.y + cut.by.y } };
    say({ box: home.box, radius: corner(video), hold: liftFirst || !!cut, ...at });
    veil(video);
    if (want) pinTwitch(video);
    let drawn = null;
    if (liftFirst) {
      lift(video, "full", false);
      drawn = shown().then(() => {
        if (desktop) tell({ op: "move" });
      });
    }
    if (!(await covered)) {
      // the desktop itself gives up sooner
      giveUp();
      return plainly(player, how);
    }
    let refused = null;
    try {
      if (cut) {
        // The movement waits until all of it is in the desktop's film. Not before the cover is there: it would be seen.
        lift(video, "home", true);
        unpinTwitch();
        await shown();
        if (desktop) tell({ op: "move" });
      }
      await drawn;
      if (want !== first) say({ turn: true });
      turnable = true;
      await sleep(Math.max(0, FADE - (performance.now() - began)));
      await setOff(video);
      refused = await change(player, how, video, began);
      await land();
    } finally {
      await putBack(); // whatever has happened, the page is its own again
    }
    if (refused) throw refused;
  }
  const placeNow = () => (want ? "full" : "home");
  // What was just changed is on the screen, and in the desktop's film.
  async function shown() {
    await frames(2);
    await sleep(LAG);
  }
  function giveUp() {
    freeWheel();
    drop();
    wipe();
    unveil();
    unpinTwitch();
    if (desktop) tell({ op: "cancel" });
    unaware = false;
    if (!want) home = null;
  }
  // The video leaves its page, and the desktop finds it by its marker from now on.
  async function setOff(video) {
    if (lifted) moveTo(placeNow(), true);
    else lift(video, placeNow(), true);
    unpinTwitch();
    note("lifted");
    await shown();
    hold();
    tell({ op: "track" });
    await sleep(8);
  }
  // Browser and website change under the cover, as often as it is turned back. Says why, if the browser refused.
  async function change(player, how, video, began) {
    let refused = null;
    for (;;) {
      while (!!full() !== want) {
        const to = want;
        if (lifted.getAttribute("data-sf-up") !== placeNow()) {
          moveTo(placeNow());
          await shown();
          if (want !== to) continue;
        }
        note("request " + to);
        try {
          await plainly(player, how);
        } catch (error) {
          refused = error;
          want = !!full();
          if (desktop) say({ turn: true });
          break;
        }
        hush(); // one from before a turn has the wrong size
        await arrived(to);
        listen(video);
      }
      if (!astray) await sleep(Math.max(0, rest - (performance.now() - began)));
      if (!!full() !== want) continue;
      const to = want;
      await letGo();
      keepUp();
      unaware = false;
      await settled(video, to);
      if (want === to) return refused;
      hold();
      unaware = true;
    }
  }
  // The desktop keeps its last picture while the video goes back into its page.
  async function land() {
    turnable = false;
    ending = true;
    if (!desktop || astray) return;
    const locked = answer("locked", 1500);
    clear = false;
    if (echo && !(home.cut && !want)) tell({ op: "echo" });
    tell({ op: "ready" });
    await locked;
  }
  async function putBack() {
    turnable = false;
    ending = true;
    await letGo();
    atOnce();
    drop();
    unpinTwitch();
    await frames(2);
    // The desktop lets through what is below it from the first picture on that has no marker: this one.
    const spoken = clear && desktop && !astray && speak();
    if (!spoken) hush();
    wipe();
    await frames(1);
    unveil();
    if (spoken) await sleep(STAY - 20);
    if (desktop) tell({ op: "clean" });
    // Only when the desktop's last picture is gone: it would stand still above a page that moves.
    const { video } = home;
    const mine = round;
    setTimeout(() => mine === round && glide(video), spoken ? 20 : STAY);
    if (!full()) home = null;
    note("end");
  }

  const define = (on, names, value) => {
    for (const name of names)
      if (name in on)
        Object.defineProperty(on, name, { value, configurable: true, writable: true, enumerable: true });
  };
  function enter(player, how) {
    return !running && full()
      ? request.call(player, settle(how))
      : go(true, running ? home?.player || player : player, how);
  }
  function leave(doc) {
    return doc === document && (running || (home && full())) ? go(false, home?.player) : exit.call(doc);
  }
  define(Element.prototype, ["requestFullscreen"], function requestFullscreen(options) {
    return enter(this, options);
  });
  define(
    Element.prototype,
    ["webkitRequestFullscreen", "webkitRequestFullScreen", "mozRequestFullScreen"],
    function webkitRequestFullscreen() {
      enter(this).catch(() => {});
    },
  );
  define(Document.prototype, ["exitFullscreen"], function exitFullscreen() {
    return leave(this);
  });
  define(
    Document.prototype,
    ["webkitExitFullscreen", "webkitCancelFullScreen", "mozCancelFullScreen"],
    function webkitExitFullscreen() {
      leave(this).catch(() => {});
    },
  );

  // Escape comes to the page (see bridge.js and `settle` above), or the browser would be out
  // before the desktop knows. A website that asked for the key itself, such as a game, keeps it.
  const keyboard = window.Keyboard?.prototype;
  const lock = keyboard?.lock;
  let ownLock = false;
  if (lock)
    keyboard.lock = function (...keys) {
      ownLock = true;
      return lock.apply(this, keys);
    };
  addEventListener(
    "keydown",
    (event) => {
      // The same key again, before it is over: the website may well ignore it, not knowing of the
      // switch yet or having only just heard, so it is not asked.
      if (
        running &&
        home &&
        event.isTrusted &&
        event.code === firstKey &&
        !event.ctrlKey &&
        !event.altKey &&
        !event.metaKey
      ) {
        event.stopImmediatePropagation();
        event.preventDefault();
        if (event.repeat) return;
        if (ending) go(!want, home.player, undefined, event.code).catch(() => {});
        else turn(!want);
        return;
      }
      if (event.key !== "Escape" || !event.isTrusted || ownLock || !(full() || running)) return;
      event.stopImmediatePropagation();
      event.preventDefault();
      if (event.repeat || (running && !want)) return; // held, or on its way out already: it never turns back in
      leave(document).catch(() => {});
    },
    true,
  );
})();
