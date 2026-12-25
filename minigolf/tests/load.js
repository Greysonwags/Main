/* Loads the browser scripts into Node so the tests exercise the shipped files. */
const path = require('path');
globalThis.polygonClipping = require('../vendor/polygon-clipping.min.js');
for (const f of ['util', 'geom', 'physics', 'parts', 'holes', 'solver', 'gen']) require(path.join('..', 'src', f + '.js'));
module.exports = globalThis.MG;
