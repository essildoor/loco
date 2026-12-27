// Every 2D canvas in this project is a texture source (procedural textures, lettering, cab displays, the map), so
// each one is drawn and then read back for upload to WebGL. Chrome draws 2D canvases on its own GPU device by default;
// with some hundreds of them during loading that device was lost about every second load (headless Chrome 2026-12,
// "[Device] is lost" in the Skia Graphite / Dawn log), and the GPU process restart took the WebGL context with it.
// `willReadFrequently` keeps a canvas in main memory instead: nothing to lose, and the upload is a plain copy.
// Import this module before anything that creates a canvas.
const get = HTMLCanvasElement.prototype.getContext
HTMLCanvasElement.prototype.getContext = function (type, attrs) {
  return type === '2d' ? get.call(this, type, { willReadFrequently: true, ...attrs }) : get.call(this, type, attrs)
}
if (typeof OffscreenCanvas !== 'undefined') {
  const getO = OffscreenCanvas.prototype.getContext
  OffscreenCanvas.prototype.getContext = function (type, attrs) {
    return type === '2d' ? getO.call(this, type, { willReadFrequently: true, ...attrs }) : getO.call(this, type, attrs)
  }
}
