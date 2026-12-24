// Copied from projects/ten-dat-ten-nguoi/web/book.js at commit 03e9a2ee; fixes made there are brought over by
// diff, so the code here keeps its names and order. Left out: the other language and the 54 entries. Added:
// spreads whose left page is only there sideways (seenCopy); headlines that scroll when the text is large (.say);
// the meanings of the words (.meaning), which are notes in all else.
//
// The turning pages. Without this file all spreads stand one below the other.
//
// A stop is what is open at one time: sideways the two pages of a spread, upright one page.
// `at` is the open stop and `aim` the one the reader has asked for; while they differ, one
// sheet after the other turns. A turn is always between a low stop and a high one, and `t`
// (--turn in the style sheet) is 0 when the low one is open and 1 when the high one is.
(() => {
  const TURN = 660, HURRY = 150; // ms; the short one while more presses wait
  const SLIP = 12;               // px a finger moves before it counts
  const EDGE = 0.12;             // the outer part of a page that turns it when clicked
  const DEPTH = 4;               // the eye's distance in page widths, as --deep in the style sheet

  const root = document.documentElement;
  const book = document.querySelector(".book");
  const spreads = [...book.querySelectorAll(".spread")];
  const pages = [...book.querySelectorAll(".page")];
  const buttons = [[document.getElementById("prev"), -1], [document.getElementById("next"), 1]];
  const hint = document.querySelector(".hint");
  const live = document.querySelector("[aria-live]");
  const sideways = matchMedia("(orientation: landscape)");
  const narrow = matchMedia("(max-width: 599px)");
  const calm = matchMedia("(prefers-reduced-motion: reduce)");

  let stops = [];
  let at = 0;
  let aim = 0;
  let turn = null; // {to, low, high, parts, t, run}; run is null while a finger holds the sheet
  let hold = null; // the finger or mouse button that is down
  let here = "";   // the id of the place the reader is at
  let found = "";  // the same when the open pages were laid out: another one since is the reader's own choice
  const where = new Map(); // the section that each page was last seen open at
  let stayed = null; // {entry, top}: what was brought into view again when the phone was turned
  let held = null; // what had the focus when its page closed or its button went out of use
  let last = null; // what had the focus last, if it was on a page
  let goal = null; // where a followed link leads: the focus goes there
  let frame = 0;   // the animation frame that is asked for

  const spreadOf = (stop) => stop[0].parentElement;
  const blank = (page) => page.hasAttribute("data-blank"); // left out upright
  const empty = (page) => page.dataset.blank === "";       // and nothing on it sideways either
  const clamp = (x, low, high) => Math.min(high, Math.max(low, x));

  // Where the left page is only there sideways (data-blank="upright"), its headline and notes stand on the right
  // page too, and the style sheet shows one of the two. For a place in the notes that are not shown: the same
  // place in those that are. An address, the focus and open notes go there.
  function seenCopy(element) {
    const shown = (e) => e.getClientRects().length > 0;
    const notes = element?.closest(".notes");
    if (!notes || shown(notes)) return element;
    const other = [...notes.closest(".spread").querySelectorAll(".notes")].find(shown);
    if (!other) return element;
    return other.querySelectorAll("*")[[...notes.querySelectorAll("*")].indexOf(element)] ?? other;
  }

  // Open notes that are not shown would keep the arrow keys from turning the page.
  function openSeen(notes) {
    const seen = seenCopy(notes);
    if (seen !== notes) { notes.open = false; seen.open = true; }
  }

  function layOut() {
    stops = sideways.matches
      ? spreads.map((s) => [...s.querySelectorAll(".page")])
      : pages.filter((p) => !blank(p)).map((p) => [p]);
  }

  function stopOf(page) {
    const found = stops.findIndex((s) => s.includes(page));
    return found >= 0 ? found : Math.max(0, stops.findIndex((s) => spreadOf(s) === page.parentElement));
  }

  // At rest

  function rest() {
    const open = stops[at];
    holdFocus();
    for (const p of pages) {
      const seen = open.includes(p);
      if (seen) p.dataset.part = "open"; else delete p.dataset.part;
      p.removeAttribute("data-away");
      p.inert = !seen;
      if (!seen) for (const d of p.querySelectorAll(".notes[open]")) d.open = false;
    }
    // A closed spread is a region with a name: a screen reader would tell of it, and find nothing in it.
    for (const s of spreads) s.inert = s !== spreadOf(open);
    for (const e of book.parentElement.querySelectorAll('[style*="--turn"]')) e.style.removeProperty("--turn");
    delete book.dataset.turning;
    book.dataset.at = spreadOf(open).id;
    if (sideways.matches) delete book.dataset.page; else book.dataset.page = open[0].id;
    offer();
    locate();
    found = here;
    giveFocus();
  }

  function offer() {
    for (const [button, way] of buttons) {
      const off = !stops[aim + way];
      if (off && document.activeElement === button) { held = button; button.blur(); }
      button.disabled = off;
    }
  }

  // The focus. A page that closes, or a button that goes out of use, would drop it, and the
  // keys would no longer scroll. So it is kept in mind and given to the open page.

  function holdFocus() {
    if (document.activeElement?.closest(".page")) held = document.activeElement;
  }

  addEventListener("focusin", (e) => { last = e.target.closest(".page") ? e.target : null; });
  // A press on empty ground takes the focus away, and the reader means it. A change of address does so too.
  let pressed = false;
  addEventListener("mousedown", () => { pressed = true; }, true);
  // A link that is dragged, or a button let go outside the window, brings no mouseup.
  for (const over of ["mouseup", "dragend", "pointercancel", "keydown"]) addEventListener(over, () => { pressed = false; }, true);
  addEventListener("blur", () => { pressed = false; }); // the window's own, not that of an element
  addEventListener("focusout", (e) => { if (pressed && !e.relatedTarget) last = null; });

  const usable = (e) => (e.closest(".page") ? !e.closest(".page").inert : !e.disabled);

  function giveFocus() {
    const was = seenCopy(held), to = goal, now = document.activeElement;
    held = goal = null;
    if (!was || (now && now !== document.body && now !== was && seenCopy(now) !== was)) return; // the reader has gone elsewhere
    let next = (to?.matches("details") ? to.querySelector("summary") : to) || (usable(was) ? was : null);
    if (!next) {
      const open = stops[at], side = was.closest(".page")?.classList[1];
      const texts = open.map((p) => p.querySelector(".text")).filter(Boolean);
      next = texts.find((t) => side && t.parentElement.classList.contains(side)) || texts[0]
        || open.find((p) => !empty(p)) || open[0];
    }
    if (next === now) return;
    if (next.tabIndex < 0) next.tabIndex = -1;
    next.focus({ preventScroll: true });
  }

  function arrive(to, push) {
    at = to;
    turn = null;
    stayed = null;
    rest();
    if (push) tell(at);
    // Upright a spread has two pages with one name: say which.
    const both = [...spreadOf(stops[at]).querySelectorAll(".page")].filter((p) => !blank(p));
    const which = sideways.matches || both.length < 2 ? "" : ` (${both.indexOf(stops[at][0]) + 1}/${both.length})`;
    live.textContent = spreadOf(stops[at]).getAttribute("aria-label") + which;
  }

  // The address names a page as soon as the sheet that leads to it is on its way, so that the
  // browser's Back during a turn takes back this turn and not the one before it.
  function tell(to) {
    const page = stops[to].find((p) => !blank(p));
    if (history.state?.link !== undefined) history.replaceState({ page: history.state.page }, ""); // turned away: see keep()
    history.pushState({ page: page.id }, "", `#${page.parentElement.id}`);
  }

  // The page that the address and its state name.
  const named = () => document.getElementById(history.state?.page ?? "") || find(location.hash).page;

  // A turn

  function begin(to) {
    const [low, high] = at < to ? [stops[at], stops[to]] : [stops[to], stops[at]];
    holdFocus(); // a page loses it as soon as it faces away
    spreadOf(stops[to]).inert = false; // while the sheet turns both spreads are seen
    turn = { to, low, high, t: at < to ? 0 : 1, run: null };
    if (sideways.matches) {
      low[0].dataset.part = "under-left";
      low[1].dataset.part = "front";
      high[0].dataset.part = "back";
      high[1].dataset.part = "under-right";
    } else {
      low[0].dataset.part = "front";
      high[0].dataset.part = "under-right";
    }
    // --turn does not run down to every word of the book, which would be styled again in each
    // frame. Safari does not pass it on when asked with `inherit`, so each part gets it here.
    turn.parts = [...low, ...high].flatMap((p) => [p, p.lastElementChild]);
    paint(turn.t);
    book.dataset.turning = at < to ? "next" : "prev";
  }

  function paint(t) {
    turn.t = t;
    for (const e of [book, ...turn.parts]) e.style.setProperty("--turn", t);
    if (!sideways.matches) return;
    // The side of the sheet that faces away. The style sheet hides it too, but Safari
    // can let a page that scrolls shine through.
    turn.low[1].toggleAttribute("data-away", t > 0.5);
    turn.high[0].toggleAttribute("data-away", t <= 0.5);
  }

  const calmly = (u) => u * u * (3 - 2 * u);
  const settling = (u) => 1 - (1 - u) * (1 - u);

  function run(end, ms, ease) {
    turn.run = { from: turn.t, end, ms: Math.max(ms, 1), ease, spent: 0, last: null, late: 60 };
    if (!frame) frame = requestAnimationFrame(tick);
  }

  function tick(now) {
    frame = 0;
    const r = turn?.run;
    if (!r) return;
    // A frame that comes late holds the sheet back instead of making it jump, up to 60 ms in all.
    const gap = r.last === null ? 0 : now - r.last;
    const lost = clamp(gap - 34, 0, r.late);
    r.late -= lost;
    r.spent += gap - lost;
    r.last = now;
    const u = Math.min(1, r.spent / r.ms);
    paint(r.from + (r.end - r.from) * r.ease(u));
    if (u < 1) frame = requestAnimationFrame(tick);
    else end();
  }

  const opens = () => (turn.to > at ? 1 : 0); // the t at which the turn is complete
  // The stop that is open when the sheet has come down; its address is told. Null while a finger holds the sheet.
  const landing = () => (turn?.run ? (turn.run.end === opens() ? turn.to : at) : null);

  function end() {
    const { to, run: { end: t } } = turn;
    if (t === opens()) arrive(to, false);
    else { turn = null; rest(); } // it fell back
    step();
  }

  function step() {
    if (aim === at || turn) return;
    const to = at + Math.sign(aim - at);
    if (calm.matches) { arrive(to, true); step(); return; }
    begin(to);
    tell(to);
    run(opens(), aim === to ? TURN : HURRY, aim === to ? calmly : settling);
  }

  function hurry() {
    const r = turn.run;
    if (r && r.ms - r.spent > HURRY) run(r.end, HURRY, settling);
  }

  function press(way) {
    if (!stops[aim + way]) return;
    aim += way;
    offer();
    if (turn) hurry(); else step();
  }

  // Whatever moves is at its end at once.
  function finish() {
    hold = null;
    cancelAnimationFrame(frame);
    frame = 0;
    if (turn && !turn.run) aim = at;
    if (turn || aim !== at) {
      const far = landing(); // the stop whose address is told already
      if (aim !== at) arrive(aim, aim !== far);
      else {
        turn = null;
        rest();
        if (far !== null && far !== at) tell(at); // on and back again before the sheet has landed
      }
    }
  }

  // The address

  function find(hash) {
    let id = "";
    try { id = decodeURIComponent(hash.slice(1)); } catch { /* not an address of ours */ }
    const element = id && seenCopy(document.getElementById(id));
    const spread = element && element.closest(".spread");
    if (!spread) return { page: pages.find((p) => !blank(p)) };
    const page = element.closest(".page");
    return { page: page || [...spread.querySelectorAll(".page")].find((p) => !blank(p)) || spread.firstElementChild,
             element: page && page !== element ? element : null };
  }

  // What is seen of a page of text: the running head lies over its top.
  function frameOf(box) {
    const { top, bottom } = box.getBoundingClientRect(), head = box.querySelector("h2");
    const over = head && getComputedStyle(head).position === "sticky" ? head.offsetHeight : 0;
    return { top: top + over, bottom };
  }

  // Tab brings what it reaches into view. But if a key such as End was still scrolling the page
  // (Chromium takes some 150 ms), the rest of that scroll carries it out again. So the page is watched
  // until it has been still for 8 frames and 130 ms (such a scroll pauses for a frame or two; its first
  // scrollend comes too early), looked at once, and then left alone: whatever scrolls it later is meant.
  let tabbed = false, watch = 0;
  const leave = () => { cancelAnimationFrame(watch); };
  addEventListener("keydown", (e) => { tabbed = e.key === "Tab"; leave(); }, true);
  for (const other of ["pointerdown", "wheel"]) addEventListener(other, leave, { passive: true, capture: true });
  addEventListener("focusin", (e) => {
    const sought = e.target, box = tabbed && sought.parentElement?.closest(".text, .body");
    tabbed = false;
    leave();
    if (!box) return;
    let was = box.scrollTop, still = 0, since = performance.now();
    const look = (now) => {
      if (box.scrollTop === was) still += 1;
      else [was, still, since] = [box.scrollTop, 0, now];
      if (still < 8 || now - since < 130) watch = requestAnimationFrame(look);
      else intoView(sought, box);
    };
    watch = requestAnimationFrame(look);
  });

  function intoView(sought, box) {
    const { top, bottom } = sought.getBoundingClientRect(), frame = frameOf(box);
    if (bottom - top > frame.bottom - frame.top) return; // higher than the page: any part of it will do
    if (top < frame.top) box.scrollTop += Math.floor(top - frame.top);
    else if (bottom > frame.bottom) box.scrollTop += Math.ceil(bottom - frame.bottom);
  }

  function unfold(element) {
    for (let d = element.closest("details"); d; d = d.parentElement.closest("details")) d.open = true;
  }

  // Bring a place into view inside its page, and open it if it is closed. A page that is only laid
  // out anew (`still`) opens nothing.
  function reveal(element, still) {
    if (!element) return;
    if (!still) unfold(element);
    const box = element.closest(".text, .body");
    if (!box) return;
    const margin = parseFloat(getComputedStyle(element).scrollMarginTop) || 0;
    box.scrollTop += element.getBoundingClientRect().top - frameOf(box).top - margin;
  }

  // One meaning at a time, also where the browser does not know `name` on details.
  function closeOthers(tile) {
    for (const d of book.querySelectorAll(".meaning[open]")) if (d !== tile) d.open = false;
  }

  // What opens can move the sections. A browser opens the notes that an address names by itself, also the
  // copy that is not shown.
  book.addEventListener("toggle", (e) => {
    if (e.target.matches(".notes[open]")) openSeen(e.target);
    if (e.target.matches(".meaning[open]")) closeOthers(e.target);
    soon();
  }, true);

  // The meaning of a word lies over the lower tiles: it closes when the focus goes to another one.
  book.addEventListener("focusin", (e) => {
    const tile = e.target.closest(".meaning");
    if (tile) closeOthers(tile);
  });

  // A link on a page is followed: the address that is left keeps the link and how far its page or
  // notes were scrolled, because the notes close with their page. The way back restores them. Sideways the
  // link may be on the other page of the spread (`from`) than the one that the address names; that one
  // stays the page of this address, or the other would be in the history twice. During
  // a turn the link may be on the page that is being left: the address is already that of the other.
  function keep(a) {
    const page = a.closest(".page");
    if (stopOf(page) !== stopOf(named())) return;
    history.replaceState({ page: named().id, from: page.id, link: [...page.querySelectorAll("a")].indexOf(a),
                           top: a.closest(".text, .body")?.scrollTop }, "");
  }

  function putBack(stop) {
    const { from, link, top } = history.state ?? {};
    const a = seenCopy(document.getElementById(from ?? "")?.querySelectorAll("a")[link]);
    if (!a) return null;
    if (!stop.includes(a.closest(".page"))) { // upright the page of the link stays closed, and the other one is read now
      history.replaceState({ page: history.state.page }, "");
      return null;
    }
    unfold(a);
    if (top !== undefined) a.closest(".text, .body").scrollTop = top;
    return a;
  }

  // The address has changed: a link on a page, or the browser's back and forward.
  function follow(atOnce) {
    const { page, element } = find(location.hash);
    const kept = document.getElementById(history.state?.page ?? "");
    const to = stopOf(kept || page);
    if (landing() === to && aim === to && !element) return; // it is on its way there
    const takenBack = turn?.run && to === at && !atOnce; // Back during a turn: its sheet falls back
    if (takenBack) { hold = null; aim = at; offer(); } else {
      if (turn) aim = landing() ?? at; // presses that still wait are given up
      finish();
    }
    reveal(element);
    goal = putBack(stops[to]) ?? element;
    held ??= last; // a change of address makes the browser drop the focus, before or after it tells
    if (takenBack) { run(1 - opens(), TURN * Math.abs(1 - opens() - turn.t), settling); return; }
    if (to === at) { locate(); found = here; giveFocus(); return; }
    aim = to;
    if (calm.matches || atOnce) { arrive(to, false); return; }
    begin(to);
    run(opens(), TURN, calmly);
  }

  // The place the reader is at. Only what is open counts, and in a page of text the last
  // section that has reached its top.
  function locate() {
    if (turn) return;
    const open = stops[at], spread = spreadOf(open);
    const first = [...spread.querySelectorAll(".page")].find((p) => !blank(p));
    for (const page of open) where.set(page, placeOn(page));
    const places = open.map((page) => where.get(page)).filter(Boolean);
    here = places.at(-1)?.id
      ?? (sideways.matches || open[0] === first ? spread.id : open[0].id);
  }

  function placeOn(page) {
    const box = page.querySelector(".text");
    if (!box) return null;
    const frame = frameOf(box);
    const seen = (e) => { const r = e.getBoundingClientRect(); return r.top < frame.bottom - 40 && r.bottom > frame.top + 24; };
    // The last sections cannot reach the top. The one the reader was at when the phone was turned counts as
    // long as nothing scrolls the page, or else the one that was asked for.
    if (stayed?.top === box.scrollTop && box.contains(stayed.entry) && seen(stayed.entry)) return stayed.entry;
    if (box.scrollTop + box.clientHeight >= box.scrollHeight - 2) {
      const asked = find(location.hash).element?.closest("[data-place]");
      if (asked && box.contains(asked) && seen(asked)) return asked;
    }
    // A place reached by its link stands 16 px under the edge; allow for rounding. The first entry
    // of a page that has not been scrolled is at the edge too, but there the page itself is the place.
    return box.scrollTop > 0 ? [...box.querySelectorAll("[data-place]")]
      .filter((p) => p.getBoundingClientRect().top <= frame.top + 24).pop() : null;
  }

  // The finger

  // The open book on the screen: its edges, the fold, and the width of a page. Upright the
  // fold is the left edge.
  function measure() {
    const { left, right } = spreadOf(stops[at]).getBoundingClientRect();
    return sideways.matches ? { left, right, fold: (left + right) / 2, w: (right - left) / 2 }
      : { left, right, fold: left, w: right - left };
  }

  function edgeAt(x) {
    const { left, right, w } = measure();
    return x < left + EDGE * w ? -1 : x > right - EDGE * w ? 1 : 0;
  }

  // The angle at which the sheet's outer edge is seen at x, in page widths from the fold.
  function angle(x) {
    const plain = Math.acos(x);
    const far = Math.hypot(DEPTH, x);
    const seen = Math.atan2(x, DEPTH) + Math.acos(clamp((x * DEPTH) / far, -1, 1));
    // Near the two ends the edge comes towards the eye and is seen outside the page.
    const s = clamp((1 - Math.abs(x)) / 0.3, 0, 1);
    return plain + (seen - plain) * s;
  }

  function drag(x) {
    const { fold, w } = measure();
    const next = hold.way > 0;
    const gone = Math.max(0, (hold.from - x) * hold.way);
    // The first pixels only told a swipe from a tap; the sheet catches up with them.
    const d = Math.max(0, gone - hold.slip * (1 - clamp((gone - hold.slip) / 48, 0, 1)));
    const room = next ? hold.from - fold : sideways.matches ? fold - hold.from : w - (hold.from - fold);
    const share = d / clamp(room, w / 2, w);
    const low = sideways.matches ? -1 : 0;
    const edge = clamp(next ? 1 - share : low + share, low, 1);
    paint(angle(edge) / (sideways.matches ? Math.PI : Math.PI / 2));
  }

  const fingers = new Set();
  let dragged = false;  // the click that follows is the end of a drag
  let selected = false; // there was selected text when the button went down
  const zoomed = () => (window.visualViewport?.scale ?? 1) > 1.02;
  const marked = () => !(getSelection()?.isCollapsed ?? true);

  function letGo(back) {
    const held = turn && !turn.run && hold?.way;
    hold = null;
    if (!held) return;
    const end = back ? 1 - opens() : opens();
    if (!back) { aim = clamp(aim + Math.sign(turn.to - at), 0, stops.length - 1); offer(); tell(turn.to); }
    run(end, TURN * Math.abs(end - turn.t), settling);
  }

  // A page that is given the focus shows no ring to a reader who uses a mouse or a finger.
  addEventListener("pointerdown", () => root.classList.add("pointed"), true);
  addEventListener("keydown", () => root.classList.remove("pointed"), true);

  addEventListener("pointerdown", (e) => {
    if (e.isPrimary) fingers.clear();
    fingers.add(e.pointerId);
    dragged = false;
    selected = marked();
    if (fingers.size > 1) { letGo(true); return; }
    const on = e.target instanceof Element ? e.target : book;
    if (!book.contains(on) || on.closest(".notes[open]") || zoomed()) return;
    // A mouse also selects text, so it can only pull the sheet at its edge, beside the text.
    if (e.pointerType === "mouse" && (e.button || !edgeAt(e.clientX) || on.closest("a, summary, p, h1, h2, h3, li"))) return;
    hold = { id: e.pointerId, x: e.clientX, y: e.clientY, from: e.clientX, slip: SLIP, way: 0,
             trail: [[e.clientX, e.timeStamp]] };
  });

  addEventListener("pointermove", (e) => {
    if (e.pointerType === "mouse" && !e.buttons) {
      book.toggleAttribute("data-edge", book.contains(e.target) && !!stops[aim + edgeAt(e.clientX)] && edgeAt(e.clientX) !== 0);
    }
    if (e.pointerId !== hold?.id) return;
    const x = e.clientX, dx = x - hold.x, dy = e.clientY - hold.y;
    hold.trail.push([x, e.timeStamp]);
    if (!hold.way) {
      if (Math.hypot(dx, dy) < SLIP) return;
      if (Math.abs(dx) <= Math.abs(dy)) { hold = null; return; }
      hold.way = dx < 0 ? 1 : -1;
      dragged = true;
      if (turn) hurry();
    }
    if (calm.matches || turn?.run) { // the sheet before is still on its way: this one starts after it
      hold.from = x;
      hold.slip = 0;
      return;
    }
    if (!turn) {
      if (!stops[at + hold.way]) return;
      begin(at + hold.way);
    }
    drag(x);
  });

  addEventListener("pointerup", (e) => {
    fingers.delete(e.pointerId);
    if (e.pointerId !== hold?.id) return;
    const { way, x, trail } = hold;
    if (!way) { hold = null; return; }
    trail.push([e.clientX, e.timeStamp]);
    // Over the last 100 ms. One slow frame can swallow the start of a flick, so the speed is taken from
    // the sample before that too; after a rest that one is old. The faster of the two counts. But a finger
    // that has stood still for 60 ms has no speed, and a slip within the last frame (16 ms) is no flick.
    const moved = trail.findLastIndex(([x0]) => Math.abs(x0 - e.clientX) > 2) + 1;
    const stood = e.timeStamp - trail[moved][1] > 60;
    const late = trail.findIndex(([, t]) => e.timeStamp - t < 100);
    const [before, within] = [trail[Math.max(0, late - 1)], trail[late]].map(([x0, t0]) =>
      ((x0 - e.clientX) * way) / Math.max(16, e.timeStamp - t0)); // px per ms, onwards
    const speed = stood ? 0 : Math.abs(before) > Math.abs(within) ? before : within;
    const gone = ((x - e.clientX) * way) / measure().w;
    const go = speed > -0.3 && (gone > 0.25 || (speed > 0.35 && gone > 0));
    if (turn && !turn.run) letGo(!go);
    else { hold = null; if (go) press(way); }
  });

  addEventListener("pointercancel", (e) => { // the browser scrolls or zooms instead
    fingers.delete(e.pointerId);
    if (e.pointerId === hold?.id) letGo(true);
  });

  // Clicks and keys

  book.addEventListener("click", (e) => {
    if (dragged || selected || marked() || zoomed()) return;
    if (e.target.closest("a, button, summary, .notes[open]")) return;
    const way = edgeAt(e.clientX);
    if (way) press(way);
  });

  // Quick clicks at the edge are presses, not the choice of a word.
  book.addEventListener("mousedown", (e) => {
    if (e.detail > 1 && edgeAt(e.clientX) && !e.target.closest(".notes[open]")) e.preventDefault();
  });

  for (const [button, way] of buttons) button.addEventListener("click", () => press(way));

  addEventListener("keydown", (e) => {
    if (e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
    const notes = stops[at].map((p) => p.querySelector(".notes[open]")).find(Boolean);
    if (e.key === "Escape" && notes) {
      notes.open = false;
      notes.querySelector("summary").focus();
    }
    const way = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!way || (notes && !turn)) return; // the notes of a page that is being left do not count
    e.preventDefault();
    if (!(e.repeat && turn)) press(way); // a key held down turns one sheet after the other
  });

  // The hint, on a phone held upright until it is dismissed or the phone is turned

  let told = false;
  try { told = !!sessionStorage.getItem("hint"); } catch { /* storage is off */ }

  function hintOrNot() {
    if (sideways.matches && !told) dismiss();
    hint.hidden = told || !narrow.matches;
    root.classList.toggle("hinted", !hint.hidden);
  }

  function dismiss() {
    told = true;
    try { sessionStorage.setItem("hint", "seen"); } catch { /* storage is off */ }
  }

  hint.querySelector("button").addEventListener("click", () => { dismiss(); hintOrNot(); });

  // The phone is turned: the same page, and in a page of text the same section. Sideways two pages are open.
  // Upright the one that the address names opens, or if the reader has gone to an entry since, the page of that
  // entry, and so does the page of a link that was followed and come back to. This is then a place of its own:
  // the one in the address stays in the history. An open meaning is what the reader is at: its page wins.
  function rotated() {
    const moving = turn || aim !== at, were = new Map(where); // the lines break elsewhere already
    const reading = moving ? null : book.querySelector(".meaning[open]")?.closest(".page");
    const place = reading ?? (moving || here === found ? null : document.getElementById(here)?.closest(".page"));
    finish();
    const page = place ?? document.getElementById(history.state?.from ?? "") ?? named(), entry = moving ? null : were.get(page);
    layOut();
    at = aim = stopOf(page);
    hintOrNot();
    for (const notes of book.querySelectorAll(".notes[open]")) openSeen(notes);
    if (last && !last.getClientRects().length) held ??= last; // the browser drops the focus of what is not shown
    rest();
    if (stopOf(named()) !== at) tell(at);
    if (entry) {
      reveal(entry, true);
      stayed = { entry, top: entry.closest(".text").scrollTop };
      locate();
    }
    found = here;
  }

  let waiting = false, resized = false;
  function soon() {
    if (waiting) return;
    waiting = true;
    requestAnimationFrame(() => {
      waiting = false;
      locate();
      if (resized) found = here;
      resized = false;
    });
  }

  addEventListener("scroll", soon, { passive: true, capture: true }); // the pages of text scroll, not the window
  // In a window of another size the lines break elsewhere: another entry at the top is not the reader's choice.
  addEventListener("resize", () => { resized ||= here === found; soon(); });
  // One change brings two events. Between them the browser scrolls to the place in the address, and the
  // reader may have turned on.
  let popped = "";
  addEventListener("popstate", (e) => { popped = location.href; follow(e.hasUAVisualTransition); });
  addEventListener("hashchange", (e) => {
    if (e.newURL !== popped) { follow(false); return; }
    const a = putBack(stops[aim]);
    if (turn) return; // the focus is given when the sheet has landed
    goal = a;
    held ??= last; // Chrome has dropped the focus once more
    giveFocus();
  });
  // A link to the address that is already there changes nothing the browser would tell of.
  book.addEventListener("click", (e) => {
    const a = e.target.closest('a[href^="#"]');
    if (!a) return;
    last = a; // Safari gives a link that is clicked no focus
    if (a.hash === location.hash) follow(false); else keep(a);
  });
  sideways.addEventListener("change", rotated);
  narrow.addEventListener("change", hintOrNot);
  window.visualViewport?.addEventListener("resize", () => book.toggleAttribute("data-zoomed", zoomed()));

  // Open the book

  // The keys can scroll these. Each has a name, or a screen reader would read out all that is in it.
  for (const box of book.querySelectorAll(".text, .notes .body")) {
    const name = box.matches(".body") ? box.parentElement.querySelector(".open") : box.querySelector("h2");
    box.tabIndex = 0;
    if (!name) continue;
    name.id ||= `${box.closest("[id]").id}-name`;
    box.setAttribute("role", "group");
    box.setAttribute("aria-labelledby", name.id);
  }
  // Headline and line scroll only where large text does not fit. Then, and only then, the Tab key stops there.
  const fits = new ResizeObserver(() => {
    for (const box of book.querySelectorAll(".say")) {
      const head = box.querySelector("h2");
      head.id ||= `${box.closest(".upright, .page").id || box.closest(".spread").id}-head`;
      const more = { tabindex: 0, role: "group", "aria-labelledby": head.id };
      for (const [name, value] of Object.entries(more)) {
        if (box.scrollHeight > box.clientHeight + 1) box.setAttribute(name, value); else box.removeAttribute(name);
      }
    }
  });
  for (const e of book.querySelectorAll(".say, .say > *")) fits.observe(e);
  for (const p of pages) {
    const shade = document.createElement("i");
    shade.className = "shade";
    p.append(shade);
  }
  root.classList.add("js");
  layOut();
  hintOrNot();
  const asked = find(location.hash);
  at = aim = stopOf(document.getElementById(history.state?.page ?? "") || asked.page);
  rest();
  reveal(asked.element);
  locate();
  // The font can change where the lines break. If the reader has not moved yet, look again.
  const box = asked.element?.closest(".text, .body"), top = box?.scrollTop;
  document.fonts?.ready.then(() => {
    if (box && box.scrollTop === top && !turn) { reveal(asked.element); locate(); }
  });
})();
