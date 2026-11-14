import { catalog } from './catalog.js';
import { execute, describe } from './query.js';
const $ = id => document.getElementById(id);
const controls = [$('run'), $('bad-open'), $('example')];
let evidence;
function choose() {
  const selected = evidence.cases.find(c => c.id === $('example').value);
  $('sql').value = selected.sql;
  $('expected').textContent = JSON.stringify({ sourceId: evidence.sourceId,
    fixtureSHA256: evidence.fixture.sha256, columns: selected.columns, rows: selected.rows }, null, 2);
}
async function run(badOpen = false) {
  controls.forEach(c => c.disabled = true);
  $('status').textContent = 'Running…';
  try {
    const sql = $('sql').value;
    const result = await execute(new URL(badOpen ? 'missing.sqlite' : 'chinook.sqlite', import.meta.url), sql);
    $('actual').textContent = JSON.stringify(result, null, 2);
    const expected = evidence.cases.find(c => c.sql === sql);
    const matches = expected && JSON.stringify(result.rows) === JSON.stringify(expected.rows)
      && JSON.stringify(result.columns.map(c => c.name)) === JSON.stringify(expected.columns);
    $('status').textContent = result.error ? `Error: ${result.error.message}`
      : expected ? matches ? 'PASS: ordered typed rows and column names match native evidence.' : 'FAIL: differs from native evidence.'
      : 'Completed custom SQL (no captured expectation).';
  } catch (error) { $('status').textContent = describe(error); }
  finally { controls.forEach(c => c.disabled = false); }
}
$('run').addEventListener('click', () => run());
$('bad-open').addEventListener('click', () => run(true));
$('example').addEventListener('change', choose);
try {
  const response = await fetch(new URL('expected.json', import.meta.url));
  if (!response.ok) throw new Error(`Expectations HTTP ${response.status}`);
  evidence = await response.json(); choose();
  controls.forEach(c => c.disabled = false);
  $('status').textContent = 'Ready. Run a visible query.';
} catch (error) { $('status').textContent = describe(error); }

const catalogEvidence = await fetch(new URL('catalog/expected.json', import.meta.url)).then(r => {
  if (!r.ok) throw new Error(`Catalog expectations HTTP ${r.status}`);
  return r.json();
});
function selectedCatalog() { return catalogEvidence.scales.find(s => s.id === $('catalog-scale').value); }
function showCatalog() { $('catalog-expected').textContent = JSON.stringify(selectedCatalog(), null, 2); }
$('catalog-scale').addEventListener('change', showCatalog); showCatalog();
const inspectionEvidence = await fetch(new URL('inspection/expected.json', import.meta.url)).then(r => {
  if (!r.ok) throw new Error(`Inspection expectations HTTP ${r.status}`);
  return r.json();
});
for (const scale of inspectionEvidence.scales) {
  const option = document.createElement('option'); option.value = option.textContent = scale.id;
  $('inspection-scale').append(option);
}
const selectedInspection = () => inspectionEvidence.scales.find(s => s.id === $('inspection-scale').value);
const showInspection = () => { $('inspection-expected').textContent = JSON.stringify(selectedInspection(), null, 2); };
$('inspection-scale').addEventListener('change', showInspection); showInspection();
for (const [id, mode] of [['inspection-run', 'normal'], ['inspection-cap', 'cap'], ['inspection-cancel', 'cancel']]) {
  $(id).disabled = false;
  $(id).addEventListener('click', async () => {
    const buttons = ['inspection-run', 'inspection-cap', 'inspection-cancel', 'inspection-scale'].map($);
    buttons.forEach(b => b.disabled = true);
    try {
      const scale = selectedInspection(), controller = new AbortController();
      if (mode === 'cancel') controller.abort('deliberate inspection preabort');
      const result = await catalog(scale, { mode, signal: controller.signal, fixtureDirectory: 'inspection', verifyErrors: true });
      const expected = scale.cases.map(({ id, metadata, runs }) => ({ id, metadata, runs }));
      const pass = !result.error && JSON.stringify(result.cases) === JSON.stringify(expected);
      $('inspection-actual').textContent = JSON.stringify({ pass, ...result }, null, 2);
    } catch (error) { $('inspection-actual').textContent = describe(error); }
    finally { buttons.forEach(b => b.disabled = false); }
  });
}
const reportEvidence = await fetch(new URL('report/expected.json', import.meta.url)).then(r => {
  if (!r.ok) throw new Error(`Report expectations HTTP ${r.status}`);
  return r.json();
});
for (const scale of reportEvidence.scales) {
  const option = document.createElement('option'); option.value = option.textContent = scale.id;
  $('report-scale').append(option);
}
const selectedReport = () => reportEvidence.scales.find(s => s.id === $('report-scale').value);
const showReport = () => { $('report-expected').textContent = JSON.stringify(selectedReport(), null, 2); };
$('report-scale').addEventListener('change', showReport); showReport();
for (const [id, mode] of [['report-run', 'normal'], ['report-cap', 'cap'], ['report-cancel', 'cancel']]) {
  $(id).disabled = false;
  $(id).addEventListener('click', async () => {
    const buttons = ['report-run', 'report-cap', 'report-cancel', 'report-scale'].map($);
    buttons.forEach(b => b.disabled = true);
    try {
      const scale = selectedReport(), controller = new AbortController();
      if (mode === 'cancel') controller.abort('deliberate report preabort');
      const result = await catalog(scale, { mode, signal: controller.signal, fixtureDirectory: 'report', verifyErrors: true });
      const expected = scale.cases.map(({ id, metadata, runs }) => ({ id, metadata, runs }));
      const pass = !result.error && JSON.stringify(result.cases) === JSON.stringify(expected);
      $('report-actual').textContent = JSON.stringify({ pass, ...result }, null, 2);
    } catch (error) { $('report-actual').textContent = describe(error); }
    finally { buttons.forEach(b => b.disabled = false); }
  });
}
for (const [id, mode] of [['catalog-run', 'normal'], ['catalog-cap', 'cap'], ['catalog-cancel', 'cancel']]) {
  $(id).addEventListener('click', async () => {
    const buttons = ['catalog-run', 'catalog-cap', 'catalog-cancel', 'catalog-scale'].map($);
    buttons.forEach(b => b.disabled = true);
    try {
      const scale = selectedCatalog(), controller = new AbortController();
      if (mode === 'cancel') controller.abort('deliberate catalog cancellation');
      const result = await catalog(scale, { mode, signal: controller.signal });
      const expected = scale.cases.map(({ id, metadata, runs }) => ({ id, metadata, runs }));
      const pass = !result.error && JSON.stringify(result.cases) === JSON.stringify(expected);
      $('catalog-actual').textContent = JSON.stringify({ pass, ...result }, null, 2);
    } catch (error) { $('catalog-actual').textContent = describe(error); }
    finally { buttons.forEach(b => b.disabled = false); }
  });
}
