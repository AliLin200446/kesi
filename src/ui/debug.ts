/**
 * `?debug=1`: the data layer (stats, cursor read-out, step counts, speed in
 * steps/s, schedule captions, region progress) is shown only then. The code
 * that computes it always runs; visitors see the experience only.
 */
export const DEBUG = new URLSearchParams(location.search).get('debug') === '1';
if (DEBUG) document.documentElement.classList.add('debug');
