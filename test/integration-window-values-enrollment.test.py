"""Native prerequisite ownership and integrity, not SQL compatibility credit."""
import importlib.util
import json
import os
import pathlib
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

ROOT = pathlib.Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('runner', ROOT/'tools/test/integration.py')
runner = importlib.util.module_from_spec(spec)
spec.loader.exec_module(runner)
VALUES = 'test/conformance/linked-values.test.mjs'
WINDOW = 'test/conformance/window-ownership.test.mjs'


class Enrollment(unittest.TestCase):
    def test_exact_selection_deduplication_and_original_recipes(self):
        with tempfile.TemporaryDirectory() as directory:
            work = pathlib.Path(directory)
            library = work/'oracle.so'
            self.assertEqual(runner.prerequisite_commands([], library, work), [])
            self.assertEqual(runner.prerequisite_commands(['elsewhere/linked-values.test.mjs'], library, work), [])
            values = runner.prerequisite_commands([VALUES], library, work)
            window = runner.prerequisite_commands([WINDOW], library, work)
            self.assertEqual(len(values), 1)
            self.assertIn('test/conformance/capture-linked-values.py', values[0][2])
            self.assertEqual(values[0][3:], [str(library), str(work/'linked-values-native.json')])
            self.assertEqual(window, [['python3', 'test/conformance/window-ownership-native.py', str(library)]])
            self.assertEqual(runner.prerequisite_commands([VALUES, WINDOW, VALUES, WINDOW], library, work), values+window)

    def test_complete_golden_comparison_and_producer_exit(self):
        # Execute the real planned wrapper, with an intentionally tiny producer
        # at its original path. Test equality/mismatch/invalid JSON/native exit
        # separately; no native library or TS-derived expected values involved.
        for mode in ('equal', 'mismatch', 'invalid', 'exit'):
            with self.subTest(mode=mode), tempfile.TemporaryDirectory() as directory:
                work = pathlib.Path(directory)
                (work/'test/conformance').mkdir(parents=True)
                (work/'docs/research').mkdir(parents=True)
                golden = [{'metadata': [{'name': 'x'}], 'rows': [[{'type': 'integer', 'value': '1'}]]}]
                (work/'docs/research/linked-values-native.json').write_text(json.dumps(golden))
                payload = json.dumps(golden if mode=='equal' else []) if mode!='invalid' else '{'
                (work/'test/conformance/capture-linked-values.py').write_text(
                    'import sys\n' + ('sys.exit(7)\n' if mode=='exit' else 'print('+repr(payload)+')\n'))
                command = runner.prerequisite_commands([VALUES], work/'oracle', work)[0]
                result = subprocess.run(command, cwd=work, capture_output=True, timeout=10)
                self.assertEqual(result.returncode==0, mode=='equal')
                if mode!='exit':
                    self.assertEqual((work/'linked-values-native.json').read_text().strip(), payload)

    def test_prerequisite_failure_prevents_public_credit(self):
        # Drive actual main's aggregation, leaving producer execution to the
        # wrapper tests above and the actual-CLI missing-oracle control below.
        for consumer in (VALUES, WINDOW):
            with self.subTest(consumer=consumer), tempfile.TemporaryDirectory() as directory:
                work = pathlib.Path(directory)
                failed = dict(exit=7, classification='fail')
                with patch.dict(os.environ, SAIVAGE_CARD_WORK_ROOT=directory), \
                     patch.object(sys, 'argv', ['integration.py', '--oracle-library', str(work/'missing'), consumer]), \
                     patch.object(runner, 'require_source_root'), \
                     patch.object(runner, 'source_inventory', return_value={}), \
                     patch.object(runner.subprocess, 'check_output', side_effect=lambda *a, **k: 'identity' if k.get('text') else b'identity'), \
                     patch.object(runner, 'component', return_value=failed) as component, \
                     patch.object(runner, 'run_batches') as batches:
                    self.assertEqual(runner.main(), 1)
                    batches.assert_not_called()
                    self.assertEqual(component.call_args.args[2], 180)
                report = json.loads((work/'integration-run/manifest.json').read_text())
                self.assertEqual(report['results'], [])
                self.assertEqual(report['not_run'], [consumer])
                self.assertEqual(report['prerequisites'], [failed])

    def test_actual_cli_missing_oracle(self):
        for consumer in (VALUES, WINDOW):
            with self.subTest(consumer=consumer), tempfile.TemporaryDirectory() as directory:
                work = pathlib.Path(directory)
                result = subprocess.run([sys.executable, '-I', '-B', 'tools/test/integration.py',
                    '--oracle-library', str(work/'missing.so'), consumer], cwd=ROOT,
                    env=dict(os.environ, SAIVAGE_CARD_WORK_ROOT=directory, PYTHONDONTWRITEBYTECODE='1'),
                    capture_output=True, text=True, timeout=30)
                report = json.loads((work/'integration-run/manifest.json').read_text())
                self.assertEqual(result.returncode, 1, result.stderr)
                self.assertEqual(report['results'], [])
                self.assertEqual(report['not_run'], [consumer])
                self.assertEqual(len(report['prerequisites']), 1)
                self.assertNotEqual(report['prerequisites'][0]['exit'], 0)

    def test_generated_capture_hash_and_membership_drift(self):
        with tempfile.TemporaryDirectory() as directory:
            work = pathlib.Path(directory)
            capture = work/'linked-values-native.json'
            capture.write_text('[]')
            first = runner.generated_inventory([VALUES], work, require_captures=True)
            self.assertEqual(set(first), {'linked-values-native.json'})
            self.assertEqual(runner.generated_inventory([], work), {})
            capture.write_text('[1]')
            self.assertNotEqual(first, runner.generated_inventory([VALUES], work))
            capture.unlink()
            self.assertEqual(runner.generated_inventory([VALUES], work), {})
            with self.assertRaises(FileNotFoundError):
                runner.generated_inventory([VALUES], work, require_captures=True)


if __name__ == '__main__':
    unittest.main()
