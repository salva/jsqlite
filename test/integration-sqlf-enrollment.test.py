"""Original SQLF native/fixture enrollment: actual CLI boundary controls."""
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


def load(name):
    spec = importlib.util.spec_from_file_location(name, ROOT/f'tools/test/{name}.py')
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class SqlfEnrollment(unittest.TestCase):
    def test_selection_and_mandatory_outputs(self):
        native, runner = load('sqlf-native'), load('integration')
        for kind, consumer in native.CONSUMERS.items():
            command = ['python3', 'tools/test/sqlf-native.py', kind, '/library', '/work/sqlf-native-'+kind]
            self.assertEqual(runner.prerequisite_commands([consumer]*2, pathlib.Path('/library'), pathlib.Path('/work')), [command])
            with tempfile.TemporaryDirectory(dir=os.environ['SAIVAGE_CARD_WORK_ROOT']) as tmp:
                root = pathlib.Path(tmp)
                for name in native.outputs(kind):
                    p = root/('sqlf-native-'+kind)/name
                    p.parent.mkdir(parents=True, exist_ok=True)
                    p.write_text('original')
                original = runner.generated_inventory([consumer], root, require_captures=True)
                self.assertEqual(len(original), 5)
                for name in native.outputs(kind):
                    p = root/('sqlf-native-'+kind)/name
                    p.unlink()
                    with self.assertRaises(FileNotFoundError):
                        runner.generated_inventory([consumer], root, require_captures=True)
                    self.assertEqual(len(original)-len(runner.generated_inventory([consumer], root)), 1)
                    p.write_text('changed')
                    self.assertEqual(sum(original[k] != runner.generated_inventory([consumer], root)[k] for k in original), 1)
                    p.write_text('original')
        self.assertEqual(runner.prerequisite_commands([], pathlib.Path('/library'), pathlib.Path('/work')), [])

    def test_actual_cli(self):
        # Native-positive controls require explicit original inputs, never skip
        # silently or discover dependencies from an ancestor installation.
        library = pathlib.Path(os.environ['INTEGRATION_TEST_ORACLE']).resolve()
        corpus = pathlib.Path(os.environ['SQLF0003_CORPUS']).resolve()
        native = load('sqlf-native')
        real_python, real_node = sys.executable, shutil.which('node')
        for kind, consumer in native.CONSUMERS.items():
            for action in ('pass', 'missing-oracle', 'wrong-oracle', 'native-failure',
                           'missing-output', 'capture-drift', 'capture-delete',
                           'fixture-before', 'fixture-between', 'fixture-final', 'fixture-delete', 'consumer-failure', 'missing-consumer'):
                with self.subTest(kind=kind, action=action):
                    work = pathlib.Path(tempfile.mkdtemp(prefix='sqlf-cli-', dir=os.environ['SAIVAGE_CARD_WORK_ROOT']))
                    # All negative fixture mutations target owned copies only.
                    owned = work/'original-window'
                    shutil.copytree(corpus, owned)
                    env = dict(os.environ, SAIVAGE_CARD_WORK_ROOT=str(work),
                               SQLF0003_CORPUS=str(owned), PYTHONDONTWRITEBYTECODE='1')
                    env.pop('PYTHONPATH', None)
                    binary = work/'bin'; binary.mkdir()
                    output = work/('sqlf-native-'+kind)
                    # Grouped tracked fixtures remain immutable; fixture negative
                    # controls are meaningful for Window's external consumer.
                    if action.startswith('fixture-') and kind == 'grouped':
                        continue
                    if action == 'fixture-before':
                        (owned/'UTF-8.db').write_bytes(b'wrong original bytes')
                    elif action in ('native-failure', 'missing-output', 'fixture-between'):
                        shim = binary/'python3'
                        after = ('(pathlib.Path(sys.argv[-1])/"receipt.json").unlink()' if action == 'missing-output' else
                                 'pathlib.Path('+repr(str(owned/'UTF-8.db'))+').write_bytes(b"changed")')
                        shim.write_text('#!'+real_python+'\nimport subprocess,sys,pathlib\n'
                            +('sys.exit(7)\n' if action == 'native-failure' else
                              'r=subprocess.run(['+repr(real_python)+',*sys.argv[1:]]); r.check_returncode()\n'
                              +after+'\n'))
                        shim.chmod(0o755)
                    elif action in ('capture-drift', 'capture-delete', 'fixture-final', 'fixture-delete', 'consumer-failure'):
                        target = output/'capture.json' if action.startswith('capture-') else owned/'UTF-8.db'
                        change = ('sys.exit(7)' if action == 'consumer-failure' else
                                  'p.unlink()' if action.endswith('delete') else 'p.write_bytes(b"changed")')
                        shim = binary/'node'
                        shim.write_text('#!'+real_python+'\nimport pathlib,sys,os\n'
                            +'if "--version" in sys.argv: os.execv('+repr(real_node)+', ['+repr(real_node)+',*sys.argv[1:]])\n'
                            +'p=pathlib.Path('+repr(str(target))+')\n'+change+'\n')
                        shim.chmod(0o755)
                    env['PATH'] = str(binary)+os.pathsep+env['PATH']
                    oracle = '/nonexistent/sqlf-library.so' if action == 'missing-oracle' else str(library)
                    if action == 'wrong-oracle':
                        # Real local shared object with a deliberately wrong pin.
                        source = work/'wrong.c'
                        source.write_text('const char* sqlite3_sourceid(void){return "wrong";}\nconst char* sqlite3_libversion(void){return "wrong";}\n')
                        oracle = str(work/'wrong.so')
                        subprocess.run(['cc', '-shared', '-fPIC', str(source), '-o', oracle], check=True, timeout=30)
                    files = [consumer, 'test/conformance/nonexistent-sqlf-consumer.test.mjs'] if action == 'missing-consumer' else [consumer]
                    r = subprocess.run([real_python, '-I', '-B', 'tools/test/integration.py',
                        '--oracle-library', oracle, *files], cwd=ROOT, env=env,
                        capture_output=True, text=True, timeout=180)
                    (work/'cli.stdout').write_text(r.stdout)
                    (work/'cli.stderr').write_text(r.stderr)
                    report = json.loads((work/'integration-run/manifest.json').read_text())
                    self.assertEqual(r.returncode, 0 if action == 'pass' else 1, str(work))
                    if action == 'missing-consumer':
                        self.assertEqual(report['results'][0]['exit'], 0)
                        self.assertNotEqual(report['results'][1]['exit'], 0)
                        self.assertEqual(report['results'][1]['classification'], 'fail')
                        continue
                    before = action in ('missing-oracle', 'wrong-oracle', 'native-failure', 'missing-output', 'fixture-before', 'fixture-between')
                    if before:
                        self.assertEqual(report['not_run'], [consumer], str(work))
                        self.assertEqual(report['results'], [], str(work))
                    else:
                        self.assertEqual([x['exit'] for x in report['prerequisites']], [0], str(work))
                        self.assertEqual([x['exit'] for x in report['results']], [7 if action == 'consumer-failure' else 0], str(work))
                        self.assertEqual(report['not_run'], [])
                        self.assertEqual(len(report['generated_inputs']), 5)
                        if action == 'pass':
                            self.assertEqual(report['input_drift'], [])
                            receipt = json.loads((output/'receipt.json').read_text())
                            self.assertEqual(receipt['librarySha256'], hashlib.sha256(library.read_bytes()).hexdigest())
                            self.assertEqual(json.loads((output/'capture.json').read_text()),
                                             json.loads((ROOT/native.RECIPES[kind][1]).read_text()))
                        elif action != 'consumer-failure':
                            self.assertEqual(report['input_drift'], [str(target)], str(work))
                    print(kind, action, work, flush=True)


if __name__ == '__main__':
    unittest.main()
