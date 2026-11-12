"""Persistent vector union and actual CLI native/integrity boundary controls."""
import hashlib
import importlib.util
import json
import os
import pathlib
import shutil
import subprocess
import sys
import tempfile
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
PREFIX = 'test/conformance/row-vector/'
STEMS = ('between', 'carrier-handoff', 'case-predicate', 'lifecycle', 'packed-errors',
         'packed-membership', 'packed-public-resource', 'review33-owners', 'structure',
         'subquery-consumers', 'where-predicate')
FILES = sorted(PREFIX+s+'.test.mjs' for s in STEMS)


def load(name):
    spec = importlib.util.spec_from_file_location(name, ROOT/f'tools/test/{name}.py')
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class VectorEnrollment(unittest.TestCase):
    def test_exact_union_and_selection(self):
        runner = load('integration')
        files = runner.discover_files(ROOT)
        self.assertEqual(len(files), 595)
        self.assertEqual([f for f in files if 'sqlf' in f], [
            'test/conformance/sqlf-0001-grouped.test.mjs',
            'test/conformance/sqlf0003-window-distinct.test.mjs'])
        self.assertEqual(files, sorted(set(files)))
        self.assertEqual([f for f in files if f.startswith(PREFIX)], FILES)
        self.assertEqual(hashlib.sha256(('\n'.join(files)+'\n').encode()).hexdigest(),
                         '236963fcc404a848ca4796a961c29e8fb79209655d661a2efb46350ce5c83196')
        command = ['python3', 'tools/test/row-vector-native.py', '/library', '/work/row-vector-native']
        for selection in ([f] for f in FILES):
            self.assertEqual(runner.prerequisite_commands(selection, pathlib.Path('/library'), pathlib.Path('/work')), [command])
        self.assertEqual(runner.prerequisite_commands(FILES*2, pathlib.Path('/library'), pathlib.Path('/work')), [command])
        self.assertEqual(runner.prerequisite_commands([], pathlib.Path('/library'), pathlib.Path('/work')), [])

    def test_each_required_output_missing_and_drift(self):
        runner, native = load('integration'), load('row-vector-native')
        with tempfile.TemporaryDirectory(dir=os.environ['SAIVAGE_CARD_WORK_ROOT']) as tmp:
            root = pathlib.Path(tmp)
            for name in native.OUTPUTS:
                p = root/'row-vector-native'/name
                p.parent.mkdir(parents=True, exist_ok=True)
                p.write_text('original')
            original = runner.generated_inventory(FILES, root, require_captures=True)
            self.assertEqual(len(original), 9)
            for name in native.OUTPUTS:
                p = root/'row-vector-native'/name
                p.unlink()
                with self.assertRaises(FileNotFoundError):
                    runner.generated_inventory(FILES, root, require_captures=True)
                self.assertEqual(set(original)-set(runner.generated_inventory(FILES, root)),
                                 {'row-vector-native/'+name})
                p.write_text('changed')
                current = runner.generated_inventory(FILES, root)
                self.assertEqual([key for key in original if original[key] != current[key]],
                                 ['row-vector-native/'+name])
                p.write_text('original')

    def test_actual_cli(self):
        library = os.environ.get('INTEGRATION_TEST_ORACLE')
        if not library:
            self.skipTest('INTEGRATION_TEST_ORACLE required for native controls')
        native = load('row-vector-native')
        for action in ('pass', 'mutate', 'delete', 'failure', 'capture-failure', 'missing'):
            with self.subTest(action=action):
                work = pathlib.Path(tempfile.mkdtemp(prefix='vector-cli-', dir=os.environ['SAIVAGE_CARD_WORK_ROOT']))
                env = dict(os.environ, SAIVAGE_CARD_WORK_ROOT=str(work), PYTHONDONTWRITEBYTECODE='1')
                binary = work/'bin'; binary.mkdir()
                if action in ('capture-failure', 'missing'):
                    shim = binary/'python3'
                    shim.write_text('#!'+sys.executable+'\nimport subprocess,sys,pathlib\n'
                        +('sys.exit(7)\n' if action == 'capture-failure' else
                          'subprocess.run(['+repr(sys.executable)+',*sys.argv[1:]],check=True)\n'
                          +'(pathlib.Path(sys.argv[-1])/"receipt.json").unlink()\n'))
                    shim.chmod(0o755)
                elif action != 'pass':
                    change = {'mutate': 'p.write_text("changed")', 'delete': 'p.unlink()',
                              'failure': 'sys.exit(7)'}[action]
                    shim = binary/'node'
                    shim.write_text('#!'+sys.executable+'\nimport os,pathlib,sys\n'
                        +'if "--version" in sys.argv: print("test-node-control"); sys.exit(0)\n'
                        +'p=pathlib.Path(os.environ["SAIVAGE_CARD_WORK_ROOT"])/"row-vector-native/receipt.json"\n'
                        +change+'\n')
                    shim.chmod(0o755)
                env['PATH'] = str(binary)+os.pathsep+env['PATH']
                files = FILES if action == 'pass' else [FILES[0]]
                result = subprocess.run([sys.executable, '-I', '-B', 'tools/test/integration.py',
                    '--batch-size', '20', '--batch-seconds', '600', '--watchdog-seconds', '100',
                    '--oracle-library', library, *files], cwd=ROOT, env=env,
                    capture_output=True, text=True, timeout=180)
                (work/'cli.stdout').write_text(result.stdout)
                (work/'cli.stderr').write_text(result.stderr)
                report = json.loads((work/'integration-run/manifest.json').read_text())
                self.assertEqual(result.returncode, 0 if action == 'pass' else 1, str(work))
                self.assertEqual([p['exit'] for p in report['prerequisites']], [7 if action == 'capture-failure' else 0], str(work))
                if action in ('capture-failure', 'missing'):
                    self.assertEqual(report['not_run'], files)
                    self.assertEqual(report['results'], [])
                    if action == 'missing':
                        self.assertEqual(report['missing_generated_input'], str(work/'row-vector-native/receipt.json'))
                    continue
                self.assertEqual(report['not_run'], [])
                self.assertEqual(len(report['results']), len(files))
                self.assertEqual([r['exit'] for r in report['results']], [7 if action == 'failure' else 0]*len(files), str(work))
                self.assertEqual(report['input_drift'], [str(work/'row-vector-native/receipt.json')] if action in ('mutate', 'delete') else [])
                self.assertEqual(set(report['generated_inputs']), {'row-vector-native/'+n for n in native.OUTPUTS})
                if action == 'pass':
                    receipt = json.loads((work/'row-vector-native/receipt.json').read_text())
                    self.assertEqual(receipt['librarySha256'], hashlib.sha256(pathlib.Path(library).read_bytes()).hexdigest())
                    self.assertEqual(len(receipt['comparisons']), 5)
                print(action, work, flush=True)


if __name__ == '__main__':
    unittest.main()
