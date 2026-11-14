// Reuse the existing complete prepared public-ESM/HTTP assertion harness, not
// its fixture answers. All report rows/metadata/errors come from pinned native.
import {resolve} from 'node:path';
process.env.JSQLITE_INSPECTION_FIXTURES = resolve(process.env.JSQLITE_REPORT_FIXTURES || `${process.env.JSQLITE_DEMO_ROOT || '.'}/examples/browser/report`);
await import('./inspection.test.mjs');
