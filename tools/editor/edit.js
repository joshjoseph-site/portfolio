/* Edit mode, only loaded by tools/edit.py. Shows the current project's pictures as
   small tiles over the image column; the index on the left keeps working and chooses
   the project. Save sends the new order to edit.py, which renames the files. */
(function () {
  "use strict";
  if (!document.querySelector(".index")) return;      // forwarding pages

  var projects = [], state = {}, drafts = {}, looks = {}, texts = {}, cats = null, catsStart = "", orders = {}, now = null, dragged = null;
  var OPEN = "jj-edit-open", TEXT_OPEN = "jj-edit-text";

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
  var name = el("div", "ed-name"), addBtn = el("button", "", "New carousel"), rowBtn = el("button", "", "New row"), undoBtn = el("button", "", "Undo last save"), setBtn = el("button", "", "Settings"), saveBtn = el("button", "ed-save", "Save");
  var catBox = el("div", "ed-cats"), projBox = el("div", "ed-cats ed-projs"), projLabel = el("span", "ed-label"), note = el("div", "ed-note");
  l1.append(name, setBtn, addBtn, rowBtn, undoBtn, saveBtn);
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
  var padLabel = el("span", "ed-label", "Padding");
  // for a selected row: the space between its pictures, and the page's colour behind it
  var l8 = el("div", "ed-line ed-pad"), space = el("input", "ed-range"), spaceAmount = el("span", "ed-amount"), clearBtn = el("button", "", "Background");
  space.type = "range"; space.min = 0; space.max = 10; space.step = .25;
  space.setAttribute("aria-label", "Space between the pictures of the row");
  clearBtn.title = "No colour behind the row: the page shows through";
  l8.append(el("span", "ed-label", "Row spacing"), space, spaceAmount);
  l8.hidden = clearBtn.hidden = true;
  l4.append(padLabel);
  ways.forEach(function (w) { l4.append(el("span", "ed-way", w.name), w.slider, w.amount); });
  l5.append(count, linkBtn, clearBtn, colours[0], colours[1], resetBtn);
  // the description, folded away until it's needed so the pictures keep their room
  var l7 = el("div", "ed-line"), start = el("span", "ed-start"), textBtn = el("button", "", "Edit description");
  var words = el("div", "ed-words"), text = el("textarea", "ed-text"), textBar = el("div", "ed-line ed-textbar");
  var italicBtn = el("button", "", "Italic"), sheetBtn = el("button", "", "Use sheet text"), hint = el("span", "ed-hint");
  text.id = "ed-text"; text.rows = 7; text.spellcheck = true;
  text.setAttribute("aria-label", "Description");
  italicBtn.title = "Italics for the selected words (⌘I)";
  sheetBtn.title = "Go back to the description in the spreadsheet";
  textBtn.setAttribute("aria-controls", "ed-text");
  l7.append(el("span", "ed-label", "Description"), start, textBtn);
  textBar.append(italicBtn, sheetBtn, hint);
  words.append(text, textBar);
  l3.append(note);
  head.append(l1, l2, l6, l7, words, l8, l4, l5, l3);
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

  // A group is a folder: a row if its name ends in "(row)", else a carousel
  var ROW = /\s*\(row\)\s*$/i;
  function isRow(n) { return ROW.test(n); }
  function otherKind(n) {
    var plain = bare(n).replace(ROW, "").trim();
    return isRow(n) ? (plain && plain !== "pictures" ? plain : "carousel") : (plain && plain !== "carousel" ? plain : "pictures") + " (row)";
  }

  // a row's own settings, always written the same way; undefined if it has none
  function clean(l) {
    var gap = l && l.gap != null ? +l.gap : null, x = l && +l.padX || 0, y = l && +l.padY || 0, c = l && l.padColor || "";
    return gap === null && !x && !y && !c ? undefined : { gap: gap, padX: x, padY: y, padColor: c };
  }

  // what one project looks like now: strings, or {name, items} for a carousel or row
  function original(p) {
    return p.images.map(function (m) {
      if (!m.items) return m.src;
      var under = m.items[0].src.slice(state.folders[p.slug].length + 1);
      return { name: under.split("/")[0], items: m.items.map(function (x) { return x.src; }), look: m.type === "row" ? clean(m) : undefined };
    });
  }
  function read(box) {
    return Array.prototype.map.call(box.children, function (n) {
      return n.classList.contains("ed-group") ? { name: n.dataset.name, items: read(n.querySelector(".ed-list")),
        look: isRow(n.dataset.name) ? clean(n.look) : undefined, kept: { look: n.look, was: n.was } } : n.dataset.src;
    });
  }
  function entries(p) {
    return p.images.reduce(function (all, m) { return all.concat(m.items || [m]); }, []);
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
  // a project's description as it is in the box: as changed here, or as it is on the site
  function saved(p) { return (state.descriptions || {})[p.slug] || { text: "", sheet: "" }; }
  function wording(p) { return p.slug in texts ? texts[p.slug] : saved(p).text; }
  function lines(t) { return t.split("\n").map(function (x) { return x.trim(); }).filter(Boolean).join("\n"); }   // blank lines don't count
  function keep() { drafts[now.slug] = { items: read(list), removed: read(tray) }; }
  // titles of a category's projects, in the order they have on the site
  function titles(category) { return projects.filter(function (p) { return p.category === category; }).map(function (p) { return p.title; }); }
  // `kept` is only for switching a group back to what it was, not a change in itself
  function same(a, b) { function text(x) { return JSON.stringify(x, function (k, v) { return k === "kept" ? undefined : v; }); } return text(a) === text(b); }
  function changed() {
    var gone = 0;
    var list = projects.filter(function (p) {
      var d = drafts[p.slug];
      if (d) gone += d.removed.length;
      return lookChanged(p) || d && (d.removed.length ||
        !same(d.items.filter(function (x) { return typeof x === "string" || x.items.length; }), original(p)));
    }).map(function (p) { return p.slug; });
    var moved = {}, any = false;
    Object.keys(orders).forEach(function (c) { if (orders[c].join("\n") !== titles(c).join("\n")) { moved[c] = orders[c]; any = true; } });
    var worded = projects.filter(function (p) { return p.slug in texts && lines(texts[p.slug]) !== lines(saved(p).text); });
    return { projects: list, texts: worded, any: !!(list.length || worded.length || any || cats && JSON.stringify(cats) !== catsStart), gone: gone, cats: cats && JSON.stringify(cats) !== catsStart, order: any && moved };
  }
  function refresh() {
    var c = changed(), n = c.projects.length;
    saveBtn.disabled = !c.any;
    undoBtn.disabled = !state.undo || !saveBtn.disabled;
    var what = [n && "pictures in " + n + (n > 1 ? " projects" : " project") + (c.gone ? " (" + c.gone + " to delete)" : ""),
      c.texts.length && (c.texts.length > 3 ? "descriptions of " + c.texts.length + " projects" : "description of " + c.texts.map(function (p) { return p.title; }).join(", ")),
      c.cats && "category order", c.order && "project order in " + Object.keys(c.order).join(", ")].filter(Boolean);
    if (what.length) say("Not saved yet: " + what.join(", "));
    // running numbers, as the files will be named
    number(list);
    list.querySelectorAll(".ed-list").forEach(function (box) { number(box); });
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
  function setKind(n, name) {
    var row = isRow(name);
    n.dataset.name = name;
    n.classList.toggle("is-row", row);
    n.kindName.textContent = (row ? "Row: " : "Carousel: ") + bare(name).replace(ROW, "");
    n.allBtn.hidden = !row;
    n.kindName.title = row ? "Click for the row's spacing and padding" : "Click to select its pictures";
    n.kindBtn.textContent = row ? "Make carousel" : "Make row";
    n.kindBtn.title = row ? "Show these pictures one at a time" : "Show these pictures side by side";
  }
  function group(g) {
    var n = el("div", "ed-group"), cap = el("div", "ed-cap"), box = el("div", "ed-list");
    n.draggable = true;
    n.kindName = el("span");
    n.kindBtn = el("button", "ed-switch");
    n.allBtn = el("button", "ed-switch ed-all", "Select pictures");
    n.look = g.look || g.kept && g.kept.look;
    n.was = g.kept && g.kept.was;
    cap.append(el("b"), n.kindName, removeButton("Delete this group and its pictures"), n.kindBtn, n.allBtn);
    setKind(n, g.name);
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
    drawText();
    list.textContent = tray.textContent = "";
    selection = []; rowNow = null;
    bin.classList.remove("has-items");
    drawPad();
    var has = state.folders[p.slug] && !p.placeholderImages;
    addBtn.disabled = rowBtn.disabled = !has;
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
  function saveState() { saveBtn.disabled = !changed().any; undoBtn.disabled = !state.undo || !saveBtn.disabled; }

  // ---------------------------------------------------------------- description

  function drawText() {
    var open = sessionStorage.getItem(TEXT_OPEN) === "1";
    if (document.activeElement === text) text.blur();       // another project now: don't type on into it
    text.value = wording(now);
    text.scrollTop = 0;
    words.hidden = !open;
    textBtn.textContent = open ? "Close description" : "Edit description";
    textBtn.setAttribute("aria-expanded", String(open));
    textState();
  }
  function textState() {
    var s = saved(now), own = lines(text.value) === lines(s.sheet);
    start.textContent = words.hidden ? lines(text.value).split("\n")[0] || "None" : "";
    sheetBtn.disabled = own;
    hint.textContent = "*Stars* make italics. Blank line = new paragraph." +
      (own ? "" : s.sheetIsNewer ? " The sheet has a newer text than the one replaced here." : " Differs from the sheet.");
  }
  function typed() {
    texts[now.slug] = text.value;
    textState();
    say("");
    refresh();
  }
  // as if typed, so that ⌘Z in the box still works
  function put(from, to, what) {
    text.focus();
    text.setSelectionRange(from, to);
    if (!(what ? document.execCommand("insertText", false, what) : document.execCommand("delete"))) { text.setRangeText(what, from, to, "end"); typed(); }
  }
  function star(t, i) { return t[i] === "*" && !/(^|[^\\])(\\\\)*\\$/.test(t.slice(0, i)); }     // one that isn't written \*
  function italic() {
    var t = text.value, a = text.selectionStart, b = text.selectionEnd;
    while (a < b && /\s/.test(t[a])) a++;
    while (b > a && /\s/.test(t[b - 1])) b--;
    if (a === b) { say("Select the words to put in italics first."); text.focus(); return; }
    // the words between an existing pair of stars: take the stars along
    var before = 0;
    for (var i = t.lastIndexOf("\n", a - 1) + 1; i < a; i++) if (star(t, i)) before++;
    if (before % 2 && star(t, a - 1) && star(t, b)) { a--; b++; }
    var part = t.slice(a, b), bareText = Array.prototype.filter.call(part, function (ch, i) { return !star(t, a + i); }).join("");
    var off = star(t, a) && star(t, b - 1) && b - a > 1 && bareText.length === part.length - 2;
    // each paragraph gets its own pair
    var out = off ? bareText : bareText.split("\n").map(function (x) { return x.replace(/^(\s*)(.*?)(\s*)$/, function (m, l, w, r) { return w ? l + "*" + w + "*" + r : m; }); }).join("\n");
    put(a, b, out);
    text.setSelectionRange(a, a + out.length);
  }
  text.addEventListener("input", typed);
  text.addEventListener("keydown", function (e) {
    e.stopPropagation();                 // the site's own keys (arrows, space, Escape) rest while typing
    if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "i") { e.preventDefault(); italic(); }
    else if (e.key === "Escape" && !e.isComposing) text.blur();
  });
  italicBtn.addEventListener("mousedown", function (e) { e.preventDefault(); });      // keeps the selection
  italicBtn.addEventListener("click", italic);
  sheetBtn.addEventListener("click", function () { put(0, text.value.length, saved(now).sheet); });
  textBtn.addEventListener("click", function () {
    sessionStorage.setItem(TEXT_OPEN, words.hidden ? "1" : "0");
    drawText();
    if (!words.hidden) { text.focus({ preventScroll: true }); text.setSelectionRange(0, 0); }
  });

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

  var selection = [], rowNow = null;      // tiles, or one whole row
  function select(tiles, row) { selection = tiles; rowNow = row || null; drawPad(); }
  function rowLook(n) { return clean(n.look) || { gap: null, padX: 0, padY: 0, padColor: "" }; }
  // the page's space between pictures, in percent of the column
  function pageGap() {
    var s = getComputedStyle(document.querySelector(".project__media")), w = parseFloat(s.width);
    return w ? parseFloat(s.rowGap) / w * 100 : 3;
  }
  function setRow(change) {
    var l = rowLook(rowNow);
    Object.keys(change).forEach(function (k) { l[k] = change[k]; });
    rowNow.look = clean(l);
    keep(); say(""); refresh();
  }
  function drawPad() {
    selection = selection.filter(function (n) { return n.isConnected; });
    if (rowNow && !(rowNow.isConnected && isRow(rowNow.dataset.name))) rowNow = null;
    panel.querySelectorAll(".ed-group").forEach(function (n) { n.classList.toggle("is-selected", n === rowNow); });
    l8.hidden = clearBtn.hidden = !rowNow;
    padLabel.textContent = rowNow ? "Row padding" : "Padding";
    ways.forEach(function (w) { w.slider.min = rowNow ? 0 : -20; w.slider.max = rowNow ? 20 : 30; });
    if (rowNow) { drawRow(); return; }
    clearBtn.setAttribute("aria-pressed", "false");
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
  // the same controls, for a whole row
  function drawRow() {
    var l = rowLook(rowNow), old = !state.rowLooks, own = l.gap !== null;
    ways.forEach(function (w) {
      w.slider.disabled = old;
      if (+w.slider.value !== l[w.key]) w.slider.value = l[w.key];
      w.amount.textContent = l[w.key] + "%";
    });
    space.disabled = old;
    space.value = own ? l.gap : pageGap();
    spaceAmount.textContent = own ? l.gap + "%" : "Default";
    resetBtn.disabled = old || !rowNow.look;
    count.textContent = old ? "Stop edit.py in Terminal and start it again to set a row's spacing" : "The whole row: " + bare(rowNow.dataset.name).replace(ROW, "");
    [clearBtn].concat(colours).forEach(function (b) { b.disabled = old; b.setAttribute("aria-pressed", String((b.dataset.colour || "") === l.padColor)); });
    var srcs = read(rowNow.querySelector(".ed-list")), key = "row\n" + srcs.join("\n");
    preview.hidden = !srcs.length;
    if (preview.src !== key) {
      var fig = el("div", "picture-row"), frame = el("div", "ed-frame"), boxes = srcs.map(function (src) {
        var m = entry(src), pic = media(src), box = Picture.box(pic, look(now, m));
        box.fit(m.w && m.h ? m.w / m.h : 1.5).classList.add("is-ready");
        if (!m.w) pic.addEventListener(pic.tagName === "VIDEO" ? "loadedmetadata" : "load", function () { box.fit((pic.naturalWidth || pic.videoWidth) / (pic.naturalHeight || pic.videoHeight)); fig.relook(); });
        if (pic.tagName === "VIDEO") pic.play().catch(function () {});
        return fig.appendChild(box);
      });
      fig.relook = function (l) {
        fig.l = l || fig.l;
        var shown = clean(fig.l) || {};
        if (shown.gap == null) shown = { gap: pageGap(), padX: shown.padX, padY: shown.padY, padColor: shown.padColor };
        frame.style.width = "min(100%, calc((38vh - 40px) * " + Picture.row(fig, boxes, shown) + "))";
      };
      preview.src = key;
      preview.textContent = "";
      frame.append(preview.box = fig);       // its percentages count from the frame, as from the column on the site
      preview.append(frame);
    }
    preview.box.relook(l);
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
      if (rowNow) setRow(change); else setLook(change);
    });
  });
  var linked = false;
  linkBtn.addEventListener("click", function () { linked = !linked; linkBtn.setAttribute("aria-pressed", String(linked)); });
  resetBtn.addEventListener("click", function () { if (rowNow) setRow({ gap: null, padX: 0, padY: 0, padColor: "" }); else setLook({ padX: 0, padY: 0 }); });
  colours.forEach(function (b) { b.addEventListener("click", function () { (rowNow ? setRow : setLook)({ padColor: b.dataset.colour }); }); });
  clearBtn.addEventListener("click", function () { setRow({ padColor: "" }); });
  space.addEventListener("input", function () { setRow({ gap: +space.value }); });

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
    var sw = e.target.closest(".ed-switch");
    if (sw && sw.classList.contains("ed-all")) { select(Array.prototype.slice.call(sw.closest(".ed-group").querySelectorAll(".ed-item"))); return; }
    if (sw) {                             // switching back gives the old name again
      var whole = sw.closest(".ed-group"), old = whole.dataset.name;
      setKind(whole, whole.was || otherKind(old));
      whole.was = old;
      keep(); say(""); refresh();
      return;
    }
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
    // a row's title bar is for the row itself; with Shift or Cmd, for all of its pictures
    if (g && !add && isRow(g.parentNode.dataset.name)) { select([], rowNow === g.parentNode ? null : g.parentNode); return; }
    var hit = n ? [n] : g ? Array.prototype.slice.call(g.parentNode.querySelectorAll(".ed-item")) : [];
    if (add) rowNow = null;
    if (!add) { select(n && selection.length === 1 && selection[0] === n ? [] : hit); return; }
    var on = hit.every(function (t) { return selection.indexOf(t) >= 0; });
    var rest = selection.filter(function (t) { return hit.indexOf(t) < 0; });
    select(on ? rest : rest.concat(hit));
  });
  window.addEventListener("keydown", function (e) { if (e.key === "Escape" && !panel.hidden) select([]); });

  // ---------------------------------------------------------------- buttons

  [[addBtn, "carousel"], [rowBtn, "pictures (row)"]].forEach(function (x) {
    x[0].addEventListener("click", function () {
      var g = group({ name: x[1], items: [] });
      list.append(g);
      keep();
      refresh();
      g.scrollIntoView({ block: "center" });
    });
  });

  function send(what, data) {
    saveBtn.disabled = undoBtn.disabled = true;
    say(what === "save" ? "Saving…" : "Undoing…");
    var slug = now.slug;
    fetch("/__edit/" + what, { method: "POST", headers: { "X-Edit": "1", "Content-Type": "application/json" }, body: JSON.stringify(data || {}) })
      .then(function (r) { return r.json(); })
      .then(function (r) {
        if (r.error) throw new Error(r.error);
        drafts = {}; looks = {}; texts = {}; orders = {}; cats = null;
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
      descriptions: c.texts.map(function (p) { return { slug: p.slug, text: texts[p.slug] }; }),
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
  window.addEventListener("beforeunload", function (e) { if (changed().any) e.preventDefault(); });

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
