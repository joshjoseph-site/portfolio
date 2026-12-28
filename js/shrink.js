/* A background worker: fetches a photo and scales it to the size it is shown at, away
   from the thread that scrolls the page. The file itself is never changed. */
self.onmessage = function (e) {
  var job = e.data;
  fetch(job.src).then(function (r) {
    if (!r.ok) throw new Error(r.status);
    return r.blob();
  }).then(function (blob) {
    return createImageBitmap(blob, { resizeWidth: job.width, resizeQuality: "high" });
  }).then(function (bitmap) {
    self.postMessage({ id: job.id, bitmap: bitmap }, [bitmap]);
  }).catch(function () { self.postMessage({ id: job.id }); });
};
