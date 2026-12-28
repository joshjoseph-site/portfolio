/* Edit mode, only loaded by tools/edit.py. Shows the current project's pictures as
   small tiles over the image column; the index on the left keeps working and chooses
   the project. Save sends the new order to edit.py, which renames the files. */
(function () {
  "use strict";
  if (!document.querySelector(".index")) return;      // forwarding pages

  var projects = [], state = {}, drafts = {}, looks = {}, cats = null, catsStart = "", orders = {}, now = null, dragged = null;
  var OPEN = "jj-edit-open";

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    if (tag === "button") n.type = "button";
    return n;
  }
  function url(src) { return "/" + src.split("/").map(encodeURIComponent).join("/"); }
  function file(src) { return src.split("/").pop(); }
  // without its ordering number, which the tile shows separately
  function bare(n) { return n.replace(/^\d{2,3}(?: +|[_-]+(?=\D))(?=[^.\s])/, ""); }

  // ---------------------------------------------------------------- panel

  var toggle = el("button", "ed-toggle", "Edit");
  var panel = el("div", "ed");
  panel.hidden = true;
  var head = el("div", "ed-head"), l1 = el("div", "ed-line"), l2 = el("div", "ed-line"), l3 = el("div", "ed-line");
  var name = el("div", "ed-name"), addBtn = el("button", "", "New carousel"), undoBtn = el("button", "", "Undo last save"), setBtn = el("button", "", "Settings"), saveBtn = el("button", "ed-save", "Save");
  var catBox = el("div", "ed-cats"), projBox = el("div", "ed-cats ed-projs"), projLabel = el("span", "ed-label"), note = el("div", "ed-note");
  l1.append(name, setBtn, addBtn, undoBtn, saveBtn);
  l2.append(el("span", "ed-label", "Categories"), catBox);
  var l6 = el("div", "ed-line");
  l6.append(projLabel, projBox);
  // padding of the selected pictures
  var ways = [["padX", "Horizontal"], ["padY", "Vertical"]].map(function (w) {
    var r = el("input", "ed-range");
    r.type = "range"; r.min = -20; r.max = 30; r.step = .5; r.value = 0;
    r.setAttribute("aria-label", w[1] + " padding");
    return { key: w[0], name: w[1], slider: r, amount: el("span", "ed-amount") };
  });
  var linkBtn = el("button", "", "Link"), resetBtn = el("button", "", "Reset"), count = el("span", "ed-count");
  linkBtn.title = "Move both sliders together";
  linkBtn.setAttribute("aria-pressed", "false");
  var colours = ["white", "black"].map(function (c) { var b = el("button", "", c === "white" ? "White" : "Black"); b.dataset.colour = c; return b; });
  var l4 = el("div", "ed-line ed-pad"), l5 = el("div", "ed-line ed-pad");
  l4.append(el("span", "ed-label", "Padding"));
  ways.forEach(function (w) { l4.append(el("span", "ed-way", w.name), w.slider, w.amount); });
  l5.append(count, linkBtn, colours[0], colours[1], resetBtn);
  l3.append(note);
  head.append(l1, l2, l6, l4, l5, l3);
  var main = el("div", "ed-main"), list = el("div", "ed-list");
  var bin = el("div", "ed-bin"), tray = el("div", "ed-list");
  bin.append(el("div", "ed-label", "Will be deleted when you save (moved to the hidden folder “.removed”)"), tray);
  main.append(list, bin);
  var preview = el("div", "ed-preview");
  preview.hidden = true;
  panel.append(head, main, preview);
  document.body.append(panel, toggle);

  function say(text, error) { note.textContent = text || ""; note.classList.toggle("is-error", !!error); }

  // ---------------------------------------------------------------- data

  // what one project looks like now: strings, or {name, items} for a carousel
  function original(p) {
    return p.images.map(function (m) {
      if (m.type !== "carousel") return m.src;
      var under = m.items[0].src.slice(state.folders[p.slug].length + 1);
      return { name: under.split("/")[0], items: m.items.map(function (x) { return x.src; }) };
    });
  }
  function read(box) {
    return Array.prototype.map.call(box.children, function (n) {
      return n.classList.contains("ed-group") ? { name: n.dataset.name, items: read(n.querySelector(".ed-list")) } : n.dataset.src;
    });
  }
  function entries(p) {
    return p.images.reduce(function (all, m) { return all.concat(m.type === "carousel" ? m.items : [m]); }, []);
  }
  function entry(src) { return entries(now).find(function (m) { return m.src === src; }) || {}; }
  // a picture's padding and whether it's on the homepage: as changed here, or as it is on the site
  function look(p, m) {
    var l = (looks[p.slug] || {})[m.src] || m;
    return { padX: l.padX || 0, padY: l.padY || 0, padColor: l.padColor || "white", featured: l.featured !== false };
  }
  function lookChanged(p) {
    return entries(p).some(function (m) {
      var a = look(p, m);
      return a.featured !== (m.featured !== false) || a.padX !== (m.padX || 0) || a.padY !== (m.padY || 0) ||
        (a.padX > 0 || a.padY > 0) && a.padColor !== (m.padColor || "white");
    });
  }
  function keep() { drafts[now.slug] = { items: read(list), removed: read(tray) }; }
  // titles of a category's projects, in the order they have on the site
  function titles(category) { return projects.filter(function (p) { return p.category === category; }).map(function (p) { return p.title; }); }
  function changed() {
    var gone = 0;
    var list = projects.filter(function (p) {
      var d = drafts[p.slug];
      if (d) gone += d.removed.length;
      return lookChanged(p) || d && (d.removed.length ||
        JSON.stringify(d.items.filter(function (x) { return typeof x === "string" || x.items.length; })) !== JSON.stringify(original(p)));
    }).map(function (p) { return p.slug; });
    var moved = {}, any = false;
    Object.keys(orders).forEach(function (c) { if (orders[c].join("\n") !== titles(c).join("\n")) { moved[c] = orders[c]; any = true; } });
    return { projects: list, gone: gone, cats: cats && JSON.stringify(cats) !== catsStart, order: any && moved };
  }
  function refresh() {
    var c = changed(), n = c.projects.length;
    saveBtn.disabled = !(n || c.cats || c.order);
    undoBtn.disabled = !state.undo || !saveBtn.disabled;
    var what = [n && "pictures in " + n + (n > 1 ? " projects" : " project") + (c.gone ? " (" + c.gone + " to delete)" : ""),
      c.cats && "category order", c.order && "project order in " + Object.keys(c.order).join(", ")].filter(Boolean);
    if (what.length) say("Not saved yet: " + what.join(", "));
    // running numbers, as the files will be named
    number(list);
    list.querySelectorAll(".ed-list").forEach(number);
    number(tray, true);
    bin.classList.toggle("has-items", tray.children.length > 0);
    drawPad();
  }
  function number(box, none) {
    Array.prototype.forEach.call(box.children, function (n, i) {
      var b = n.querySelector(".ed-cap b");      // none in a project without pictures
      if (b) b.textContent = none ? "" : String(i + 1).padStart(2, "0");
    });
  }

  // ---------------------------------------------------------------- tiles

  function media(src) {
    var m;
    if (/\.(mp4|webm|mov|m4v)$/i.test(src)) { m = document.createElement("video"); m.muted = m.loop = m.playsInline = true; m.preload = "metadata"; m.src = url(src); }
    else { m = new Image(); m.decoding = "async"; m.draggable = false; m.src = url(src); }
    return m;
  }
  // the picture with its padding, exactly as the site shows it, as large as fits in `high`
  function boxed(src, high) {
    var m = entry(src), l = look(now, m), pic = media(src), box = Picture.box(pic, l);
    function fit(ar) { box.fit(ar); box.style.width = "min(100%, calc(" + high + " * " + box.ar + "))"; }
    box.classList.add("is-ready");
    fit(m.w && m.h ? m.w / m.h : 1.5);
    if (!m.w) pic.addEventListener(pic.tagName === "VIDEO" ? "loadedmetadata" : "load", function () { fit((pic.naturalWidth || pic.videoWidth) / (pic.naturalHeight || pic.videoHeight)); });
    box.relook = function () { var n = look(now, m); l.padX = n.padX; l.padY = n.padY; l.padColor = n.padColor; fit(); };
    return box;
  }
  function removeButton(label) {
    var b = el("button", "ed-x", "✕");
    b.title = label; b.setAttribute("aria-label", label);
    return b;
  }
  function tile(src) {
    var n = el("div", "ed-item"), pic = el("div", "ed-pic");
    n.draggable = true;
    n.dataset.src = src;
    n.box = boxed(src, "120px");
    pic.append(n.box, removeButton("Delete"));
    var cap = el("div", "ed-cap");
    cap.append(el("b"), bare(file(src)));
    cap.title = file(src);
    n.append(pic, cap);
    var tag = el("label", "ed-tag");
    n.tick = el("input");
    n.tick.type = "checkbox";
    n.tick.checked = look(now, entry(src)).featured;
    tag.title = "Show this on the homepage";
    tag.append(n.tick, "Featured");
    n.append(tag);
    return n;
  }
  function group(g) {
    var n = el("div", "ed-group"), cap = el("div", "ed-cap"), box = el("div", "ed-list");
    n.draggable = true;
    n.dataset.name = g.name;
    cap.append(el("b"), "Carousel: " + bare(g.name), removeButton("Delete this carousel and its pictures"));
    g.items.forEach(function (s) { box.append(tile(s)); });
    n.append(cap, box);
    return n;
  }

  function current() {
    var i = Array.prototype.findIndex.call(document.querySelectorAll(".row__title"), function (t) { return t.getAttribute("aria-current") === "true"; });
    return projects[Math.max(0, i)];
  }
  function draw(force) {
    if (panel.hidden || dragged) return;
    var p = current();
    if (!p || p === now && !force) return;
    now = p;
    name.textContent = p.number + "  " + p.title;
    drawProjs();
    list.textContent = tray.textContent = "";
    selection = [];
    bin.classList.remove("has-items");
    drawPad();
    var has = state.folders[p.slug] && !p.placeholderImages;
    addBtn.disabled = !has;
    if (!has) {
      list.append(el("div", "ed-note", state.folders[p.slug] ? "This project's folder has no pictures yet." : "No folder for this project yet. Add one named “" + p.title + "” inside “" + state.media + "”."));
      list.firstChild.style.gridColumn = "1 / -1";
      saveState();
      return;
    }
    var d = drafts[p.slug] || { items: original(p), removed: [] };
    d.items.forEach(function (x) { list.append(typeof x === "string" ? tile(x) : group(x)); });
    d.removed.forEach(function (x) { tray.append(tile(x)); });
    main.scrollTop = 0;
    refresh();
  }
  function saveState() { var c = changed(); saveBtn.disabled = !(c.projects.length || c.cats || c.order); undoBtn.disabled = !state.undo || !saveBtn.disabled; }

  function drawCats() {
    catBox.textContent = "";
    cats.forEach(function (c) { var n = el("div", "ed-cat", c); n.draggable = true; catBox.append(n); });
  }

  // the projects of the current category; click one to open it
  function drawProjs() {
    projLabel.textContent = "Order in " + now.category;
    projBox.textContent = "";
    (orders[now.category] || titles(now.category)).forEach(function (t) {
      var n = el("div", "ed-cat ed-proj", t);
      n.draggable = true;
      n.classList.toggle("is-now", t === now.title);
      projBox.append(n);
    });
  }
  projBox.addEventListener("click", function (e) {
    var n = e.target.closest(".ed-proj"), i = n && projects.findIndex(function (p) { return p.title === n.textContent && p.category === now.category; });
    if (n && i >= 0) document.querySelectorAll(".row__title")[i].click();
  });

  // ---------------------------------------------------------------- drag and drop

  panel.addEventListener("dragstart", function (e) {
    var n = e.target.closest && e.target.closest(".ed-item, .ed-group, .ed-cat");
    if (!n) return;
    dragged = n;
    if (n.classList.contains("ed-item")) panel.classList.add("is-moving");
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", "");
    setTimeout(function () { n.classList.add("is-dragged"); }, 0);
  });
  panel.addEventListener("dragover", function (e) {
    if (!dragged) return;
    var cat = dragged.classList.contains("ed-cat");
    var box = cat ? (dragged.parentNode.contains(e.target) ? dragged.parentNode : null) : dragged.classList.contains("ed-group") ? list : e.target.closest(".ed-list") || (main.contains(e.target) ? list : null);
    if (!box) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    // before the first tile whose middle is past the pointer, in reading order
    var kids = Array.prototype.filter.call(box.children, function (k) { return k !== dragged; });
    var before = kids.find(function (k) {
      var r = k.getBoundingClientRect();
      if (e.clientY < r.top) return true;
      if (e.clientY > r.bottom) return false;
      return k.classList.contains("ed-group") ? e.clientY < r.top + r.height / 2 : e.clientX < r.left + r.width / 2;
    }) || null;
    if (dragged.parentNode !== box || dragged.nextElementSibling !== before) box.insertBefore(dragged, before);
  });
  panel.addEventListener("drop", function (e) { if (dragged) e.preventDefault(); });
  panel.addEventListener("dragend", function () {
    if (!dragged) return;
    dragged.classList.remove("is-dragged");
    panel.classList.remove("is-moving");
    if (dragged.classList.contains("ed-proj")) orders[now.category] = Array.prototype.map.call(projBox.children, function (n) { return n.textContent; });
    else if (dragged.classList.contains("ed-cat")) cats = Array.prototype.map.call(catBox.children, function (n) { return n.textContent; });
    else keep();
    dragged = null;
    say("");
    refresh();
  });

  // ---------------------------------------------------------------- select, padding, delete

  var selection = [];      // tiles
  function select(tiles) { selection = tiles; drawPad(); }
  function drawPad() {
    selection = selection.filter(function (n) { return n.isConnected; });
    panel.querySelectorAll(".ed-item").forEach(function (n) {
      var on = selection.indexOf(n) >= 0, m = n.box.media;
      n.classList.toggle("is-selected", on);
      if (m.tagName === "VIDEO" && on === m.paused) { if (on) m.play().catch(function () {}); else m.pause(); }   // selected videos play
    });
    var none = !selection.length, last = selection[selection.length - 1];
    var l = none ? { padX: 0, padY: 0, padColor: "" } : look(now, entry(last.dataset.src));
    resetBtn.disabled = none;
    ways.forEach(function (w) {
      var v = l[w.key];
      w.slider.disabled = none;
      if (+w.slider.value !== v) w.slider.value = v;
      w.amount.textContent = none ? "" : (v > 0 ? "+" : "") + v + "%";
    });
    count.textContent = none ? "Click a picture to set its padding" : selection.length > 1 ? selection.length + " pictures selected" : bare(file(last.dataset.src));
    colours.forEach(function (b) { b.disabled = none; b.setAttribute("aria-pressed", String(!none && b.dataset.colour === l.padColor)); });
    preview.hidden = none;
    if (none) { preview.textContent = ""; preview.src = ""; }
    else if (preview.src !== last.dataset.src) {
      preview.src = last.dataset.src;
      preview.textContent = "";
      preview.append(preview.box = boxed(preview.src, "calc(38vh - 40px)"));
      if (preview.box.media.tagName === "VIDEO") preview.box.media.play().catch(function () {});
    } else preview.box.relook();
  }
  function setLook(change, tiles) {
    var all = looks[now.slug] = looks[now.slug] || {};
    (tiles || selection).forEach(function (n) {
      var l = look(now, entry(n.dataset.src));
      Object.keys(change).forEach(function (k) { l[k] = change[k]; });
      all[n.dataset.src] = l;
      n.box.relook();
      n.tick.checked = l.featured;
    });
    say("");
    refresh();
  }
  ways.forEach(function (w) {
    w.slider.addEventListener("input", function () {
      var v = +w.slider.value, change = {};
      ways.forEach(function (x) { if (x === w || linked) change[x.key] = v; });
      setLook(change);
    });
  });
  var linked = false;
  linkBtn.addEventListener("click", function () { linked = !linked; linkBtn.setAttribute("aria-pressed", String(linked)); });
  resetBtn.addEventListener("click", function () { setLook({ padX: 0, padY: 0 }); });
  colours.forEach(function (b) { b.addEventListener("click", function () { setLook({ padColor: b.dataset.colour }); }); });

  // the tick on one of several selected pictures counts for all of them
  main.addEventListener("change", function (e) {
    var n = e.target.closest(".ed-tag") && e.target.closest(".ed-item");
    if (n) setLook({ featured: e.target.checked }, selection.indexOf(n) >= 0 ? selection : [n]);
  });

  function remove(n) {
    if (n.parentNode === tray) {           // put it back where it was, if that place still exists
      var box = n.home && n.home.box.isConnected ? n.home.box : list;
      box.insertBefore(n, n.home && n.home.next && n.home.next.parentNode === box ? n.home.next : null);
    } else {
      n.home = { box: n.parentNode, next: n.nextElementSibling };
      tray.append(n);
    }
  }
  main.addEventListener("click", function (e) {
    if (e.target.closest(".ed-tag")) return;
    var x = e.target.closest(".ed-x"), n = e.target.closest(".ed-item"), g = e.target.closest(".ed-group > .ed-cap");
    if (x) {
      if (n) remove(n);
      else {
        g = x.closest(".ed-group");
        Array.prototype.slice.call(g.querySelectorAll(".ed-item")).forEach(remove);
        g.remove();
      }
      selection = selection.filter(function (t) { return t.parentNode !== tray; });
      keep(); say(""); refresh();
      return;
    }
    if (n && n.parentNode === tray) return;
    var add = e.shiftKey || e.metaKey || e.ctrlKey;
    var hit = n ? [n] : g ? Array.prototype.slice.call(g.parentNode.querySelectorAll(".ed-item")) : [];
    if (!add) { select(n && selection.length === 1 && selection[0] === n ? [] : hit); return; }
    var on = hit.every(function (t) { return selection.indexOf(t) >= 0; });
    var rest = selection.filter(function (t) { return hit.indexOf(t) < 0; });
    select(on ? rest : rest.concat(hit));
  });
  window.addEventListener("keydown", function (e) { if (e.key === "Escape" && !panel.hidden) select([]); });

  // ---------------------------------------------------------------- buttons

  addBtn.addEventListener("click", function () {
    var g = group({ name: "carousel", items: [] });
    list.append(g);
    keep();
    refresh();
    g.scrollIntoView({ block: "center" });
  });

  function send(what, data) {
    saveBtn.disabled = undoBtn.disabled = true;
    say(what === "save" ? "Saving…" : "Undoing…");
    var slug = now.slug;
    fetch("/__edit/" + what, { method: "POST", headers: { "X-Edit": "1", "Content-Type": "application/json" }, body: JSON.stringify(data || {}) })
      .then(function (r) { return r.json(); })
      .then(function (r) {
        if (r.error) throw new Error(r.error);
        drafts = {}; looks = {}; orders = {}; cats = null;
        sessionStorage.setItem(OPEN, (what === "save" ? "Saved" : "Undone") + (r.renamed || r.removed ? ": " : ".") +
          [r.renamed ? r.renamed + (r.renamed > 1 ? " files" : " file") + (what === "save" ? " renamed" : " put back") : "", r.removed ? r.removed + " deleted (moved to " + state.media + "/.removed)" : ""].filter(Boolean).join(", "));
        location.href = "/" + slug;      // the page again, with the new names
      })
      .catch(function (e) { refresh(); say(e.message === "Failed to fetch" ? "Can't reach edit.py. Is it still running in Terminal?" : e.message, true); });
  }
  saveBtn.addEventListener("click", function () {
    var c = changed();
    send("save", {
      projects: c.projects.map(function (slug) { 
        var p = projects.find(function (q) { return q.slug === slug; }), d = drafts[slug] || { items: original(p), removed: [] }, l = {};
        entries(p).forEach(function (m) { l[m.src] = look(p, m); });
        return { slug: slug, items: d.items, removed: d.removed, looks: l };
      }),
      categories: c.cats ? cats : null,
      projectOrder: c.order || null
    });
  });
  setBtn.addEventListener("click", function (e) {
    e.stopPropagation();                  // a click outside the panel closes it
    var s = document.querySelector("#settings");
    s.hidden = !s.hidden;
  });
  undoBtn.addEventListener("click", function () { send("undo"); });
  window.addEventListener("beforeunload", function (e) { var c = changed(); if (c.projects.length || c.cats || c.order) e.preventDefault(); });

  function open(message) {
    Promise.all([fetch("/data/projects.json").then(function (r) { return r.json(); }), fetch("/__edit/state").then(function (r) { return r.json(); })]).then(function (r) {
      if (!projects.length) {
        projects = r[0].projects;
        cats = projects.map(function (p) { return p.category; }).filter(function (c, i, all) { return all.indexOf(c) === i; });
        catsStart = JSON.stringify(cats);
        drawCats();
      }
      state = r[1];
      if (window.Home && Home.isActive()) Home.toIndex();
      panel.hidden = false;
      toggle.textContent = "Done";
      say(message);
      now = null;
      draw();
      if (message) say(message);
    });
  }
  toggle.addEventListener("click", function () {
    if (panel.hidden) { open(""); return; }
    panel.hidden = true;                 // unsaved changes stay until the page is closed
    toggle.textContent = "Edit";
  });

  // the index on the left chooses the project
  setInterval(draw, 150);

  var again = sessionStorage.getItem(OPEN);
  if (again) { sessionStorage.removeItem(OPEN); setTimeout(function () { open(again); }, 500); }
})();
