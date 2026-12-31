/* Homepage: one random picture or video at a time, full screen, before the index.
   On desktop, scrolling moves between the homepage and the index view: the picture shrinks and
   leaves through the top with the project pictures coming up beneath it, while the
   white column slides in from the left. The scroll drives this directly; when it is
   let go, a spring takes over at the same speed and carries it to one of the two ends,
   so it never rests in between. Scrolling up at the top of the index goes back.
   On phones it is simply the first screen of the page, above the projects; the browser
   snaps between the two (scroll-snap in style.css), and this script only runs the pictures.
   A click or tap on the right half goes to the next picture, on the left half to the one
   before, as in the carousels; the title at the bottom right opens the picture's project.
   main.js starts it and supplies `hooks`. */
(function () {
  "use strict";

  var AUTOPLAY = 4000;     // ms each picture stays

  // Feel of the move
  var PULL = .0105;        // strength of the magnet once the scroll is let go (higher = faster)
  var LET_GO = 50;         // ms without scrolling that counts as letting go
  var COMMIT_DOWN = .01;   // share of the way after which letting go continues on, else it returns
  var COMMIT_UP = .05;     // the same when going back up to the homepage
  var NEW_SCROLL = 140;    // ms of quiet that separates one scroll from the next

  // Figma units (frame 1809 wide): where the picture may sit on the homepage
  var BOX_W = 1405, BOX_TOP = 103, BOX_BOTTOM = 175;
  var ROOM = 8;            // "move only": least space between picture and name line
  var GAP_END = 57;        // picture to first project, at the end of the move

  var body = document.body, root = document.documentElement;
  var $ = function (s) { return document.querySelector(s); };
  var active = body.classList.contains("at-home");   // on the homepage or on the way
  var t = active ? 0 : 1;  // where the move is: 0 = homepage, 1 = index view
  var moving = false, timer = null, pics = [], bag = [], current = null, token = 0, hooks = {};

  function u() { return window.innerWidth / 1809; }
  function cssPx(name) {   // a stylesheet length such as --img-w, in px
    var probe = document.createElement("div");
    probe.style.cssText = "position:absolute;visibility:hidden;width:var(" + name + ")";
    body.appendChild(probe);
    var w = probe.getBoundingClientRect().width;
    probe.remove();
    return w;
  }
  function mix(a, b, t) { return a + (b - a) * t; }

  // ------------------------------------------------------------ pictures

  var owners = new Map();  // picture -> its project

  function collect(projects) {
    var own = projects.filter(function (p) { return !p.placeholderImages; });
    var seen = {}, out = [], off = [];
    (own.length ? own : projects).forEach(function (p) {
      (p.images || []).forEach(function (m) {
        (m.items || [m]).forEach(function (x) {
          if (seen[x.src]) return;
          seen[x.src] = true;
          owners.set(x, p);
          (x.featured === false ? off : out).push(x);   // unticked in edit mode
        });
      });
    });
    return out.length ? out : off;
  }

  // random order, every picture once before any repeats
  function draw() {
    if (!bag.length) {
      bag = pics.slice();
      for (var i = bag.length - 1; i > 0; i--) {
        var j = Math.floor(Math.random() * (i + 1)), x = bag[i];
        bag[i] = bag[j]; bag[j] = x;
      }
      if (current && bag.length > 1 && bag[bag.length - 1] === current.from) bag.unshift(bag.pop());
    }
    return bag.pop();
  }

  // The pictures in the order they were shown, `spot` being the one on screen: going back
  // and forth moves along it, and new ones are drawn at either end.
  var trail = [], spot = -1, KEEP = 100;
  function ahead() {       // the one that comes next
    if (!trail[spot + 1]) trail.push(draw());
    return trail[spot + 1];
  }

  // One picture is loaded in advance, or because it was asked for with a click.
  var coming = null;       // { item, pic: promise }
  function fetchPic(item) {
    if (coming && coming.item === item) return coming;
    letGoOf(coming);
    return coming = { item: item, pic: prepare(5, item) };
  }
  function letGoOf(c) {
    if (!c) return;
    if (c === coming) coming = null;
    c.pic.then(function (pic) { if (pic !== current && pic.box.media.tagName === "VIDEO") drop(pic.box.media); }, function () {});
  }

  // loads a video up to its first frame
  function film(src) {
    var v = document.createElement("video");
    v.muted = v.loop = v.playsInline = true;
    ["muted", "loop", "playsinline", "disablepictureinpicture", "disableremoteplayback"].forEach(function (a) { v.setAttribute(a, ""); });
    v.preload = "auto";
    return new Promise(function (ok, fail) {
      var late = setTimeout(function () { drop(v); fail(); }, 12000);     // too slow: another one instead
      v.addEventListener("loadeddata", function () {
        clearTimeout(late);
        if (!current || current.box.media !== v) v.pause();
        v.currentTime = 0;
        ok(v);
      }, { once: true });
      v.addEventListener("error", function () { clearTimeout(late); fail(); });
      v.src = src;
      v.play().catch(function () {});      // iPhones load nothing until asked to play
    });
  }
  function drop(v) { v.pause(); v.removeAttribute("src"); v.load(); }

  // a video on the homepage runs only while the homepage can be seen
  function playing() {
    var m = current && current.box.media;
    if (!m || m.tagName !== "VIDEO") return;
    if (phone() ? phoneVisible : active) m.play().catch(function () {}); else m.pause();
  }

  // loads and decodes a picture before it is needed, so the change is a clean cut
  function prepare(tries, item) {
    var from = item || draw(), src = from.src, img = new Image();
    if (from.type === "video") {
      return film(src.split("/").map(encodeURIComponent).join("/")).then(function (v) {
        return { from: from, box: Picture.box(v, from).fit(v.videoWidth / v.videoHeight || 1.5) };
      }, function () {
        if (tries > 0) return prepare(tries - 1);
        throw new Error("no pictures");
      });
    }
    img.alt = "";
    img.src = src.split("/").map(encodeURIComponent).join("/");
    return img.decode().then(function () { return { from: from, box: Picture.box(img, from).fit(img.naturalWidth / img.naturalHeight || 1.5) }; }, function () {
      if (tries > 0) return prepare(tries - 1);   // unreadable file: try another
      throw new Error("no pictures");
    });
  }

  function show(pic) {
    var old = current && current.box.media;
    current = pic;
    if (old && old.tagName === "VIDEO") drop(old);
    var holder = $("#homePicture");
    holder.textContent = "";
    pic.box.classList.add("is-ready");
    holder.appendChild(pic.box);
    if (coming && coming.item === trail[spot]) coming = null;
    trail[spot] = pic.from;
    if (spot > KEEP) { trail.splice(0, spot - KEEP); spot = KEEP; }
    var p = owners.get(pic.from);
    title.textContent = p.title;
    title.href = hooks.address(p);
    if (active) place(t);
    playing();
  }

  var phoneVisible = false;
  function resting() { return phone() ? phoneVisible : active && !moving; }

  function next() {
    clearTimeout(timer);
    var mine = ++token, start = performance.now();
    // a click may have been on its way somewhere when the homepage was left
    if (current && trail[spot] !== current.from) spot = Math.max(0, trail.lastIndexOf(current.from));
    fetchPic(ahead()).pic.then(function (pic) {
      function stale() { return mine !== token || !resting(); }
      if (stale()) return;
      timer = setTimeout(function () {
        if (stale()) return;
        spot++;
        show(pic);
        next();
      }, Math.max(0, AUTOPLAY - (performance.now() - start)));
    }, function () {});
  }

  // to the next picture (1) or the one before (-1). Every click counts, also while a
  // picture is still loading; the one on screen stays until the new one can be drawn.
  function step(dir) {
    if (!resting() || !current) return;
    clearTimeout(timer);
    var mine = ++token;
    if (dir > 0) { ahead(); spot++; }
    else if (spot > 0) spot--;
    else trail.unshift(draw());             // before the first: one not seen yet
    if (trail[spot] === current.from) { next(); return; }
    fetchPic(trail[spot]).pic.then(function (pic) {
      if (mine !== token || !resting()) return;
      show(pic);
      next();
    }, function () { if (mine === token) next(); });
  }

  var title = document.createElement("a");  // the project of the picture on screen
  function buildTitle() {
    var holder = document.createElement("div");
    holder.className = "nav home__title";
    holder.id = "homeTitle";
    holder.appendChild(title);
    $("#home").appendChild(holder);
    title.addEventListener("click", function (e) {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;   // the browser opens it itself
      e.preventDefault();
      if (current && resting()) hooks.open(owners.get(current.from));
    });
  }

  buildTitle();                             // the layout moves it, so it is there from the start

  function listenClicks() {
    var home = $("#home"), down = null;
    function left(e) { return e.clientX < window.innerWidth / 2; }
    home.addEventListener("pointerdown", function (e) { down = [e.clientX, e.clientY]; });
    home.addEventListener("click", function (e) {
      if (e.target.closest("a, button") || hooks.covered()) return;
      if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 10) return;   // a drag
      step(left(e) ? -1 : 1);
    });
    home.addEventListener("mousemove", function (e) { home.classList.toggle("is-left", left(e)); });
  }

  // ------------------------------------------------------------ the move

  var geo = null;
  function measure() {
    var s = u(), W = window.innerWidth, H = window.innerHeight;
    var imgW = cssPx("--img-w"), left = cssPx("--left"), padL = cssPx("--img-left"), padT = cssPx("--img-pad");
    // the blank strip above the first picture; further down the page, pictures reach the window's top edge
    var top = Math.max(0, padT - window.scrollY);
    geo = {
      s: s, W: W, H: H, left: left, padT: padT, top: top,
      travel: H + 20 * s - top,            // how far the projects move, to be fully out of sight
      imgW: imgW,
      foot: cssPx("--footer-h"),
      // homepage size relative to the image column; 1 = pictures move without scaling (setting)
      zoom: body.classList.contains("home-moveonly") ? 1 : BOX_W * s / imgW,
      colX: left + padL + imgW / 2         // centre of the image column
    };
    $("#work").style.transformOrigin = (padL + imgW / 2) + "px " + (window.scrollY + top) + "px";   // whatever is at the top of the window
  }

  // at: 0 = homepage, 1 = index view. Everything on screen follows this one number.
  function place(at) {
    if (!geo) measure();
    if (hooks.moved) hooks.moved(at);
    var g = geo, zoom = mix(g.zoom, 1, at), x = mix(g.W / 2, g.colX, at);
    if (current) {
      var ar = current.box.ar;
      var boxW, boxH, w, h, rest;            // rest: bottom edge on the homepage
      if (g.zoom === 1) {                    // same size as in the image column, centred
        boxW = g.imgW;
        boxH = g.H - g.padT - g.foot - ROOM * g.s;
        w = Math.min(boxW, boxH * ar); h = w / ar;
        rest = Math.min((g.H + h) / 2, g.H - g.foot - ROOM * g.s);
      } else {
        boxW = BOX_W * g.s;
        boxH = g.H - (BOX_TOP + BOX_BOTTOM) * g.s;
        w = Math.min(boxW, boxH * ar); h = w / ar;
        rest = BOX_TOP * g.s + (boxH + h) / 2;
      }
      var k = zoom / g.zoom, bottom = mix(rest, g.top - GAP_END * g.s, at);
      var st = $("#homePicture").style;
      st.width = w + "px"; st.height = h + "px";
      st.transform = "translate3d(" + (x - w * k / 2) + "px," + (bottom - h * k) + "px,0) scale(" + k + ")";
    }
    $("#work").style.transform = "translate3d(" + (x - g.colX) + "px," + mix(g.travel, 0, at) + "px,0) scale(" + zoom + ")";
    // the white column: the index slides in; the footer is uncovered in place, so the
    // name stays still and turns from white to black exactly at the column's edge
    $(".index").style.transform = "translate3d(" + -g.left * (1 - at) + "px,0,0)";
    $(".footer").style.clipPath = "inset(-100vh " + g.left * (1 - at) + "px 0 0)";
  }

  var landing = false;     // on the way to one project, not to the top of the index
  var parts = ["#work", ".index", ".footer"];
  function setInert(on) { parts.forEach(function (q) { $(q).inert = on; }); }
  function phone() { return window.innerWidth <= 820; }

  var from = t, goal = t, dir = 0, v = 0, mode = "", end = t, lastInput = 0, lastFrame = 0, soft = 20;

  // begins a move from either end
  function begin() {
    if (moving) return;
    moving = true;
    settling = false;
    from = goal = t;
    v = 0;
    clearTimeout(timer);
    token++;
    if (!active) {                          // leaving the index view, upwards
      active = true;
      root.classList.add("home-lock");
      body.classList.add("at-home");
      setInert(true);
      playing();
    }
    body.classList.remove("home-rest");     // also fades the title out
    if (document.activeElement === title) title.blur();
    // leaving from further down: hide the projects above, where the picture comes in
    if (window.scrollY > 0) $("#work").style.clipPath = "inset(" + window.scrollY + "px -100vw 0 -100vw)";
    measure();
    place(t);
    grab(true);
    lastFrame = 0;
    requestAnimationFrame(frame);
  }

  // one scroll event's worth of movement: the picture column follows it one to one
  function push(px) {
    var d = px / geo.travel;
    if (mode === "magnet") goal = t;
    mode = "scroll";
    dir = d > 0 ? 1 : -1;
    soft = Math.abs(px) >= 50 ? 55 : 18;    // mouse-wheel clicks are smoothed, trackpads barely
    goal = Math.max(0, Math.min(1, goal + d));
    lastInput = performance.now();
  }

  function letGo() {
    var gone = Math.abs(goal - from), away = dir === (from === 0 ? 1 : -1);
    end = away && gone > (from === 0 ? COMMIT_DOWN : COMMIT_UP) ? 1 - from : from;
    mode = "magnet";
  }

  function go(to) {                         // click or key: the magnet alone
    if (moving && mode === "magnet" && end === to || !moving && t === to) return;
    begin();
    end = to;
    v = (to > t ? 1 : -1) * .0012;
    mode = "magnet";
  }

  function frame(now) {
    if (!moving) return;
    var dt = lastFrame ? Math.min(40, now - lastFrame) : 16;
    lastFrame = now;
    if (mode === "scroll" && performance.now() - lastInput > LET_GO) letGo();
    if (mode === "scroll") {
      var was = t;
      t += (goal - t) * (1 - Math.exp(-dt / soft));
      v = v * .5 + (t - was) / dt * .5;
      if (Math.abs(goal - t) < .0006 && (goal === 0 || goal === 1)) { t = goal; }
    } else {
      // critically damped spring, starting from the speed the scroll had
      for (var left = dt; left > 0; left -= 4) {
        var step = Math.min(4, left);
        v += (-PULL * PULL * (t - end) - 2 * PULL * v) * step;
        t += v * step;
      }
      if (end === 1 ? t >= .9995 : t <= .0005) t = end;
      t = Math.max(0, Math.min(1, t));
    }
    place(t);
    if (t === 0 && (mode === "magnet" ? end === 0 : goal === 0)) { arriveHome(); return; }
    if (t === 1 && (mode === "magnet" ? end === 1 : goal === 1)) { arriveIndex(); return; }
    requestAnimationFrame(frame);
  }

  function arriveHome() {
    moving = false; mode = "";
    used = true;
    landing = false;
    body.classList.add("home-rest");        // redraws the picture sharp at full size
    $("#work").style.clipPath = "";
    window.scrollTo(0, 0);                  // out of sight by now, wherever it was
    measure(); place(0);
    next();
  }

  function arriveIndex() {
    active = moving = false; mode = "";
    playing();
    t = 1;
    body.classList.remove("at-home", "home-rest");
    $("#work").style.clipPath = $("#work").style.transform = $("#work").style.transformOrigin = $(".index").style.transform = $(".footer").style.clipPath = "";
    setInert(false);
    if (from === 0 && !landing) window.scrollTo(0, 0);  // else: turned back before reaching the homepage
    landing = false;
    letGoOf(coming);
    settling = true;                        // see onWheel
    settleEnd = performance.now() + 2500;
    waitQuiet();
    if (hooks.done) hooks.done();
  }

  function release() {
    settling = false;
    grab(false);
    root.classList.remove("home-lock");
  }
  function waitQuiet() {
    if (!settling) return;
    if (performance.now() - lastWheel > NEW_SCROLL) { release(); return; }
    setTimeout(waitQuiet, 40);
  }

  // ------------------------------------------------------------ input

  // Trackpads keep sending scroll for a while after the fingers lift. Arriving at the
  // top of the index, from either side, uses up that leftover: only a fresh scroll
  // goes further. Leftover always fades, so a pause, a change of direction, a clear
  // speed-up or steady mouse-wheel clicks all count as fresh.
  var settling = false, settleEnd = 0, lastWheel = -1e9, lastD = 0, steady = 0, freshAtTop = false, topSince = 0;

  function pixels(e) { return e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight : 1); }

  function onWheel(e) {
    var d = pixels(e), now = performance.now();
    if (!d || e.ctrlKey) return;            // ctrl + wheel is zoom
    var size = Math.abs(d), prev = Math.abs(lastD), flipped = d * lastD < 0;
    steady = size >= 40 && size === prev ? steady + 1 : 0;
    var fresh = now - lastWheel > NEW_SCROLL || flipped || size > prev * 1.6 + 8;
    lastWheel = now; lastD = d;

    if (active) {
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();
      if (!moving) { if (d > 0) { begin(); push(d); } return; }
      // the magnet has it: fading leftover in the same direction doesn't slow it down
      if (mode === "magnet" && !fresh && !steady && (d > 0) === (end === 1)) return;
      // leftover too weak to be felt: hand over to the magnet
      if (mode === "scroll" && size < 4 && size < prev) return;
      push(d);
      return;
    }

    if (settling) {
      if (fresh || steady > 2 || now > settleEnd) release();
      else { if (e.cancelable) e.preventDefault(); e.stopPropagation(); return; }
    }
    if (phone() || e.target.closest(".settings, .mnav, .ed")) return;
    if (d < 0 && window.scrollY < 1500) ready();
    // the top of the index is a stop: going on to the homepage takes a fresh scroll
    // from there, or a mouse wheel that keeps turning for a while
    var atTop = hooks.atTop();
    if (!atTop) topSince = 0; else if (!topSince) topSince = now;
    if (fresh) freshAtTop = atTop;
    if (steady > 2 && atTop && now - topSince > 450) freshAtTop = true;
    if (d < 0 && freshAtTop && hooks.atTop()) { begin(); push(d); }
  }

  // Blocking the browser's own scroll is only needed during the move; the rest of the
  // time the listener is passive, which keeps ordinary scrolling fast.
  var held = null;
  function grab(on) {
    if (held === on) return;
    if (held !== null) window.removeEventListener("wheel", onWheel, true);
    held = on;
    window.addEventListener("wheel", onWheel, { passive: !on, capture: true });
  }

  function listen() {
    grab(active);
    var y0 = null, topStart = false;
    window.addEventListener("touchstart", function (e) {
      y0 = e.touches[0].clientY;
      topStart = !active && !phone() && hooks.atTop();
    }, { passive: true });
    window.addEventListener("touchmove", function (e) {
      if (y0 === null || phone()) return;
      var y = e.touches[0].clientY, d = y0 - y;
      if (active) {
        if (e.cancelable) e.preventDefault();
        if (!moving && d < 6) return;
      } else if (!(topStart && d < -6 && hooks.atTop())) return;
      begin(); push(d);
      y0 = y;
    }, { passive: false });
    window.addEventListener("touchend", function () { y0 = null; if (moving && mode === "scroll") letGo(); }, { passive: true });

    window.addEventListener("keydown", function (e) {
      if (phone() || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target.closest && e.target.closest("button, input, .settings")) return;
      if (active) {
        if (["ArrowDown", "PageDown", "End", " "].indexOf(e.key) !== -1) { e.preventDefault(); go(1); }
        else if (moving && ["ArrowUp", "PageUp", "Home"].indexOf(e.key) !== -1) { e.preventDefault(); go(0); }
      } else if (!e.repeat && ["ArrowUp", "PageUp"].indexOf(e.key) !== -1 && hooks.atTop()) { ready(); go(0); }
    });
    window.addEventListener("resize", function () {
      if (!active) return;
      if (phone()) { place(1); arriveIndex(); return; }   // to the phone layout, which starts at its first screen
      measure(); place(t);
    });
  }

  // a new picture for the next visit, fetched when someone heads back up
  var fetching = false, used = true;
  function ready() {
    if (fetching || !used || !pics.length) return;
    fetching = true;
    fetchPic(ahead()).pic.then(function (pic) {
      fetching = false;
      if (active && current) return;        // already under way with the last one
      used = false;
      spot++;
      show(pic);
    }, function () { fetching = false; });
  }

  // phones: pictures change while the first screen is in view, and snapping is only on
  // for the homepage and the very start of the projects, so it can't slow a flick
  // through the first one
  function listenPhone() {
    var inView = false, was = null;
    function sync() {
      var now = phone() && inView;
      if (now === was) return;
      was = phoneVisible = now;
      if (!phone()) return;
      playing();
      token++;
      clearTimeout(timer);
      if (!now) letGoOf(coming);
      if (!now || !pics.length) return;
      var st = $("#homePicture").style;
      st.width = st.height = st.transform = "";   // left over from the desktop layout
      if (current) { next(); return; }
      fetchPic(ahead()).pic.then(function (pic) { if (!current) { spot++; show(pic); } if (phoneVisible) next(); }, function () {});
    }
    new IntersectionObserver(function (en) {
      inView = en[en.length - 1].intersectionRatio >= .05;
      sync();
    }, { threshold: [0, .05] }).observe($("#home"));
    function near() {
      $("#homeTitle").classList.toggle("is-away", phone() && window.scrollY > 4);   // fades the title
      root.classList.toggle("home-snap", phone() && window.scrollY <= $("#work").offsetTop + 2);
    }
    window.addEventListener("scroll", near, { passive: true });
    window.addEventListener("resize", function () { near(); sync(); });
    near();
  }

  // the navigation's Home and Index
  function toHome() {
    if (!phone()) { ready(); go(0); return; }
    // from far down, start at the first project instead of flying past everything
    if (window.scrollY > window.innerHeight * 1.5) window.scrollTo(0, window.innerHeight);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  function toProject(scroll) {              // desktop: the same move, arriving at a project
    scroll();                               // out of sight, the page is already there
    landing = true;
    go(1);
  }
  function toIndex() {
    if (phone()) window.scrollTo({ top: $("#work").getBoundingClientRect().top + window.scrollY, behavior: "smooth" });
    else go(1);
  }

  window.Home = {
    isActive: function () { return active; },
    toHome: toHome,
    toIndex: toIndex,
    toProject: toProject,
    start: function (projects, h) {
      hooks = h;
      pics = collect(projects);
      listenClicks();
      if (active && phone()) { arriveIndex(); }
      listen();
      listenPhone();
      if (!active) return;
      setInert(true);
      measure();
      place(0);
      body.classList.add("home-rest");
      if (!pics.length) return;
      fetchPic(ahead()).pic.then(function (pic) {
        if (!active || current) return;
        spot++;
        show(pic);
        if (!moving) next();
      }, function () {});
    },
    refresh: function () { if (active) { measure(); place(t); } }
  };
})();
