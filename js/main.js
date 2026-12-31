/* Josh Joseph — portfolio
   - builds the index and the image scroll from data/projects.json
   - keeps the index in step with the images on screen
   - About section behind the name
   - settings come from data/settings.json; they can only be changed in edit mode (tools/edit.py) */
(function () {
  "use strict";

  var DATA_URL = "data/projects.json";
  var MOBILE = window.matchMedia("(max-width: 820px)");
  var STORE = "jj-portfolio-settings";
  var FONT_STORE = "jj-portfolio-fonts";
  var EXTRA_OPEN_SPACE = 60;   // Figma px added below the open entry's text

  // The site's settings, written into the page by tools/sheet_to_json.py. In edit mode,
  // changes not yet saved for everyone are kept in the browser and laid over them.
  var EDIT = window.EDIT_MODE === true, starting = true;
  var store = Object.assign({}, window.SITE_SETTINGS);
  if (EDIT) {
    var own = load(STORE) || {};
    // earlier versions saved the defaults themselves; drop those so new defaults apply
    if (!own.v) { if (own.lead === 110) delete own.lead; if (own.pad === 80) delete own.pad; own.v = 2; }
    if (own.v < 3) { delete own.bg; delete own.font; }
    if (own.v < 4) { delete own.fade; delete own.ahead; }
    Object.assign(store, own, { v: 4 });
  }
  var fonts = (window.SITE_FONTS || []).slice();
  var projects = [];
  var rows = [];
  var sections = [];
  var active = -1;
  var ticking = false;
  var gaps = {};           // project index → blank line before it (split layout)
  var groupStart = [];     // first project index of each category
  var groupOf = [];        // project index → category number
  var mainHeights = [];
  var descHeights = [];
  var secTops = [];        // document position of each project (cached, see cacheGeometry)
  var frameTop = 0;        // window position of the bracket top (cached)
  var docH = 0;
  var lead = 1;          // line spacing, 1 = the Figma design (setting)
  var prev = [];           // last values written to each row, so unchanged rows are skipped
  var jump = null;         // running title-click scroll
  var MEDIA_LOAD_DELAY = 140;  // ms a picture must stay near the screen before it loads

  var $ = function (s, el) { return (el || document).querySelector(s); };
  var el = function (tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };

  function load(key) { try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; } }
  function save(key, val) { if (!EDIT || starting) return false; try { localStorage.setItem(key, JSON.stringify(val)); return true; } catch (e) { return false; } }
  function newTab(e) { return e.metaKey || e.ctrlKey || e.shiftKey || e.altKey; }   // the browser opens the link itself
  function unit() { return window.innerWidth / (MOBILE.matches ? 540 : 1809); }

  var ROOT_PATH = (function () {
    var b = document.querySelector("base");
    return b ? new URL(b.href).pathname : location.pathname.replace(/[^/]*$/, "");
  })();

  // ---------------------------------------------------------------- build

  function build(data) {
    var site = data.site || {};
    projects = data.projects || [];
    document.querySelectorAll(".site-name").forEach(function (n) { n.textContent = site.name || ""; });

    var list = $("#indexList");
    var work = $("#work");
    var group = null;

    projects.forEach(function (p, i) {
      var firstInCat = i === 0 || projects[i - 1].category !== p.category;

      var lastInCat = i === projects.length - 1 || projects[i + 1].category !== p.category;

      // ----- index row (a blank line before each category, shown in split layout)
      if (firstInCat && i > 0) gaps[i] = true;
      var row = el("li", "row");
      if (i === 0) row.classList.add("is-first");
      if (i === projects.length - 1) row.classList.add("is-last");
      if (firstInCat) { row.classList.add("g-first"); groupStart.push(i); }
      if (lastInCat) row.classList.add("g-last");
      groupOf.push(groupStart.length - 1);
      var inn = row;
      inn.appendChild(el(firstInCat ? "button" : "span", "row__cat", firstInCat ? p.category : ""));
      var outer = el("span", "row__outer" + (firstInCat || i === projects.length - 1 ? " has-tick" : ""));
      outer.setAttribute("aria-hidden", "true");
      inn.appendChild(outer);
      inn.appendChild(el("span", "row__num", p.number));
      var inner = el("span", "row__inner");
      inner.setAttribute("aria-hidden", "true");
      inn.appendChild(inner);

      var main = el("div", "row__main");
      var title = el("a", "row__title", p.title);
      title.href = ROOT_PATH + p.slug;       // a real link: opens in a new tab, and search engines follow it
      title.draggable = false;
      title.addEventListener("click", function (e) { if (newTab(e)) return; e.preventDefault(); goTo(i); });
      main.appendChild(el("h2", "row__h")).appendChild(title);
      main.appendChild(detailsBlock(p, "row__details"));
      inn.appendChild(main);
      inn.appendChild(descBlock(p, "row__desc"));
      // a category's name goes to its first project
      if (firstInCat) { inn.firstChild.type = "button"; inn.firstChild.addEventListener("click", function () { goTo(i); }); }
      list.appendChild(row);
      rows.push(row);

      // ----- image section (sections of one category share a group, so the
      // mobile category label can stick until the next category begins)
      if (firstInCat) {
        group = el("div", "cat-group");
        var stick = el("div", "cat-sticky");
        var catName = el("button", null, p.category);
        catName.type = "button";
        catName.addEventListener("click", function () { jumpTo(i); });
        stick.appendChild(catName);
        group.appendChild(stick);
        work.appendChild(group);
      }
      var sec = el("section", "project");
      sec.id = p.slug;
      sec.setAttribute("aria-label", p.number + " " + p.title);

      var head = el("header", "project__head");
      var hnum = el("button", "project__num", p.number);
      hnum.type = "button";
      hnum.setAttribute("aria-label", p.number + " — open the project index");
      hnum.addEventListener("click", function () { openMobileNav(i); });
      head.appendChild(hnum);
      var htitle = el("button", null, p.title);
      htitle.type = "button";
      htitle.addEventListener("click", function () { openMobileNav(i); });
      head.appendChild(el("h2", "project__title")).appendChild(htitle);
      head.lastChild.style.cssText = "margin:0;font:inherit;";
      sec.appendChild(head);

      var info = el("div", "project__info");
      info.appendChild(detailsBlock(p, "project__details"));
      info.appendChild(descBlock(p, "project__desc"));
      sec.appendChild(info);

      var scale = el("div", "scale");
      scale.setAttribute("aria-hidden", "true");
      scale.appendChild(el("span", "scale__num", p.number));
      sec.appendChild(scale);

      var media = el("div", "project__media");
      (p.images || []).forEach(function (m, k) {
        var label = p.title + " — " + (k + 1);
        var onFirst = k === 0 && p.scale ? function () { sizeScale(sec, p); } : null;
        if (m.type === "row") { media.appendChild(rowElement(m, label, onFirst)); return; }
        if (m.type === "carousel") { media.appendChild(carouselElement(m.items, label, onFirst)); return; }
        var fig = el("figure");
        fig.appendChild(mediaElement(m, label, onFirst));
        media.appendChild(fig);
      });
      sec.appendChild(media);
      group.appendChild(sec);
      sections.push(sec);
    });
  }

  // ---------------------------------------------------------------- media

  var VIDEO = /\.(mp4|webm|mov|m4v)$/i;
  function encodePath(src) { return src.split("/").map(encodeURIComponent).join("/"); }

  // Every picture's space is reserved before it loads. Sizes come from
  // projects.json; a file whose size isn't there is measured once when it first
  // loads and remembered in this browser.
  var SIZE_STORE = "jj-portfolio-sizes";
  var sizes = load(SIZE_STORE) || {};
  var sizeTimer;
  function rememberSize(src, w, h) {
    if (!w || !h) return;
    sizes[src] = [w, h];
    clearTimeout(sizeTimer);
    sizeTimer = setTimeout(function () { save(SIZE_STORE, sizes); }, 300);
  }

  function setRatio(node, w, h) {
    if (w && h) node.fit(w / h);
  }

  // Pictures and videos load only once they've stayed near the screen for a
  // moment, so a long jump through the page doesn't stop to load (and decode)
  // everything it flies past. Videos play, muted and looping, only while visible.
  function mediaElement(m, label, onFirstLoad) {
    var isVideo = m.type === "video" || VIDEO.test(m.src);
    var node;
    var box;
    var known = !!(m.w && m.h);
    var learn = function (w, h) {
      if (known) return;
      rememberSize(m.src, w, h);
      setRatio(box, w, h);
      if (box.onfit) box.onfit();
      geometryChanged();
    };
    if (isVideo) {
      node = document.createElement("video");
      node.muted = true; node.loop = true; node.playsInline = true; node.autoplay = true;
      node.setAttribute("muted", ""); node.setAttribute("playsinline", ""); node.setAttribute("loop", "");
      node.setAttribute("disablepictureinpicture", ""); node.setAttribute("disableremoteplayback", "");
      node.preload = "metadata";
      node.setAttribute("aria-label", label);
      node.addEventListener("loadedmetadata", function () {
        learn(node.videoWidth, node.videoHeight);
        settled(node);
        if (onFirstLoad) onFirstLoad();
      });
      // shown once there is a frame to show
      ["loadeddata", "playing"].forEach(function (e) { node.addEventListener(e, function () { ready(box); }); });
    } else {
      node = new Image();
      node.alt = label;
      node.decoding = "async";
      node.addEventListener("load", function () {
        learn(node.naturalWidth, node.naturalHeight);
        // unpack it in the background first; only then may it be drawn
        var src = node.src, unpacked = function () {
          if (node.src === src && !node.dataset.src) ready(box);
          settled(node);
        };
        node.decode ? node.decode().then(unpacked, unpacked) : unpacked();
        if (onFirstLoad) onFirstLoad();
      });
    }
    node.addEventListener("error", function () { settled(node); });
    var dims = known ? [m.w, m.h] : sizes[m.src] || [3, 2];   // 3:2 until measured
    if (known) { node.width = m.w; node.height = m.h; }
    box = Picture.box(node, m);
    box.item = m;
    node._first = onFirstLoad;
    setRatio(box, dims[0], dims[1]);
    node.dataset.src = node._src = encodePath(m.src);
    loadWatch.observe(node);
    seeWatch.observe(box);
    if (isVideo) playWatch.observe(node); else farWatch.observe(node);
    return box;
  }

  /* Row: a folder inside a project's folder whose name ends in "(row)". Its pictures
     stand side by side, equally high, and fill the column together: each is as wide as
     its shape asks for (.picture-row in style.css). */
  function rowElement(row, label, onFirstLoad) {
    var fig = el("figure", "picture-row");
    var boxes = row.items.map(function (m, k) { return fig.appendChild(mediaElement(m, label + "." + (k + 1), k === 0 ? onFirstLoad : null)); });
    Picture.row(fig, boxes, row);          // its spacing and padding, set in edit mode
    return fig;
  }

  /* Carousel: a folder inside a project's folder. One picture at a time,
     switching every CAROUSEL_DELAY ms with a hard cut (no animation). Clicking
     the left half goes back one, the right half forward one. The shortest picture (at
     full width) sets the height, and the others are scaled to that same height, so none
     towers over the rest. It only runs while on screen. */
  var CAROUSEL_DELAY = 3000;

  function letterFor(k) {   // A, B … Z, AA, AB …
    var t = "";
    k += 1;
    while (k > 0) { k -= 1; t = String.fromCharCode(65 + (k % 26)) + t; k = Math.floor(k / 26); }
    return t;
  }

  function carouselElement(items, label, onFirstLoad) {
    var wrap = el("div", "carousel-wrap");
    var fig = el("figure", "carousel");
    fig.setAttribute("role", "group");
    fig.setAttribute("aria-roledescription", "carousel");
    fig.setAttribute("aria-label", label + " (" + items.length + " images; click left or right to step)");
    var frames = items.map(function (m, k) {
      var box = mediaElement(m, label + letterFor(k), k === 0 ? onFirstLoad : null);
      box.classList.add("carousel__frame");
      if (k === 0) box.classList.add("is-current");
      box.onfit = function () { arrange(); };
      fig.appendChild(box);
      return box;
    });
    function arrange() {
      var widest = Math.max.apply(null, frames.map(function (f) { return f.ar; }));
      fig.style.setProperty("--ar", widest.toFixed(4));
      frames.forEach(function (f) {
        var w = f.ar / widest * 100;
        f.style.width = w + "%";
        f.style.left = (100 - w) / 2 + "%";
      });
    }
    arrange();

    // letters A B C D, stacked in the number column; the current one at full strength
    var nav = el("div", "carousel__letters");
    var navList = el("ol");
    navList.setAttribute("aria-label", "Pictures");
    nav.appendChild(navList);
    var letters = items.map(function (m, k) {
      var li = el("li");
      var b = el("button", null, letterFor(k));
      b.type = "button";
      b.setAttribute("aria-label", "Picture " + letterFor(k));
      b.addEventListener("click", function () { show(k); run(); });
      li.appendChild(b);
      navList.appendChild(li);
      return b;
    });
    letters[0].setAttribute("aria-current", "true");
    wrap.appendChild(fig);
    wrap.appendChild(nav);

    // Only as many letters as fit beside the carousel: they are shown in clusters
    // (A–F, G–L …), always the one with the current picture in it.
    var cluster = 0;
    function showCluster() {
      var line = letters[cur].getBoundingClientRect().height, room = nav.clientHeight;
      if (line && room) cluster = Math.max(1, Math.floor(room / line + .02));
      if (!cluster) return;
      var first = Math.floor(cur / cluster) * cluster;
      letters.forEach(function (b, k) { b.parentNode.hidden = k < first || k >= first + cluster; });
    }

    var cur = 0, timer = null, visible = false;
    function show(k) {
      frames[cur].classList.remove("is-current");
      letters[cur].removeAttribute("aria-current");
      if (frames[cur].media.tagName === "VIDEO") frames[cur].media.pause();
      cur = (k + frames.length) % frames.length;
      frames[cur].classList.add("is-current");
      letters[cur].setAttribute("aria-current", "true");
      if (cluster) letters[cur].parentNode.hidden = false;
      showCluster();
      var m = frames[cur].media;
      if (m.tagName === "VIDEO" && !m.dataset.src) m.play().catch(function () {});
    }
    function run() {
      clearInterval(timer);
      timer = visible ? setInterval(function () { show(cur + 1); }, CAROUSEL_DELAY) : null;
    }
    fig.addEventListener("click", function (e) {
      var r = fig.getBoundingClientRect();
      show(cur + (e.clientX < r.left + r.width / 2 ? -1 : 1));
      run();   // restart the 3 s count after a click
    });
    fig.addEventListener("mousemove", function (e) {
      var r = fig.getBoundingClientRect();
      fig.classList.toggle("is-left", e.clientX < r.left + r.width / 2);
    });
    if (window.ResizeObserver) new ResizeObserver(showCluster).observe(nav);
    new IntersectionObserver(function (en) { visible = en[0].isIntersecting; run(); }).observe(fig);
    return wrap;
  }

  // a carousel's picture that isn't the one showing
  function hiddenFrame(node) { return node.parentNode.classList.contains("carousel__frame") && !node.parentNode.classList.contains("is-current"); }

  /* Photos far bigger than their place on the screen are drawn from a copy made at
     exactly that size (js/shrink.js), in the background. Everything else, and any photo
     that can't be done this way, is shown by the browser as usual. */
  var shrinkers = null, jobs = {}, jobId = 0;     // several workers, since some browsers unpack one picture at a time in each
  function startShrinkers() {
    shrinkers = [];
    try {
      for (var k = 0; k < ((navigator.hardwareConcurrency || 2) > 4 ? 3 : 1); k++) {
        var w = new Worker(new URL("js/shrink.js", document.baseURI));
        w.onmessage = function (e) { var done = jobs[e.data.id]; delete jobs[e.data.id]; if (done) done(e.data.bitmap); };
        w.onerror = function () {
          shrinkers = [];
          Object.keys(jobs).forEach(function (k) { var done = jobs[k]; delete jobs[k]; done(null); });
        };
        shrinkers.push(w);
      }
    } catch (err) { shrinkers = []; }
  }
  function shrink(node, src) {
    var box = node.parentNode, m = box.item;
    var width = Math.round(node.clientWidth * Math.min(window.devicePixelRatio || 1, 3));
    if (MOBILE.matches || !width || !m.w || m.w < width * 1.4 || !/\.(jpe?g|png)$/i.test(m.src)) return false;
    if (!shrinkers) startShrinkers();
    if (!shrinkers.length) return false;
    jobs[++jobId] = function finish(bitmap) {
      // handing a big picture over costs a moment: off screen, that waits until the page is still
      if (bitmap && !box.seen && (jump || drive.raf)) { setTimeout(function () { finish(bitmap); }, 90); return; }
      if (!bitmap || Math.abs(bitmap.width / bitmap.height / box.raw - 1) > .02) { node.src = src; return; }
      var c = document.createElement("canvas");
      c.width = bitmap.width; c.height = bitmap.height;
      c.getContext("bitmaprenderer").transferFromImageBitmap(bitmap);
      c.setAttribute("role", "img");
      c.setAttribute("aria-label", node.alt);
      dropCopy(box);
      ["left", "top", "width", "height"].forEach(function (k) { c.style[k] = node.style[k]; });
      box.copy = c;
      box.appendChild(c);
      ready(box);
      if (node._first) node._first();
      settled(node);
    };
    shrinkers[jobId % shrinkers.length].postMessage({ id: jobId, src: new URL(src, document.baseURI).href, width: width });
    return true;
  }
  function dropCopy(box) {
    if (!box.copy) return;
    box.copy.width = box.copy.height = 0;      // gives the memory back at once
    box.copy.remove();
    box.copy = null;
  }
  // after the window has grown, copies that have become too small are made again
  function checkCopies() {
    document.querySelectorAll(".pic > canvas").forEach(function (c) {
      var node = c.parentNode.media;
      if (node.clientWidth * Math.min(window.devicePixelRatio || 1, 3) > c.width * 1.1) { node.dataset.src = node._src; loadWatch.observe(node); }
    });
  }

  function loadMedia(node) {
    if (!node.dataset.src) return;
    var src = node.dataset.src;
    loading.add(node);
    wanted.delete(node);
    delete node.dataset.src;
    loadWatch.unobserve(node);
    if (node.tagName === "VIDEO" || !shrink(node, src)) node.src = src;
    if (node.tagName === "VIDEO" && node._visible && !hiddenFrame(node)) node.play().catch(function () {});
  }

  /* Loading. Unpacking a big photo takes about a tenth of a second, so pictures wait
     while the page is racing past, then load a few at a time, nearest first. Pictures
     left far behind are let go again and come back the same way (from the browser's
     cache), which also keeps memory in check. */
  var wanted = new Set(), loading = new Set(), pumpTimer = null;

  // How far ahead (setting): distance from the screen in px at which pictures load, how
  // long they must stay within it, how many load at a time, and where they are let go.
  // "far" also loads the first pictures of the neighbouring projects.
  var REACH = { near: { px: 1200, stay: MEDIA_LOAD_DELAY, once: 3, drop: 7000 }, far: { px: 5000, stay: 40, once: 5, drop: 14000 } };
  if ((navigator.hardwareConcurrency || 2) <= 4) REACH.near.once = REACH.far.once = 2;     // slower computers
  function reach() { return REACH[store.ahead === false ? "near" : "far"]; }

  function neighbours() {
    if (store.ahead === false || !secTops.length) return;
    var i = currentProject();
    [i, i + 1, i - 1, i + 2].forEach(function (k) {
      if (sections[k]) Array.prototype.slice.call(sections[k].querySelectorAll(".pic:not(.carousel__frame) > [data-src], .carousel__frame.is-current > [data-src]"), 0, 2).forEach(function (n) {
        if (!wanted.has(n)) { n._since = 0; wanted.add(n); }
      });
    });
    pump(0);
  }

  function settled(node) { loading.delete(node); pump(0); }

  function pump(delay) {
    if (pumpTimer || !wanted.size) return;
    pumpTimer = setTimeout(function () {
      pumpTimer = null;
      if (jump || drive.raf) { pump(90); return; }
      var now = performance.now(), mid = window.innerHeight / 2;
      var next = Array.from(wanted).filter(function (n) { return now - n._since >= reach().stay; }).map(function (n) {
        var r = n.parentNode.getBoundingClientRect();
        return { node: n, far: Math.max(0, r.top - mid, mid - r.bottom) + (hiddenFrame(n) ? 400 : 0) };
      }).sort(function (a, b) { return a.far - b.far; });
      while (next.length && loading.size < reach().once) loadMedia(next.shift().node);
      if (wanted.size && loading.size < reach().once) pump(60);
    }, delay);
  }

  var loadWatch, farWatch;
  function watchLoading() {
    if (loadWatch) { loadWatch.disconnect(); farWatch.disconnect(); wanted.clear(); }
    loadWatch = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) { e.target._since = performance.now(); wanted.add(e.target); }
        else wanted.delete(e.target);
      });
      pump(reach().stay);
    }, { rootMargin: reach().px + "px 0px" });

    farWatch = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        var n = e.target;
        if (e.isIntersecting || n.dataset.src || loading.has(n) || !n._src) return;
        n.parentNode.classList.remove("is-ready");
        unfade(n.parentNode);
        dropCopy(n.parentNode);
        n.dataset.src = n._src;
        n.removeAttribute("src");
        loadWatch.observe(n);
      });
    }, { rootMargin: reach().drop + "px 0px" });

    document.querySelectorAll(".project__media .pic").forEach(function (box) {
      if (box.media.dataset.src) loadWatch.observe(box.media);
      if (box.media.tagName !== "VIDEO") farWatch.observe(box.media);
    });
  }
  watchLoading();

  /* Fade-in setting. Pictures that were loaded before they came on screen are simply
     there. Only one that arrives while its gray place is already in view fades in, as
     after scrolling very far very fast. The fade is counted in frames actually drawn: a
     browser busy unpacking a big picture would otherwise skip straight to the end. */
  var FADE = 90;           // ms a fade takes
  var fading = new Set(), fadeRaf = 0, fadeLast = 0;

  function setShow(box, v) { box.show = v; box.style.setProperty("--show", v.toFixed(3)); }
  function ready(box) {
    if (box.classList.contains("is-ready")) return;
    box.classList.add("is-ready");
    if (!box.seen || !has("pic-fade")) { setShow(box, 1); return; }
    setShow(box, 0);
    box.drawn = 0;
    fading.add(box);
    if (!fadeRaf) fadeRaf = requestAnimationFrame(fadeFrame);
  }
  function unfade(box) { fading.delete(box); setShow(box, 0); }     // let go again: back to gray
  function fadeFrame(now) {
    var dt = fadeLast ? now - fadeLast : 16;
    fadeLast = now;
    fading.forEach(function (box) {
      if (!box.seen) { setShow(box, 1); fading.delete(box); return; }
      if (box.drawn++ < 2) return;                    // give it two frames to be drawn, unseen
      setShow(box, Math.min(1, box.show + Math.min(dt, 20) / FADE));
      if (box.show === 1) fading.delete(box);
    });
    fadeRaf = fading.size ? requestAnimationFrame(fadeFrame) : 0;
    if (!fadeRaf) fadeLast = 0;
  }
  var seeWatch = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) { e.target.seen = e.isIntersecting; });
  });

  var playWatch = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      var v = e.target;
      v._visible = e.isIntersecting;
      if (e.isIntersecting && !hiddenFrame(v)) { if (!v.dataset.src) v.play().catch(function () {}); }
      else v.pause();
    });
  }, { rootMargin: "100px 0px" });

  // text with <em>…</em> around what is italic in the sheet
  function rich(node, text) {
    String(text).split(/(<em>[\s\S]*?<\/em>)/).forEach(function (part) {
      if (!part) return;
      var m = /^<em>([\s\S]*)<\/em>$/.exec(part);
      node.appendChild(m ? el("em", null, m[1]) : document.createTextNode(part));
    });
    return node;
  }

  function detailsBlock(p, cls) {
    var d = el("div", cls);
    (p.details || []).forEach(function (line) { d.appendChild(rich(el("div"), line)); });
    if (p.link) {
      var a = el("a", null, "View project");
      a.href = p.link; a.target = "_blank"; a.rel = "noopener";
      a.style.color = "inherit";
      var wrap = el("div"); wrap.appendChild(a); d.appendChild(wrap);
    }
    return d;
  }

  function descBlock(p, cls) {
    var d = el("div", cls);
    var target = d;
    if (cls === "row__desc") { target = el("div", "row__desc-in"); d.appendChild(target); }
    (p.description || []).forEach(function (para) { target.appendChild(rich(el("p"), para)); });
    return d;
  }

  // Checker scale matched to the object, when ObjectWidth + ScaleSegment are in the sheet.
  function sizeScale(sec, p) {
    var img = sec.querySelector(".project__media img, .project__media video");
    var s = sec.querySelector(".scale");
    if (!p.scale || !img || !img.clientWidth) { s.style.removeProperty("--seg"); return; }
    var seg = img.clientWidth * p.scale.segment / p.scale.objectWidth;
    var u = unit();
    seg = Math.max(6 * u, Math.min(seg, 140 * u));
    s.style.setProperty("--seg", seg + "px");
  }

  // ---------------------------------------------------------------- index geometry

  var openHeights = [];

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  // corner-to-corner height of the bracket (the clipping window less its margins;
  // read from the window because the fixed bracket is hidden in the By-category layout)
  // (kept until something changes it, since asking the browser makes it lay out the page)
  var span = null;
  function bracketSpan() { return span === null ? (span = $(".index__viewport").clientHeight - 7 * unit()) : span; }
  // …and what is left of it while the About section is up
  function openSpan() { return Math.max(60 * unit(), bracketSpan() - aboutShown); }
  function has(c) { return document.body.classList.contains(c); }

  // Positions of the projects on the page, read once and reused every scroll frame.
  function cacheGeometry() {
    var y = window.scrollY;
    // on the homepage the image column is moved and enlarged: read its true places
    var work = $("#work"), moved = Home.isActive() ? work.style.transform : null;
    if (moved !== null) work.style.transform = "none";
    secTops = sections.map(function (sec) { return sec.getBoundingClientRect().top + y; });
    // read from the clipping window, since the fixed bracket is hidden in the By-category layout
    // (phones: under the pinned name line, --bar in the stylesheet)
    frameTop = MOBILE.matches ? parseFloat(getComputedStyle($("#work")).paddingTop) : $(".index__viewport").getBoundingClientRect().top + 2 * unit();
    docH = document.documentElement.scrollHeight;
    if (moved !== null) work.style.transform = moved;
  }

  var geoTimer;
  function geometryChanged() {
    clearTimeout(geoTimer);
    geoTimer = setTimeout(function () { cacheGeometry(); holdPlace(); requestRender(); }, 60);
  }

  // After a jump, the chosen project is held in place until the visitor scrolls,
  // so nothing that changes size above it can push it away.
  var held = -1;
  function targetFor(i) { return Math.max(0, Math.min(secTops[i] - frameTop + 1, docH - window.innerHeight)); }
  function holdPlace() {
    if (held < 0 || jump) return;   // a running jump follows its target by itself
    var y = targetFor(held);
    if (Math.abs(window.scrollY - y) > 1) window.scrollTo(0, y);
  }

  // Line spacing (setting) scales the index rows and the bracket ticks with the text.
  function metrics() {
    var u = unit(), shift = 12 * u * (lead - 1);
    return { u: u, rowH: 30 * u * lead, capTop: 5 * u + shift, capMid: 11.5 * u + shift, baseline: 18 * u + shift };
  }

  // Everything scales with the window's width, so after a resize the page goes back to
  // the same spot in the same project.
  var lastWidth = window.innerWidth, spot = null, resizeTimer;
  function sectionEnd(i) { return i < secTops.length - 1 ? secTops[i + 1] : docH; }
  function onResize() {
    // noted at the first sign of a resize, while the old measurements still hold
    if (!spot && window.innerWidth !== lastWidth && !MOBILE.matches && secTops.length && window.scrollY > 1 && !jump && held < 0) {
      var at = window.scrollY + frameTop - 1, i = 0;
      while (i < secTops.length - 1 && secTops[i + 1] <= at + 1) i++;
      spot = { i: i, share: Math.max(0, (at - secTops[i]) / (sectionEnd(i) - secTops[i])) };
    }
    lastWidth = window.innerWidth;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      measure();
      if (spot && !MOBILE.matches) {
        window.scrollTo(0, secTops[spot.i] + spot.share * (sectionEnd(spot.i) - secTops[spot.i]) - frameTop + 1);
        render();
      }
      spot = null;
      checkCopies();
    }, 120);
  }

  function measure() {
    if (MOBILE.matches) { cacheGeometry(); holdPlace(); return; }
    var mt = metrics(), u = mt.u, rowH = mt.rowH, capTop = mt.capTop, baseline = mt.baseline;
    span = null;
    endDrive();
    var W = bracketSpan();
    var n = rows.length;
    var gapTotal = has("index-split") ? Object.keys(gaps).length * rowH : 0;
    rows.forEach(function (r) { r.classList.add("is-measuring"); });
    mainHeights = rows.map(function (r) { return r.querySelector(".row__main").scrollHeight; });
    descHeights = rows.map(function (r) { return r.querySelector(".row__desc").scrollHeight; });
    openHeights = rows.map(function (r, i) {
      var h = Math.max(mainHeights[i], descHeights[i]) + EXTRA_OPEN_SPACE * u;
      // when the whole list is shorter than the bracket, the open entry stretches to fill it
      var rest = gapTotal + (i === n - 1 ? (n - 1) * rowH : (n - 2) * rowH + baseline);
      return Math.max(h, W + capTop - rest, rowH + 1);
    });
    rows.forEach(function (r, i) {
      r.classList.remove("is-measuring");
      r.style.height = openHeights[i] + "px";   // full size; what shows is cut by a clip
    });
    prev = [];
    if (!about.raf) aboutShown = about.open ? $("#about").offsetHeight : 0;
    sections.forEach(function (s, i) { sizeScale(s, projects[i]); });
    cacheGeometry();
    holdPlace();
    render();
  }

  function requestRender() {
    if (!ticking) { ticking = true; requestAnimationFrame(render); }
  }

  /* The index is driven directly by the page scroll.
     An invisible bar runs from the top edge of the next project's images
     across to the index. The next title rides on that bar and docks against
     the top of the bracket when its images reach the top.
     - An entry taller than the bracket first slides up with the scroll, so its
       whole description can be read, while its number, title and details stay pinned.
     - Then the bar pushes the entry shut from the bottom while the next one
       opens beneath it.
     Compact (By-category layout): every category but the current one folds to
     its label alone.
     Rows only ever move (transform) and get cut (clip-path): nothing on the page
     is laid out again while scrolling, which keeps long jumps smooth. */
  function render() {
    ticking = false;
    if (MOBILE.matches || !rows.length || !openHeights.length) return;
    var mt = metrics(), u = mt.u, rowH = mt.rowH, capTop = mt.capTop, capMid = mt.capMid, baseline = mt.baseline;
    var W = openSpan(), full = bracketSpan();
    var n = rows.length;
    var sy = pageY();
    var snap = has("motion-snap"), split = has("index-split");
    var compact = split && has("index-compact");
    var gapH = split ? rowH : 0;

    var S = secTops.map(function (t) { return t - sy - frameTop; });
    var a = 0;
    for (var i = 1; i < n; i++) { if (S[i] <= 0) a = i; else break; }
    if (a < n - 1 && window.innerHeight + sy >= docH - 2) a = n - 1;

    var h = [], t = 0;
    for (i = 0; i < n; i++) h.push(rowH);
    var oa = openHeights[a];
    var bar = a < n - 1 ? S[a + 1] : Infinity;
    if (a < n - 1) {
      // the entry closing evenly over the whole project: fully open where the project
      // begins (for the first one, the top of the page), shut where the next one does
      var gone = a ? -S[a] - 1 : sy, length = a ? S[a + 1] - S[a] - 1 : secTops[1] - frameTop;
      var even = oa * (1 - clamp(gone / Math.max(1, length), 0, 1));
      // used when scrolling from the left column, and whenever a project's pictures are
      // shorter than its text, which would otherwise start out partly scrolled away
      if (oa > length) bar = even;
      else if (drive.mix > 0) bar = Math.min(bar, oa) * (1 - drive.mix) + even * drive.mix;
    }
    var excess = Math.max(0, oa - W);
    var ya = clamp(bar - oa, -excess, 0);
    if (a === n - 1 && excess) {
      var secH = (n > 1 ? docH : secTops[a] + 1) - secTops[a];
      var range = Math.max(1, secH - (window.innerHeight - frameTop));
      ya = -excess * clamp(-S[a] / range, 0, 1);
    }
    if (a < n - 1) {
      var yn = snap ? ya + oa : clamp(bar, 0, ya + oa);
      if (yn - ya < rowH) ya = yn - rowH;
      h[a] = yn - ya;
      t = clamp(1 - yn / Math.min(oa, W), 0, 1);
      h[a + 1] = rowH + t * (openHeights[a + 1] - rowH);
    } else { h[a] = oa; }

    // compaction: how open each category is (1 = every line, 0 = label only)
    var gOpen = groupStart.map(function () { return compact ? 0 : 1; });
    if (compact) {
      gOpen[groupOf[a]] = 1;
      if (a < n - 1 && groupOf[a + 1] !== groupOf[a]) { gOpen[groupOf[a]] = 1 - t; gOpen[groupOf[a + 1]] = t; }
    }
    var summary = [];
    for (i = 0; i < n; i++) {
      var g = groupOf[i], c = gOpen[g];
      // a folded category shows its label alone; the next one shows its first
      // entry only once the scroll has started opening it
      summary.push(compact && groupStart[g] === i && i !== a && (i === a + 1 ? c <= 0 : c < .5));
      if (i === a || i === a + 1 || c >= 1 || groupStart[g] === i) continue;
      h[i] = h[i] * c;
    }

    // stack the rows (with a blank line between categories in split layout)
    var tops = [], y = 0;
    for (var k = 0; k < n; k++) {
      if (gaps[k]) y += gapH;
      tops.push(y);
      y += h[k];
    }
    var endRow = summary[groupStart[groupOf[n - 1]]] ? groupStart[groupOf[n - 1]] : n - 1;
    var listEnd = tops[endRow] + (h[endRow] > rowH + .5 ? h[endRow] : baseline);

    var base = Math.max(0, tops[a] - ya);
    var pan = base;

    var topRow = 0;
    while (topRow < n - 1 && tops[topRow] + h[topRow] - pan <= 0) topRow++;

    for (var r = 0; r < n; r++) {
      var row = rows[r], o = openHeights[r];
      var p = prev[r] || (prev[r] = {});
      var yr = tops[r] - pan;
      var hr = Math.round(h[r] * 10) / 10;
      // rows far outside the bracket are left alone. Its full height counts, even while About
      // covers part of it: a row skipped in there would still be at its old place, on top of
      // the others, when About closes
      var off = yr > full + 40 * u || yr + hr < -40 * u;
      if (off && p.off) continue;
      p.off = off;
      var ty = Math.round(yr * 10) / 10;
      if (p.y !== ty) { row.style.transform = "translate3d(0," + ty + "px,0)"; p.y = ty; }
      if (p.h !== hr) {
        row.style.clipPath = "inset(0 0 " + Math.max(0, o - hr) + "px 0)";
        // the description begins on the title line, so it has its own cut, tied to the row's
        var vis = (hr - rowH) * (o / (o - rowH));
        row.querySelector(".row__desc").style.clipPath = "inset(0 0 " + Math.max(0, descHeights[r] - vis + 2) + "px 0)";
        var act = hr > rowH + .5;
        if (p.active !== act) { row.classList.toggle("is-active", act); p.active = act; }
        p.h = hr;
      }
      var pin = r === topRow && yr < 0 && hr > rowH + .5 ? Math.round(clamp(-yr, 0, hr - mainHeights[r]) * 10) / 10 : 0;
      if (p.pin !== pin) {
        row.querySelector(".row__main").style.transform = row.querySelector(".row__num").style.transform = pin ? "translate3d(0," + pin + "px,0)" : "";
        p.pin = pin;
      }
      var tickOff = !split && (yr < rowH * .5 || yr + capMid - capTop > Math.min(W, listEnd - capTop - pan) - 9 * u);
      if (p.tick !== tickOff) { row.classList.toggle("tick-off", tickOff); p.tick = tickOff; }
      if (p.sum !== summary[r]) { row.classList.toggle("is-summary", summary[r]); p.sum = summary[r]; }
    }

    // one-bracket layout: the fixed bracket ends with the last entry
    var span = Math.round(clamp(listEnd - capTop - pan, rowH, W));
    if (prev.span !== span) {
      $(".index__frame").querySelectorAll(".bracket").forEach(function (b) { b.style.bottom = "auto"; b.style.height = span + "px"; });
      prev.span = span;
    }

    var docked = h[a + 1] > h[a] ? a + 1 : a;
    if (docked !== active) {
      active = docked;
      rows.forEach(function (row2, k2) { row2.querySelector(".row__title").setAttribute("aria-current", k2 === active ? "true" : "false"); });
    }
    stickyCategory(tops, h, pan, rowH, topRow, split, baseline, capTop);
  }

  // The category of the top row stays pinned at the top of the bracket until the
  // next category's label pushes it out. In the By-category layout the top of that
  // category's bracket sticks too, until its bottom corner rises to meet it.
  function stickyCategory(tops, h, pan, rowH, top, split, baseline, capTop) {
    var label = $("#indexSticky");
    var cat = projects[top].category;
    var g = groupOf[top];
    var next = groupStart[g + 1] != null ? groupStart[g + 1] : rows.length;
    var offset = Math.round((next < rows.length ? Math.min(0, tops[next] - pan - rowH) : 0) * 10) / 10;
    if (prev.cat !== cat) {
      label.textContent = cat;
      rows.forEach(function (row, k) {
        row.querySelector(".row__cat").style.visibility = projects[k].category === cat ? "hidden" : "";
      });
      prev.cat = cat;
    }
    if (prev.catY !== offset) { label.style.transform = "translate3d(0," + offset + "px,0)"; prev.catY = offset; }

    var corner = $("#indexCorner");
    var firstY = tops[groupStart[g]] - pan;
    var lastIdx = next - 1;
    var bottomY = tops[lastIdx] + Math.min(h[lastIdx], baseline) - capTop - pan;
    var show = split && firstY < 0 && bottomY > 0;
    if (corner.hidden === show) corner.hidden = !show;
    if (show) corner.style.transform = "translate3d(0," + Math.min(0, bottomY - (baseline - capTop)) + "px,0)";
  }

  function onScroll() {
    if (drive.on && Math.abs(window.scrollY - drive.y) > 2) endDrive();
    if (!drive.on) requestRender();       // the dial draws its own frames
    requestAddress();
  }

  // ---------------------------------------------------------------- addresses
  // Each project has its own address, the same as on the old Cargo site
  // (joshjoseph.xyz/matrix). Opening one lands on that project; the address bar
  // then follows the project on screen. The pages for these addresses are
  // written by tools/sheet_to_json.py.

  var addrTimer = null, shownSlug = null, siteName = "";

  function requestAddress() {
    if (addrTimer) return;
    addrTimer = setTimeout(function () { addrTimer = null; if (drive.raf) requestAddress(); else { updateAddress(); neighbours(); } }, 150);
  }

  function currentProject() {
    var line = window.scrollY + (MOBILE.matches ? window.innerHeight * .3 : frameTop + 2);
    var idx = 0;
    for (var i = 0; i < secTops.length; i++) { if (secTops[i] <= line) idx = i; else break; }
    return idx;
  }

  function updateAddress() {
    if (!secTops.length || !history.replaceState) return;
    // on phones the homepage takes the first screen of the page
    var atTop = window.scrollY < (MOBILE.matches ? Math.max(4, secTops[0] - window.innerHeight / 2) : 4);
    var p = about.open ? { slug: "about", title: "About" } : atTop ? null : projects[currentProject()];
    var slug = p ? p.slug : "";
    if (slug === shownSlug) return;
    shownSlug = slug;
    try { history.replaceState(null, "", ROOT_PATH + slug + location.search); } catch (e) {}
    document.title = p ? p.title + " — " + siteName : siteName;
    $("#pageTitle").textContent = p ? p.title : siteName;
  }

  function startSlug() {
    var fromPage = document.body.getAttribute("data-project");
    if (fromPage) return fromPage;
    if (location.hash.length > 1) return decodeURIComponent(location.hash.slice(1));
    var rest = location.pathname.slice(ROOT_PATH.length).replace(/\.html$/, "").replace(/\/$/, "");
    return rest && rest !== "index" ? decodeURIComponent(rest) : "";
  }

  function jumpTo(i) {   // straight there, no glide
    stopJump();
    cacheGeometry();
    held = i;
    window.scrollTo(0, targetFor(i));
  }

  // ---------------------------------------------------------------- mobile index pop-up
  // Tapping a project's number on the phone layout opens the index, all entries
  // closed, white on black. Choosing one shows it on the page.

  function buildMobileNav() {
    var nav = $("#mnav"), list = $("#mnavList");
    projects.forEach(function (p, i) {
      var first = i === 0 || projects[i - 1].category !== p.category;
      var li = el("li", "mrow" + (i === 0 ? " is-first" : "") + (i === projects.length - 1 ? " is-last" : "") + (first ? " has-tick" : ""));
      li.appendChild(el("span", "mrow__cat", first ? p.category : ""));
      var o = el("span", "mrow__outer"); o.setAttribute("aria-hidden", "true"); li.appendChild(o);
      li.appendChild(el("span", "mrow__num", p.number));
      var n = el("span", "mrow__inner"); n.setAttribute("aria-hidden", "true"); li.appendChild(n);
      var b = el("a", "mrow__title", p.title);
      b.href = ROOT_PATH + p.slug;
      li.addEventListener("click", function (e) {   // anywhere on the line
        if (newTab(e)) return;
        e.preventDefault();
        closeMobileNav();
        jumpTo(i);
      });
      li.appendChild(b);
      list.appendChild(li);
    });
    $("#mnavClose").addEventListener("click", closeMobileNav);
    nav.addEventListener("keydown", function (e) { if (e.key === "Escape") closeMobileNav(); });
  }

  function openMobileNav(i) {
    var nav = $("#mnav");
    nav.hidden = false;
    document.body.classList.add("mnav-open");
    var rowsM = nav.querySelectorAll(".mrow");
    rowsM.forEach(function (r, k) { r.classList.toggle("is-current", k === i); r.querySelector(".mrow__title").setAttribute("aria-current", k === i ? "true" : "false"); });
    var row = rowsM[i];
    var list = $("#mnavList");
    list.scrollTop = Math.max(0, row.offsetTop - list.clientHeight / 3);
    row.querySelector(".mrow__title").focus({ preventScroll: true });
    updateNav();
  }

  function closeMobileNav() {
    $("#mnav").hidden = true;
    document.body.classList.remove("mnav-open");
    updateNav();
  }

  /* Scrolling over the left column turns through the entries like a dial with clicks.
     Every entry is a resting place. Turning to the next one takes the same amount of
     scroll whatever its length: it gives a little at first, swings over, and slows into
     place. Let go in between, and it falls to one side or the other. A description too
     long for the column scrolls normally first; the click comes after its last line.
     The pictures on the right run along at whatever speed keeps them in step.
     drive.mix is how much the index follows this even pace (1) rather than the edge of
     the next pictures (0); it glides between the two when the pointer changes sides. */
  var CLICK = 340;         // scroll it takes to turn from one entry to the next, in px
  var GRIP = .82;          // how firmly each entry holds: 0 = slides freely, 1 = sticks
  var TIP = .2;            // let go after this share of a turn and it goes on, before it, back
  var DIAL_LET_GO = 70;    // ms without scrolling that counts as letting go

  var drive = { on: false, mix: 0, y: 0, x: 0, goal: 0, dir: 0, falling: false, raf: 0, last: 0, input: 0, size: 0, soft: 18, dial: null };

  // the page position, with the fraction of a pixel the browser's own value may lack
  function pageY() { return drive.on ? drive.y : window.scrollY; }

  // The dial's layout. x runs along it; entry i begins at base[i], can be read for
  // rest[i] px, and then turns into the next over CLICK px.
  function makeDial() {
    var n = rows.length, W = openSpan(), max = docH - window.innerHeight;
    var d = { base: [], rest: [], from: [], to: [], n: n, total: 0 };
    for (var i = 0; i < n; i++) {
      var last = i === n - 1;
      d.from[i] = i ? Math.min(max, secTops[i] - frameTop + 1) : 0;
      d.to[i] = last ? Math.max(max, d.from[i]) : Math.min(max, secTops[i + 1] - frameTop + 1);
      d.rest[i] = Math.max(0, openHeights[i] - W);
      if (last) d.rest[i] = Math.max(d.rest[i], Math.min(d.to[i] - d.from[i], 240 * unit()));
      d.base[i] = d.total;
      d.total += d.rest[i] + (last ? 0 : CLICK);
    }
    return d;
  }
  function entryAt(d, x) { var i = 0; while (i < d.n - 1 && d.base[i + 1] <= x) i++; return i; }
  function turn(q) { return q - GRIP * Math.sin(2 * Math.PI * q) / (2 * Math.PI); }

  function dialToPage(d, x) {
    var i = entryAt(d, x), s = x - d.base[i], share;
    if (i === d.n - 1) share = d.rest[i] ? Math.min(1, s / d.rest[i]) : 0;
    else {
      var open = openHeights[i];
      share = (s <= d.rest[i] ? s : d.rest[i] + turn((s - d.rest[i]) / CLICK) * (open - d.rest[i])) / open;
    }
    return d.from[i] + share * (d.to[i] - d.from[i]);
  }
  function pageToDial(d, y) {
    var lo = 0, hi = d.total;               // the relation only ever rises, so halve towards it
    for (var k = 0; k < 40; k++) { var mid = (lo + hi) / 2; if (dialToPage(d, mid) < y) lo = mid; else hi = mid; }
    return hi;
  }

  function onIndexWheel(e) {
    if (MOBILE.matches || e.ctrlKey || !secTops.length) return;
    e.preventDefault();
    var d = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight : 1);
    if (!d) return;
    var size = Math.abs(d), dir = d > 0 ? 1 : -1, fading = size <= drive.size && dir === drive.dir;
    drive.size = size;
    if (!drive.on) {
      drive.on = true;
      drive.dial = makeDial();
      drive.y = window.scrollY;
      drive.x = drive.goal = pageToDial(drive.dial, drive.y);
    } else if (fading && size < (drive.falling ? 14 : 4)) return;   // a trackpad's leftover: already let go
    if (drive.falling) drive.goal = drive.x;
    drive.falling = false;
    drive.dir = dir;
    drive.input = performance.now();
    drive.soft = size >= 50 ? 45 : 18;              // mouse-wheel clicks are smoothed, trackpads barely
    drive.goal = clamp(drive.goal + d, 0, drive.dial.total);
    if (!drive.raf) { drive.last = 0; drive.raf = requestAnimationFrame(driveFrame); }
  }

  // released: into the entry it is nearer to, in the direction it was going
  function fall() {
    var d = drive.dial, i = entryAt(d, drive.goal), q = (drive.goal - d.base[i] - d.rest[i]) / CLICK;
    drive.falling = true;
    if (i === d.n - 1 || q <= 0) return;            // resting, or reading
    var on = drive.dir > 0 ? q > TIP : q > 1 - TIP;
    drive.goal = on ? d.base[i + 1] : d.base[i] + d.rest[i];
    // the picture you'll land on goes first
    var m = sections[on ? i + 1 : i].querySelector("[data-src]");
    if (m && loading.size < reach().once) loadMedia(m);
  }

  function driveFrame(now) {
    var dt = drive.last ? Math.min(40, now - drive.last) : 16;
    drive.last = now;
    drive.raf = 0;
    var moving = false;
    if (drive.on) {
      if (!drive.falling && performance.now() - drive.input > DIAL_LET_GO) fall();
      drive.x += (drive.goal - drive.x) * (1 - Math.exp(-dt / (drive.falling ? 65 : drive.soft)));
      if (Math.abs(drive.goal - drive.x) < .4) drive.x = drive.goal;
      moving = !drive.falling || drive.x !== drive.goal;
      drive.y = dialToPage(drive.dial, drive.x);
      window.scrollTo(0, drive.y);
    }
    var to = drive.on ? 1 : 0, was = drive.mix;
    drive.mix = to ? Math.min(1, was + dt / 160) : Math.max(0, was - dt / 160);
    render();
    if (moving || drive.mix !== to) drive.raf = requestAnimationFrame(driveFrame);
    else pump(0);
  }

  // anything else that moves the page takes over again
  function endDrive() {
    if (!drive.on) return;
    drive.on = false;
    if (!drive.raf) { drive.last = 0; drive.raf = requestAnimationFrame(driveFrame); }
  }

  // Clicking a title: a quick, fixed-length glide to that project (a long jump
  // takes under a second), stopped by any wheel, touch or key.
  function goTo(i) {
    stopJump();
    cacheGeometry();
    held = i;
    var from = window.scrollY, dist = targetFor(i) - from;
    if (has("motion-snap") || Math.abs(dist) < 2) { window.scrollTo(0, targetFor(i)); return; }
    var dur = clamp(260 + Math.sqrt(Math.abs(dist)) * 3.2, 320, 850);
    var t0 = performance.now();
    var ease = function (x) { return x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
    jump = { raf: 0 };
    (function step(now) {
      var k = clamp((now - t0) / dur, 0, 1);
      // the target is looked up on every frame, in case the page changes on the way
      window.scrollTo(0, from + (targetFor(i) - from) * ease(k));
      if (k < 1) { jump.raf = requestAnimationFrame(step); return; }
      jump = null;
      cacheGeometry();
      holdPlace();
    })(t0);
  }

  // any scroll, touch, click or key: stop a running jump and let go of its project
  function stopJump() {
    held = -1;
    endDrive();
    if (jump) { cancelAnimationFrame(jump.raf); jump = null; }
  }

  // ---------------------------------------------------------------- about
  // Slides up from the bottom of the left column; the bracket gives up exactly
  // the height it takes, frame by frame. On phones it opens under the pinned name line.

  var ABOUT_MS = 140;      // how long opening or closing takes
  var about = { open: false, t: 0, raf: 0 };
  var aboutShown = 0;      // px of the section currently showing (desktop)

  function setAbout(open, instant) {
    if (open === about.open) return;
    about.open = open;
    endDrive();
    var foot = $(".footer"), box = $("#about");
    $("#nameButton").setAttribute("aria-expanded", open ? "true" : "false");
    updateNav();
    cancelAnimationFrame(about.raf);
    foot.classList.add("is-shown");
    foot.classList.remove("is-open");
    box.style.height = "";
    var phone = MOBILE.matches;
    if (phone) box.style.height = "auto";
    var full = box.offsetHeight;
    var from = about.t, to = open ? 1 : 0, t0 = performance.now();
    var dur = instant || has("motion-snap") || window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : ABOUT_MS * Math.abs(to - from);

    function frame(now) {
      var k = dur ? clamp((now - t0) / dur, 0, 1) : 1;
      about.t = from + (to - from) * (1 - Math.pow(1 - k, 1.6));   // quick start, soft stop
      if (phone) {
        box.style.height = full * about.t + "px";
        document.documentElement.style.setProperty("--about-now", full * about.t + "px");
      } else {
        aboutShown = full * about.t;
        foot.style.transform = "translate3d(0," + (full - aboutShown) + "px,0)";
        render();
      }
      if (k < 1) { about.raf = requestAnimationFrame(frame); return; }
      about.raf = 0;
      foot.style.transform = box.style.height = "";   // the stylesheet holds the end states
      foot.classList.toggle("is-open", open);
      foot.classList.toggle("is-shown", open);
      cacheGeometry();
      requestAddress();
    }
    frame(t0);
  }

  function initAbout() {
    $("#nameButton").addEventListener("click", function () { setAbout(!about.open); });
    // any other button on the page puts it away
    document.addEventListener("click", function (e) {
      if (!about.open || e.target.closest(".footer, .settings")) return;
      // (on phones, where it covers the page, a tap anywhere outside does)
      if (MOBILE.matches || e.target.closest("button, a")) setAbout(false);
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && !(EDIT && !$("#settings").hidden)) setAbout(false);
    });
  }

  // ---------------------------------------------------------------- navigation
  // Home, Index, About. It exists twice, on the homepage and in the white column, in
  // the same place, so it changes colour where the column's edge passes.

  var homeAt = 1;          // desktop: 0 on the homepage, 1 in the index view
  var aboutNext = false;   // About was clicked on the homepage: open it on arrival
  var navNow = "";

  function onPhoneHome() { return secTops.length > 0 && window.scrollY < secTops[0] - window.innerHeight / 2; }

  function updateNav() {
    var phone = MOBILE.matches;
    var home = phone ? $("#mnav").hidden && onPhoneHome() : homeAt < .5;
    var place = about.open || aboutNext && !home ? "about" : home ? "home" : "index";
    if (place === navNow) return;
    navNow = place;
    document.querySelectorAll("[data-nav]").forEach(function (b) {
      b.setAttribute("aria-current", b.getAttribute("data-nav") === place ? "true" : "false");
    });
  }

  function onNav(to) {
    var phone = MOBILE.matches, wasOpen = about.open;
    aboutNext = false;
    if (to === "about") {
      if (!phone && Home.isActive()) { aboutNext = true; Home.toIndex(); }
      else setAbout(!about.open);
      return;
    }
    setAbout(false);
    if (to === "home") { closeMobileNav(); Home.toHome(); return; }
    if (phone) {
      // from the homepage: down to the projects. Already there: the list of all of them
      if (!$("#mnav").hidden) { if (!wasOpen) closeMobileNav(); }
      else if (onPhoneHome()) Home.toIndex();
      else if (!wasOpen) openMobileNav(currentProject());
    } else if (Home.isActive()) Home.toIndex();
    else if (!wasOpen) goTo(0);
  }

  function initNav() {
    document.querySelectorAll("[data-nav]").forEach(function (b) {
      b.addEventListener("click", function (e) {
        if (newTab(e)) return;
        e.preventDefault();
        onNav(b.getAttribute("data-nav"));
      });
    });
    window.addEventListener("scroll", function () { if (MOBILE.matches) updateNav(); }, { passive: true });
    updateNav();
    // the pinned category name: back to that category's first project
    $("#indexSticky").addEventListener("click", function () { goTo(projects.findIndex(function (p) { return p.category === prev.cat; })); });
  }

  // ---------------------------------------------------------------- settings

  function applyFont(index, quiet) {
    if (!fonts.length) return;
    index = ((index % fonts.length) + fonts.length) % fonts.length;
    store.font = fonts[index].family;
    save(STORE, store);
    var fam = '"' + fonts[index].family.replace(/"/g, "") + '"';
    document.documentElement.style.setProperty("--font", fam);
    renderFontList();
    var done = function () { measure(); };
    if (document.fonts && document.fonts.load) {
      document.fonts.load("18px " + fam).then(done, done);
    } else { setTimeout(done, 300); }
  }

  function fontIndex() {
    for (var i = 0; i < fonts.length; i++) if (fonts[i].family === store.font) return i;
    return 0;
  }

  function renderFontList() {
    var ul = $("#fontList");
    if (!ul) return;
    ul.innerHTML = "";
    var cur = fontIndex();
    fonts.forEach(function (f, i) {
      var li = el("li");
      var b = el("button", null, f.label + (f.uploaded ? " (uploaded)" : ""));
      b.type = "button";
      b.setAttribute("aria-pressed", i === cur ? "true" : "false");
      b.style.fontFamily = '"' + f.family + '", sans-serif';
      b.addEventListener("click", function () { applyFont(i); });
      li.appendChild(b);
      ul.appendChild(li);
    });
  }

  function addUploadedFont(name, buffer, persist) {
    var family = "Uploaded " + name.replace(/\.[^.]+$/, "").replace(/["\\]/g, "");
    var face = new FontFace(family, buffer);
    return face.load().then(function (f) {
      document.fonts.add(f);
      fonts = fonts.filter(function (x) { return x.family !== family; });
      fonts.push({ label: name.replace(/\.[^.]+$/, ""), family: family, uploaded: true });
      if (persist) persistFont(family, name, buffer);
      return fonts.length - 1;
    });
  }

  // Keeps uploaded fonts across reloads on this browser when they fit in storage.
  function persistFont(family, name, buffer) {
    var bytes = new Uint8Array(buffer), bin = "";
    for (var i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    var saved = (load(FONT_STORE) || []).filter(function (f) { return f.family !== family; });
    saved.push({ family: family, name: name, data: btoa(bin) });
    if (!save(FONT_STORE, saved)) {
      note("Font loaded for this visit only — it's too large to keep after a reload.");
    }
  }

  function restoreFonts() {
    var saved = EDIT && load(FONT_STORE) || [];
    return Promise.all(saved.map(function (f) {
      try {
        var bin = atob(f.data), buf = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
        return addUploadedFont(f.name, buf.buffer, false).catch(function () {});
      } catch (e) { return null; }
    }));
  }

  function note(msg) {
    var row = $("#fontList").parentNode;
    var n = row.querySelector(".settings__note") || row.appendChild(el("div", "settings__note"));
    n.textContent = msg;
  }

  function setMotion(mode) {
    store.motion = mode === "snap" ? "snap" : "animate";
    save(STORE, store);
    document.body.classList.toggle("motion-snap", store.motion === "snap");
    if (openHeights.length) render();
    document.querySelectorAll("[data-motion]").forEach(function (b) {
      b.setAttribute("aria-checked", b.getAttribute("data-motion") === store.motion ? "true" : "false");
    });
  }

  function setFlag(key, cls, on) {
    store[key] = !!on;
    save(STORE, store);
    document.body.classList.toggle(cls, !!on);
    document.querySelectorAll("[data-" + key + "]").forEach(function (b) {
      b.setAttribute("aria-checked", (b.getAttribute("data-" + key) === "on") === !!on ? "true" : "false");
    });
    if (key === "ahead") watchLoading();
    if (rows.length) measure();
    Home.refresh();
  }

  // Label beside each project's pictures: its number (default), the checker scale, or none.
  function setScale(mode) {
    store.marker = mode === "checker" || mode === "off" ? mode : "number";
    save(STORE, store);
    ["off", "checker", "number"].forEach(function (m) { document.body.classList.toggle("scale-" + m, store.marker === m); });
    document.querySelectorAll("[data-scale]").forEach(function (b) {
      b.setAttribute("aria-checked", b.getAttribute("data-scale") === store.marker ? "true" : "false");
    });
    if (rows.length) geometryChanged();
  }

  // Background of the image column (the whole page on phones). Text on it turns
  // black when the colour is light.
  var BG_DEFAULT = "#000000";
  function setBackground(hex, picked) {
    hex = /^#[0-9a-f]{6}$/i.test(hex || "") ? hex.toLowerCase() : BG_DEFAULT;
    if (picked) { store.bg = hex; save(STORE, store); }
    var c = [1, 3, 5].map(function (i) {
      var v = parseInt(hex.substr(i, 2), 16) / 255;
      return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    var lum = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    var root = document.documentElement.style;
    root.setProperty("--img-bg", hex);
    // pick whichever of black or white text has more contrast on it
    var light = (lum + 0.05) / 0.05 > 1.05 / (lum + 0.05);
    root.setProperty("--img-ink", light ? "#000" : "#fff");
    root.setProperty("--img-dim", light ? .2 : .35);
    var input = $("#bgColor");
    if (input && input.value !== hex) input.value = hex;
    document.querySelectorAll("[data-bg]").forEach(function (b) {
      b.setAttribute("aria-pressed", b.getAttribute("data-bg") === hex ? "true" : "false");
    });
  }

  // Sliders. Both are percentages of the original Figma design.
  var PAD_DEFAULT = 80, LEAD_DEFAULT = 100;
  function slider(id, value, unitText) {
    var input = $("#" + id);
    if (!input) return;
    input.value = value;
    $("#" + id + "Value").textContent = value + unitText;
  }

  // Changes the layout without losing the visitor's place in the page.
  function keepPlace(change) {
    if (!secTops.length || !openHeights.length && !MOBILE.matches) { change(); return; }
    var i = currentProject(), atTop = window.scrollY < 4;
    var end = function () { return i + 1 < secTops.length ? secTops[i + 1] : docH; };
    var frac = (window.scrollY + frameTop - secTops[i]) / Math.max(1, end() - secTops[i]);
    change();
    cacheGeometry();
    window.scrollTo(0, atTop ? 0 : secTops[i] + frac * (end() - secTops[i]) - frameTop);
  }

  function setPadding(v) {
    if (v == null || isNaN(v)) v = PAD_DEFAULT;
    else { v = store.pad = clamp(Math.round(v), 0, 150); save(STORE, store); }
    slider("padRange", v, "%");
    keepPlace(function () {
      document.documentElement.style.setProperty("--pad", v / 100);
      if (openHeights.length) measure();
    });
    Home.refresh();
  }

  function setLeading(v) {
    if (v == null || isNaN(v)) v = LEAD_DEFAULT;
    else { v = store.lead = clamp(Math.round(v), 90, 150); save(STORE, store); }
    slider("leadRange", v, "%");
    keepPlace(function () {
      lead = v / 100;
      document.documentElement.style.setProperty("--lead", lead);
      if (openHeights.length) measure();
    });
  }

  function setLayout(mode) {
    store.layout = mode === "split" ? "split" : "single";
    save(STORE, store);
    document.body.classList.toggle("index-split", store.layout === "split");
    document.querySelectorAll("[data-layout]").forEach(function (b) {
      b.setAttribute("aria-checked", b.getAttribute("data-layout") === store.layout ? "true" : "false");
    });
    if (rows.length) measure();
  }

  // edit mode only: the panel is added to the page by tools/edit.py
  function initSettings() {
    var panel = $("#settings");
    if (!panel) return;
    // opened by clicking the photo in the About section three times in a row
    var photo = $(".about__photo"), clicks = 0, lastClick = 0;
    photo.addEventListener("click", function () {
      var now = performance.now();
      clicks = now - lastClick < 500 ? clicks + 1 : 1;
      lastClick = now;
      if (clicks < 3) return;
      clicks = 0;
      panel.hidden = false;
      setAbout(false);
    });
    $("#settingsClose").addEventListener("click", function () { panel.hidden = true; });
    $("#settingsSave").addEventListener("click", function () {
      var state = $("#settingsState");
      state.textContent = "Saving…";
      fetch("/__edit/settings", { method: "POST", headers: { "X-Edit": "1", "Content-Type": "application/json" }, body: JSON.stringify(store) })
        .then(function (r) { return r.json(); })
        .then(function (r) {
          if (r.error) throw new Error(r.error);
          try { localStorage.removeItem(STORE); } catch (e) {}
          state.textContent = "Saved.";
        })
        .catch(function (e) { state.textContent = "Not saved: " + e.message; });
    });
    panel.addEventListener("input", function () { $("#settingsState").textContent = ""; });
    document.addEventListener("click", function (e) {
      if (!panel.hidden && !panel.contains(e.target) && e.target !== photo) panel.hidden = true;
    });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") panel.hidden = true; });

    document.querySelectorAll("[data-motion]").forEach(function (b) {
      b.addEventListener("click", function () { setMotion(b.getAttribute("data-motion")); });
    });
    document.querySelectorAll("[data-layout]").forEach(function (b) {
      b.addEventListener("click", function () { setLayout(b.getAttribute("data-layout")); });
    });
    document.querySelectorAll("[data-scale]").forEach(function (b) {
      b.addEventListener("click", function () { setScale(b.getAttribute("data-scale")); });
    });
    $("#padRange").addEventListener("input", function (e) { setPadding(+e.target.value); });
    $("#leadRange").addEventListener("input", function (e) { setLeading(+e.target.value); });
    $("#bgColor").addEventListener("input", function (e) { setBackground(e.target.value, true); });
    document.querySelectorAll("[data-bg]").forEach(function (b) {
      b.addEventListener("click", function () { setBackground(b.getAttribute("data-bg"), true); });
    });
    [["compact", "index-compact"], ["homemove", "home-moveonly"], ["fade", "pic-fade"], ["ahead", "load-ahead"]].forEach(function (f) {
      document.querySelectorAll("[data-" + f[0] + "]").forEach(function (b) {
        b.addEventListener("click", function () { setFlag(f[0], f[1], b.getAttribute("data-" + f[0]) === "on"); });
      });
    });

    $("#fontUpload").addEventListener("change", function (e) {
      var files = Array.prototype.slice.call(e.target.files || []);
      files.reduce(function (chain, file) {
        return chain.then(function () {
          return file.arrayBuffer().then(function (buf) {
            return addUploadedFont(file.name, buf, true).then(function (i) { applyFont(i); });
          }).catch(function () { note("Couldn't read " + file.name + " as a font."); });
        });
      }, Promise.resolve());
      e.target.value = "";
    });
  }

  // ---------------------------------------------------------------- start

  function start(data) {
    build(data);
    siteName = (data.site && data.site.name) || document.title;
    if ($("#plain")) $("#plain").remove();
    buildMobileNav();
    setPadding(store.pad);
    setLeading(store.lead);
    setMotion(store.motion || "animate");
    setLayout(store.layout || "single");
    setScale(store.marker);
    setBackground(store.bg);
    setFlag("compact", "index-compact", store.compact);
    setFlag("homemove", "home-moveonly", store.homemove);
    setFlag("fade", "pic-fade", store.fade !== false);
    setFlag("ahead", "load-ahead", store.ahead !== false);
    initAbout();
    initNav();
    initSettings();
    starting = false;
    restoreFonts().then(function () {
      starting = true; applyFont(fontIndex()); starting = false;
      $(".index").addEventListener("wheel", onIndexWheel, { passive: false });
      requestAnimationFrame(function () {
        requestAnimationFrame(function () {
          // arriving at a project's own address: open on that project
          var slug = startSlug(), at = -1;
          projects.forEach(function (p, k) { if (p.slug === slug) at = k; });
          if (at > 0 || at === 0 && MOBILE.matches) jumpTo(at);   // on phones the homepage is above the first
          if (slug === "about") setAbout(true, true);
          shownSlug = at >= 0 ? null : "";
          Home.start(projects, {
            moved: function (at) {
              homeAt = at;
              if (aboutNext && at > .985) { aboutNext = false; setAbout(true); }
              updateNav();
            },
            address: function (p) { return ROOT_PATH + p.slug; },
            // the title on the homepage: to that project
            open: function (p) {
              var i = projects.indexOf(p);
              if (MOBILE.matches) jumpTo(i); else Home.toProject(function () { jumpTo(i); });
            },
            covered: function () { return about.open || !$("#mnav").hidden; },
            done: function () { homeAt = 1; updateNav(); cacheGeometry(); render(); updateAddress(); },
            // nothing left to scroll upwards, on the page or in the index
            atTop: function () { return window.scrollY < 1 && !jump && !about.open; }
          });
          document.body.classList.remove("is-loading");
          geometryChanged();
          updateAddress();
        });
      });
    });

    if ("scrollRestoration" in history) history.scrollRestoration = "manual";   // the address decides where to open
    window.addEventListener("scroll", onScroll, { passive: true });
    ["wheel", "touchstart", "pointerdown", "keydown"].forEach(function (ev) {
      window.addEventListener(ev, function (e) {
        if (ev === "wheel" && e.target.closest && e.target.closest(".index")) { held = -1; if (jump) { cancelAnimationFrame(jump.raf); jump = null; } return; }
        stopJump();
      }, { passive: true });
    });
    if (window.ResizeObserver) new ResizeObserver(geometryChanged).observe($("#work"));
    window.addEventListener("resize", onResize);
    (MOBILE.addEventListener ? MOBILE.addEventListener.bind(MOBILE, "change") : MOBILE.addListener.bind(MOBILE))(function () {
      // switching between the desktop and phone layouts: start with About closed
      setAbout(false, true);
      aboutShown = 0;
      closeMobileNav();
      document.documentElement.style.removeProperty("--about-now");
      measure();
    });
  }

  fetch(DATA_URL)
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(start)
    .catch(function (err) {
      document.body.classList.remove("is-loading");
      if (location.protocol !== "file:" && $("#plain")) {     // no data: the plain version is better than nothing
        document.documentElement.classList.remove("js", "home-lock");
        return;
      }
      var m = el("p", null, "Couldn't load " + DATA_URL + " (" + err.message + "). If you opened index.html straight from your disk, run a local server instead — see README.");
      m.style.cssText = "color:#fff;padding:2em;max-width:40em";
      $("#work").appendChild(m);
    });
})();
