// Switches for the optional extras. Each is also off when its data file is not loaded.
//   rfc  Reason for Control checklist on CCL pages            (needs data/rfc.js)
//   sta  License Exception STA checklist on CCL pages          (needs data/part740.js)
//   lx   List Based License Exceptions panel in the RFC result (needs rfc on, and data/part740.js)
// The Pages deploy rewrites this file for the edition it publishes (.github/workflows/pages.yml).
window.__FEATURES__ = { rfc: true, sta: true, lx: true };
