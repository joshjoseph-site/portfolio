/* One picture or video in its box, with the extra edge set in edit mode: a positive
   edge adds white or black, a negative one trims. Left and right share one value, top
   and bottom another. Both are a percentage of the box's width, so equal numbers give
   an edge equally thick on all sides.
   Used by the image column, the carousels, the homepage and edit mode. */
window.Picture = {
  // everything as a share of the box's width; trimming stops while a good part is left
  measure: function (ar, look) {
    function share(v) { return Math.max(-40, Math.min(40, +v || 0)) / 100; }
    var x = share(look && look.padX), wide = 1 - 2 * x, high = wide / ar;
    var y = Math.max(share(look && look.padY), -.35 * high);
    return { x: x, y: y, wide: wide, high: high, box: high + 2 * y };
  },

  // look: { padX: percent, padY: percent, padColor: "white" | "black" }
  box: function (media, look) {
    var box = document.createElement("div");
    box.className = "pic";
    box.media = media;
    box.ar = 1.5;
    box.appendChild(media);
    box.fit = function (ar) {
      box.raw = ar || box.raw || 1.5;
      var m = Picture.measure(box.raw, look);
      box.ar = 1 / m.box;
      box.style.setProperty("--ar", box.ar.toFixed(4));
      box.style.setProperty("--edge", m.x > 0 || m.y > 0 ? look.padColor || "white" : "transparent");
      media.style.left = m.x * 100 + "%";
      media.style.width = m.wide * 100 + "%";
      media.style.top = m.y / m.box * 100 + "%";
      media.style.height = m.high / m.box * 100 + "%";
      return box;
    };
    return box;
  },

  // A row of boxes. look: { gap, padX, padY: percent of the row's whole width, padColor };
  // without a gap of its own it has the page's (style.css). Returns the row's shape,
  // width / height, given that gap as a share of the width.
  row: function (fig, boxes, look, pageGap) {
    function share(v, most) { return Math.max(0, Math.min(most, +v || 0)) / 100; }
    var x = share(look.padX, 30), y = share(look.padY, 30), between = Math.max(1, boxes.length - 1), own = look.gap != null;
    var gap = own ? Math.min(share(look.gap, 20), (.8 - 2 * x) / between) : pageGap || 0;     // some width is always left for the pictures
    fig.style.padding = x || y ? y * 100 + "% " + x * 100 + "%" : "";
    fig.style.columnGap = own ? gap / (1 - 2 * x) * 100 + "%" : "";
    fig.style.background = look.padColor || "";
    var all = boxes.reduce(function (sum, b) { return sum + b.ar; }, 0);
    return 1 / ((1 - 2 * x - gap * (boxes.length - 1)) / all + 2 * y);
  }
};
