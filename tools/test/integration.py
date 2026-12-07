#!/usr/bin/env python3
"""Development-only bounded integration runner. A watchdog is failure, not credit."""
import argparse, hashlib, json, os, pathlib, signal, subprocess, time, shutil, sys
import importlib.util
import tempfile


def sqlf_module():
    spec = importlib.util.spec_from_file_location('sqlf_native', 'tools/test/sqlf-native.py')
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module

EXPRESSION_PAIRS = ('select-collate-scalar-width', 'function-descriptor-resolution',
                    'function-registration-boundaries')


def expression_pairs_selected(files):
    return any(f'test/conformance/{stem}.test.mjs' in files for stem in EXPRESSION_PAIRS)


# Development-only positional fixture ownership, shared by planning and invocation.
DATE_FIXTURES = {
    'test/conformance/run-date-time-admission-ts.mjs': ('docs/research/card-q-a-b-date-admission.py', 'admission'),
    'test/conformance/run-date-time-generated-matrix-ts.mjs': ('docs/research/card-q-a-b-generated-matrix.py', 'generated-matrix'),
    'test/conformance/run-date-time-generated-ts.mjs': ('docs/research/card-q-a-a-generated-probe.py', 'generated.db'),
    'test/conformance/run-date-time-registration-ts.mjs': ('docs/research/card-q-a-b-registration-fixtures.py', 'registration'),
}


COMPOUND_FIXTURES = {
    'test/conformance/compound-multi-output.test.mjs': ('docs/research/multi-output-compound-capture.py', 'multi-output-native', 'MULTI_OUTPUT_FIXTURES'),
    'test/conformance/compound-wide-native.test.mjs': ('docs/research/compound-wide-capture.py', 'wide-compound-native', 'WIDE_COMPOUND_FIXTURES'),
}


# Exact consumer ownership; dependencies precede their corruption captures.
# Each tuple is (output directory, capture script, argv style, flags, consumers).
SELECT_FIXTURES = {
 'CORRELATED_IN_CORRUPTION_DIR': ('correlated-corruption','capture-correlated-in-corruption.py','options',(),('correlated-in-corruption',)),
 'CORRELATED_IN_WORK_DIR': ('correlated-work','capture-correlated-in-work.py','options',(),('correlated-in-work','correlated-in-work-utf16le','correlated-in-work-utf16be')),
 'COMMON_CHECKPOINT_OUTPUT': ('derived-aggregate','derived-order-limit-aggregate-native.py','environment',(),('derived-order-limit-aggregate','derived-aggregate-resources')),
 'RETAINED_GROUP_EXTENDED': ('retained-group','retained-group-native.py','environment',(),('retained-group-native-public','retained-group-resources')),
 'DERIVED_SELECTED_IN_DIR': ('derived-selected-in','capture-derived-selected-in.py','options',('--nested',),('derived-selected-in',)),
 'GROUPED_SELECTED_IN_DIR': ('grouped-selected-in','capture-derived-selected-in.py','options',('--grouped',),('grouped-selected-in',)),
 'RETAINED_LIMIT_SELECTED_IN_DIR': ('retained-limit-selected-in','capture-derived-selected-in.py','options',('--retained-limit',),('retained-limit-selected-in',)),
 'SELECT_IN_R1_MATRIX_DIR': ('r1-matrix','capture-selected-in-r1-matrix.py','options',(),('selected-in-r1-matrix','selected-correlated-in-lifecycle')),
 'SELECT_IN_NATIVE_DIR': ('select-in-native','capture-selected-select-in.py','positional',(),('selected-select-in-affinity','selected-select-in-errors','selected-select-in-lifecycle','selected-select-in-null-prefix','selected-select-in-red','where-in-linked-producer')),
 'SELECT_IN_EARLYOUT_DIR': ('select-in-earlyout','capture-select-in-earlyout.py','positional',(),('selected-select-in-earlyout',)),
 'SELECT_IN_VECTOR_DIR': ('vector-red','capture-selected-vector-in.py','options',(),('selected-vector-in',)),
 'SELECT_IN_REUSE_DIR': ('select-in-reuse','capture-select-in-reuse.py','options',(),('selected-select-in-reuse',)),
 'SELECT_IN_REUSE_MATRIX_DIR': ('select-in-reuse-matrix','capture-select-in-reuse-matrix.py','options',(),('selected-select-in-reuse-matrix','selected-select-in-persistent-errors')),
 'SELECT_IN_CORRELATED_DIR': ('correlated-red','capture-selected-correlated-in.py','options',(),('selected-correlated-in',)),
 'SELECT_IN_CORRUPTION_DIR': ('select-in-corruption','capture-select-in-corruption.py','SELECT_IN_NATIVE_DIR',(),('selected-select-in-errors',)),
 'SELECT_IN_PERSISTENT_CORRUPTION_DIR': ('select-in-persistent-corruption','capture-select-in-persistent-corruption.py','SELECT_IN_REUSE_MATRIX_DIR',(),('selected-select-in-persistent-errors',)),
}


def selected_fixture_keys(files):
    names = {pathlib.Path(f).name for f in files}
    return [key for key, (_, _, _, _, consumers) in SELECT_FIXTURES.items()
            if any(name+'.test.mjs' in names for name in consumers)]


def select_fixture_command(key, library, work_root):
    output, script, style, flags, _ = SELECT_FIXTURES[key]
    script = 'test/conformance/'+script
    target = str(work_root/output)
    if style == 'environment':
        # These original producers both use COMMON_CHECKPOINT_OUTPUT. Give each
        # its own subprocess environment, never mutate the consumer environment.
        return ['python3', '-c',
                "import os,runpy,sys; os.environ['COMMON_CHECKPOINT_OUTPUT']=sys.argv.pop(1); script=sys.argv.pop(1); sys.argv[0]=script; runpy.run_path(script,run_name='__main__')",
                target, script, str(library)]
    if style == 'options':
        return ['python3', script, '--library', str(library), '--output', target, *flags]
    if style == 'positional':
        return ['python3', script, str(library), target]
    return ['python3', script, str(library), str(work_root/SELECT_FIXTURES[style][0]), target]


PREFIX_FIXTURES = {
    'prefix-native': ('like-prefix-native-red.test.mjs', ()),
    'prefix-branches-native': ('like-prefix-branches.test.mjs', ('--branches',)),
    'prefix-composite-native': ('like-prefix-composite.test.mjs', ('--composite',)),
}


DEFAULT_MODES = ('', '-affinity', '-branches', '-cast', '-empty', '-float', '-quoted', '-raw-token')


def prefix_selected(directory, consumer, files):
    names = {pathlib.Path(f).name for f in files}
    return consumer in names or (directory == 'prefix-composite-native' and
                                'like-prefix-composite-red.test.mjs' in names)


def setup_limit_selected(files):
    return bool(set(files) & {'test/conformance/recursive-cte-setup.test.mjs',
                              'test/parser/limit-production.test.mjs',
                              'test/conformance/limit-offset-adjudication.test.mjs'})


def prerequisite_commands(files, library, work_root):
    """Fixture producers run in dependency order, outside the source tree."""
    commands = []
    for kind in sqlf_module().selected(files):
        commands.append(['python3', 'tools/test/sqlf-native.py', kind,
                         str(library), str(work_root/('sqlf-native-'+kind))])
    if vector_selected(files):
        commands.append(['python3', 'tools/test/row-vector-native.py',
                         str(library), str(work_root/'row-vector-native')])
    if 'test/schema/index-term-semantics.test.mjs' in files:
        commands.append(['python3', '-c',
            "import os,runpy,sys; os.environ['INDEX_ORACLE']=sys.argv[1]; "
            "os.environ['INDEX_FIXTURES']=sys.argv[2]; "
            "runpy.run_path('test/schema/capture-index-terms.py',run_name='__main__')",
            str(library), str(work_root/'index-terms-native')])
    if 'test/conformance/signed-hex.test.mjs' in files:
        commands.append(['python3', '-c',
            "import json,pathlib,subprocess,sys; "
            "r=subprocess.run([sys.executable,'-I','-B','test/conformance/capture-signed-hex.py',sys.argv[1]],capture_output=True); "
            "sys.stderr.buffer.write(r.stderr); r.check_returncode(); "
            "pathlib.Path(sys.argv[2]).write_bytes(r.stdout); "
            "assert json.loads(r.stdout)==json.loads(pathlib.Path('docs/research/signed-hex-native.json').read_text()),'signed hex native golden mismatch'",
            str(library), str(work_root/'signed-hex-native.json')])
    if 'test/conformance/linked-values.test.mjs' in files:
        commands.append(['python3', '-c',
            "import json,pathlib,subprocess,sys; "
            "r=subprocess.run([sys.executable,'-I','-B','test/conformance/capture-linked-values.py',sys.argv[1]],capture_output=True); "
            "sys.stderr.buffer.write(r.stderr); r.check_returncode(); "
            "pathlib.Path(sys.argv[2]).write_bytes(r.stdout); "
            "assert json.loads(r.stdout)==json.loads(pathlib.Path('docs/research/linked-values-native.json').read_text()),'linked VALUES native golden mismatch'",
            str(library), str(work_root/'linked-values-native.json')])
    if 'test/conformance/window-ownership.test.mjs' in files:
        commands.append(['python3', 'test/conformance/window-ownership-native.py', str(library)])
    if 'test/conformance/window-call-identity.test.mjs' in files:
        commands.append(['python3', 'test/conformance/window-call-identity-native.py', str(library)])
    if setup_limit_selected(files):
        commands.append(['python3', 'tools/test/setup-limit-paired.py', str(pathlib.Path.cwd()),
                         str(library), shutil.which('node') or 'node', str(work_root/'setup-limit-paired')])
    if 'test/conformance/aggregate-module-position.test.mjs' in files:
        commands.append(['python3', 'tools/test/cf06-paired.py', str(pathlib.Path.cwd()),
                         str(library), shutil.which('node') or 'node', str(work_root/'cf06-paired')])
    if 'test/schema/wr-declaration-identity.test.mjs' in files:
        # Authenticate before the original producer can create/delete fixtures.
        commands.append(['python3', '-c',
            "import ctypes,json,pathlib,sys; d=ctypes.CDLL(sys.argv[1]); "
            "d.sqlite3_sourceid.restype=ctypes.c_char_p; d.sqlite3_libversion_number.restype=ctypes.c_int; "
            "m=json.loads(pathlib.Path('reference/sqlite/manifest.json').read_text()); "
            "assert d.sqlite3_sourceid().decode()==m['sqliteSourceId']; "
            "v=list(map(int,m['version'].split('.'))); "
            "assert d.sqlite3_libversion_number()==v[0]*1000000+v[1]*1000+v[2]", str(library)])
        commands.append(['python3', 'test/schema/capture-wr-declaration.py'])
    if 'test/conformance/run-index-planner-ts.mjs' in files:
        commands.append(['python3', 'test/conformance/index-planner-typed-native.py',
                         str(library), str(work_root/'index-planner-typed-native.json')])
    # Source-owned paired recipe regenerates all three DBs and verifies identity
    # with both sides' CURRENT inputs, then executes both suites and receipts them.
    if expression_pairs_selected(files):
        commands.append(['python3', '-c',
            "import ctypes,json,pathlib,sys; d=ctypes.CDLL(sys.argv[1]); "
            "d.sqlite3_sourceid.restype=ctypes.c_char_p; d.sqlite3_libversion.restype=ctypes.c_char_p; "
            "m=json.loads(pathlib.Path('reference/sqlite/manifest.json').read_text()); "
            "assert d.sqlite3_sourceid().decode()==m['sqliteSourceId']; "
            "assert d.sqlite3_libversion().decode()==m['version']", str(library)])
        commands.append(['python3', 'tools/oracle/capture-expression-boundaries.py',
            '--library', str(library), '--fixture-helper', str(library.parent/'sqlite-fixture'),
            '--node', shutil.which('node') or 'node',
            '--output', str(work_root/'expression-boundaries')])
        commands.append(['python3', 'tools/test/verify-expression-capture.py',
                         str(work_root/'expression-boundaries'), str(library)])
    if 'test/conformance/recursive-cte-resolution.test.mjs' in files:
        commands.append(['python3', 'tools/test/cf02/paired.py', str(pathlib.Path.cwd()),
                         str(library), shutil.which('node') or 'node', str(work_root/'cf02-paired')])
    # Original bounded CF01/CF03 witnesses. Authenticate semantic pin fields
    # before fixtures; CF03 additionally qualifies the consumed library's
    # executable/data identity and actual profile, retaining historical byte provenance.
    cf01 = any(f'test/conformance/{name}.test.mjs' in files for name in
               ('materialized-cte-linked-consumer', 'singleton-retained-demand'))
    cf03 = any(f'test/conformance/{name}.test.mjs' in files for name in
               ('compound-aggregate-destinations', 'cte-expression-compound'))
    if cf01 or cf03:
        commands.append(['python3', '-c',
            "import ctypes,json,pathlib,sys; d=ctypes.CDLL(sys.argv[1]); "
            "d.sqlite3_sourceid.restype=ctypes.c_char_p; d.sqlite3_libversion.restype=ctypes.c_char_p; "
            "m=json.loads(pathlib.Path('reference/sqlite/manifest.json').read_text()); "
            "assert d.sqlite3_sourceid().decode()==m['sqliteSourceId']; "
            "assert d.sqlite3_libversion().decode()==m['version']", str(library)])
        if cf01:
            commands.append(['python3', 'tools/test/cf01-paired.py', str(pathlib.Path.cwd()),
                             str(library), shutil.which('node') or 'node', str(work_root/'cf01-paired')])
        if cf03:
            commands.append(['python3', 'tools/test/cf03-paired.py', str(pathlib.Path.cwd()),
                             str(library), shutil.which('node') or 'node', str(work_root/'cf03-paired')])
    if 'test/conformance/materialized-cte-filter-containment.test.mjs' in files:
        commands.append(['python3', 'test/conformance/materialized-cte-filter-containment-native.py', str(library)])
    names = {pathlib.Path(f).name for f in files}
    for directory, (consumer, flags) in PREFIX_FIXTURES.items():
        if prefix_selected(directory, consumer, files):
            commands.append(['python3', 'tools/test/capture-prefix.py', '--library',
                             str(library), '--output', str(work_root/directory), *flags])
    for mode in DEFAULT_MODES:
        if f'column-default{mode}.test.mjs' in names:
            commands.append(['python3', 'tools/test/capture-default.py', '--library',
                             str(library), '--output', str(work_root/f'default{mode}-native'),
                             '--mode', 'baseline' if not mode else mode[1:]])
    if 'test/conformance/beta6-aggregate-subquery-destination.test.mjs' in files:
        target = str(work_root/'beta6-destination-native.json')
        commands.extend([
            ['python3', '-c',
             "import pathlib,subprocess,sys; "
             "r=subprocess.run([sys.executable,'tools/oracle/capture-beta6-destination.py',sys.argv[1],sys.argv[2]],capture_output=True); "
             "sys.stderr.buffer.write(r.stderr); r.check_returncode(); pathlib.Path(sys.argv[3]).write_bytes(r.stdout)",
             str(library), str(work_root/'beta6-destination-work'), target],
            ['python3', '-c',
             "import json,pathlib,sys; a=json.loads(pathlib.Path(sys.argv[1]).read_text()); "
             "b=json.loads(pathlib.Path(sys.argv[2]).read_text()); "
             "a.pop('librarySha256'); b.pop('librarySha256'); "
             "assert a==b,'beta6 destination native corpus mismatch'",
             target, 'docs/research/beta6-destination-native.json'],
        ])
    if 'test/conformance/metadata-index-production.test.mjs' in files:
        target = str(work_root/'metadata-index-native.json')
        commands.extend([
            ['python3', 'docs/research/card-e-n-pragma-red/capture-tvf-five.py',
             '--library', str(library), '--work', str(work_root/'metadata-index-work'), '--output', target],
            ['python3', '-c',
             "import json,pathlib,sys; "
             "a=json.loads(pathlib.Path(sys.argv[1]).read_text()); b=json.loads(pathlib.Path(sys.argv[2]).read_text()); "
             "[v.update(cases=[c for c in v['cases'] if c['sql'] in ('SELECT * FROM pragma_index_info(?1,?2)','SELECT * FROM pragma_index_xinfo(?1,?2)')]) for corpus in (a,b) for v in corpus['encodings']]; "
             "assert a==b,'metadata INDEX native corpus mismatch'",
             target, 'docs/research/card-e-n-pragma-red/tvf-five-native.json'],
        ])
    if 'test/conformance/joined-order-boundary.test.mjs' in files:
        # Recapture without overwriting the committed consumer corpus.
        target = str(work_root/'joined-order-boundary-native.json')
        commands.extend([
            ['python3', 'test/conformance/capture-joined-order-boundary.py',
             '--library', str(library), '--output', target],
            ['python3', '-c',
             "import json,pathlib,sys; "
             "actual=json.loads(pathlib.Path(sys.argv[1]).read_text()); "
             "expected=json.loads(pathlib.Path(sys.argv[2]).read_text()); "
             "assert actual==expected,'joined ORDER native corpus mismatch'",
             target, 'test/conformance/cases/joined-order-boundary-native.json'],
        ])
    selected_keys = selected_fixture_keys(files)
    if selected_keys:
        # Several original producers mkdir before loading SQLite. Authenticate
        # both pin fields here before any of those producers can create output.
        commands.append(['python3', '-c',
            "import ctypes,json,pathlib,sys; lib=ctypes.CDLL(sys.argv[1]); "
            "lib.sqlite3_sourceid.restype=ctypes.c_char_p; lib.sqlite3_libversion.restype=ctypes.c_char_p; "
            "pin=json.loads(pathlib.Path('reference/sqlite/manifest.json').read_text()); "
            "assert lib.sqlite3_sourceid().decode()==pin['sqliteSourceId'],lib.sqlite3_sourceid().decode(); "
            "assert lib.sqlite3_libversion().decode()==pin['version']; print(pin['sqliteSourceId'])", str(library)])
        commands.extend(select_fixture_command(key, library, work_root) for key in selected_keys)
    if 'test/conformance/covered-deferred.test.mjs' in files:
        commands.append(['python3', 'test/conformance/capture-covered-deferred.py',
                         '--library', str(library), '--output', str(work_root/'covered-deferred-native')])
    compounds = [f for f in COMPOUND_FIXTURES if f in files]
    if compounds:
        # Reject wrong identity before either producer creates output directories.
        commands.append(['python3', '-c',
            "import ctypes,json,pathlib,sys; "
            "lib=ctypes.CDLL(sys.argv[1]); lib.sqlite3_sourceid.restype=ctypes.c_char_p; "
            "actual=lib.sqlite3_sourceid().decode(); "
            "expected=json.loads(pathlib.Path('reference/sqlite/manifest.json').read_text())['sqliteSourceId']; "
            "assert actual==expected,(actual,expected); print(actual)", str(library)])
        for file in compounds:
            script, output, _ = COMPOUND_FIXTURES[file]
            commands.append(['python3', script, str(pathlib.Path.cwd()), str(work_root/output), str(library)])
    selected = [f for f in DATE_FIXTURES if f in files]
    if selected:
        # Older diagnostic producers print identity but do not assert it.
        # Reject a wrong native library before creating any fixture.
        commands.append(['python3', '-c',
            "import ctypes,json,pathlib,sys; "
            "lib=ctypes.CDLL(sys.argv[1]); lib.sqlite3_sourceid.restype=ctypes.c_char_p; "
            "actual=lib.sqlite3_sourceid().decode(); "
            "expected=json.loads(pathlib.Path('reference/sqlite/manifest.json').read_text())['sqliteSourceId']; "
            "assert actual==expected,(actual,expected); "
            "pathlib.Path(sys.argv[2]).mkdir(parents=True,exist_ok=True); print(actual)",
            str(library), str(work_root/'date-native')])
        for file in selected:
            script, output = DATE_FIXTURES[file]
            commands.append(['python3', script, str(library), str(work_root/'date-native'/output)])
    names = {pathlib.Path(f).name for f in files}
    if names & {'where-operand-admission-public.test.mjs', 'where-order-consumption-public.test.mjs', 'skipscan-seek-consumer.test.mjs'}:
        for script, output in [('operand-admission', 'r1-native'), ('order-consumption', 'r2-native')]:
            commands.append(['python3', f'test/conformance/capture-where-{script}.py', '--library', str(library), '--output-dir', str(work_root/output)])
    if any(name.startswith('skipscan-') and name.endswith('.test.mjs') for name in names):
        root = work_root/'skipscan-native'
        base = 'docs/research/card-s-g/'
        commands.extend([
            ['python3', base+'capture.py', '--library', str(library), '--output-dir', str(root), '--fixture-dir', 'fixtures'],
            ['python3', base+'capture-primitive-companions.py', '--library', str(library), '--output-dir', str(root/'primitive-companions')],
            ['python3', base+'capture-order-companions.py', '--library', str(library), '--output', str(root/'order-native.json'), '--primitive-root', str(root/'primitive-companions')],
            ['python3', base+'capture-stat1-companions.py', '--library', str(library), '--output-dir', str(root/'stat1-companions'), '--primitive-root', str(root/'primitive-companions')],
            ['python3', base+'capture-corruption-companions.py', '--library', str(library), '--output-dir', str(root/'corruption-companions'), '--primitive-root', str(root/'primitive-companions')],
            ['python3', base+'capture-wr-layout.py', '--library', str(library), '--output-dir', str(root)],
        ])
    return commands


def source_inventory(files):
    """Hash working source, including nonignored untracked dependencies.

    Re-scan membership at completion. Bytecode caches are runtime state, not
    source; preserve them without enrolling them as executable input bytes.
    """
    require_source_root()
    paths = subprocess.check_output([
        'git', 'ls-files', '--cached', '--others', '--exclude-standard', '-z'
    ]).decode().split('\0')
    paths += list(files) + ['tools/test/integration.py',
                           'tools/test/capture-prefix.py',
                           'tools/test/capture-default.py',
                           'test/conformance/close-test-server.mjs']
    return {f: hashlib.sha256(pathlib.Path(f).read_bytes()).hexdigest()
            for f in sorted(set(paths))
            if f and '__pycache__' not in pathlib.Path(f).parts
            and pathlib.Path(f).suffix not in ('.pyc', '.pyo')
            and pathlib.Path(f).is_file()}


def require_source_root():
    """Reject exports discovering an ancestor repository as source identity."""
    root = pathlib.Path.cwd().resolve()
    top = pathlib.Path(subprocess.check_output(
        ['git', 'rev-parse', '--show-toplevel'], text=True).strip()).resolve()
    if top != root or pathlib.Path(__file__).resolve() != root/'tools/test/integration.py':
        raise SystemExit('integration requires its own Git source root (no ancestor discovery)')


def vector_selected(files):
    return any(f.startswith('test/conformance/row-vector/') for f in files)


def generated_inventory(files, work_root, require_captures=False):
    """Re-scan owned fixture roots, never unrelated work logs/tooling.

    Single-file captures own only their named file. Initial mandatory captures
    still fail if missing; final absence is represented as membership drift.
    """
    names = {pathlib.Path(f).name for f in files}
    directories = ['wr-declaration-native', 'r1-native', 'r2-native', 'skipscan-native', 'date-native',
                   'multi-output-native', 'wide-compound-native', 'covered-deferred-native']
    if any(f'test/conformance/{name}.test.mjs' in files for name in
           ('materialized-cte-linked-consumer', 'singleton-retained-demand')):
        directories.append('cf01-paired')
        for name in ('native.json', 'public.json'):
            path = work_root/'cf01-paired'/name
            if require_captures or path.is_file():
                path.read_bytes()
    if any(f'test/conformance/{name}.test.mjs' in files for name in
           ('compound-aggregate-destinations', 'cte-expression-compound')):
        directories.append('cf03-paired')
        for name in ('native.json', 'public.json', 'receipt.json'):
            path = work_root/'cf03-paired'/name
            if require_captures or path.is_file():
                path.read_bytes()
    if setup_limit_selected(files):
        directories.append('setup-limit-paired')
        for name in ('native.json', 'public.json', 'receipt.json'):
            path = work_root/'setup-limit-paired'/name
            if require_captures or path.is_file():
                path.read_bytes()
    if 'test/conformance/recursive-cte-resolution.test.mjs' in files:
        directories.append('cf02-paired')
        for name in ('native.json', 'public.json'):
            path = work_root/'cf02-paired'/name
            if require_captures or path.is_file():
                # Mandatory before consumers, and included in final drift scan.
                path.read_bytes()
    if 'test/conformance/aggregate-module-position.test.mjs' in files:
        directories.append('cf06-paired')
        for name in ('native.json', 'public.json', 'receipt.json'):
            path = work_root/'cf06-paired'/name
            if require_captures or path.is_file():
                path.read_bytes()
    if expression_pairs_selected(files):
        directories.append('expression-boundaries')
    if 'test/schema/index-term-semantics.test.mjs' in files:
        directories.append('index-terms-native')
        if require_captures:
            (work_root/'index-terms-native/native.json').read_bytes()
    directories += [SELECT_FIXTURES[key][0] for key in selected_fixture_keys(files)]
    directories += [directory for directory, (consumer, _) in PREFIX_FIXTURES.items()
                    if prefix_selected(directory, consumer, files)]
    directories += [f'default{mode}-native' for mode in DEFAULT_MODES
                    if f'column-default{mode}.test.mjs' in names]
    paths = {path for directory in directories
             for path in (work_root/directory).rglob('*') if path.is_file()}
    sqlf = sqlf_module()
    for kind in sqlf.selected(files):
        for name in sqlf.outputs(kind):
            path = work_root/('sqlf-native-'+kind)/name
            if require_captures or path.is_file():
                paths.add(path)
                path.read_bytes()
    if vector_selected(files):
        # Exact mandatory outputs, not an optional directory glob. Final absence
        # remains observable drift; initial absence prevents consumer execution.
        import importlib.util
        spec = importlib.util.spec_from_file_location('vector_native', 'tools/test/row-vector-native.py')
        vector = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(vector)
        for name in vector.OUTPUTS:
            path = work_root/'row-vector-native'/name
            if require_captures or path.is_file():
                paths.add(path)
    for consumer, capture in (
        ('signed-hex', 'signed-hex-native.json'),
        ('linked-values', 'linked-values-native.json'),
        ('joined-order-boundary', 'joined-order-boundary-native.json'),
        ('beta6-aggregate-subquery-destination', 'beta6-destination-native.json'),
        ('metadata-index-production', 'metadata-index-native.json'),
    ):
        if f'test/conformance/{consumer}.test.mjs' in files:
            path = work_root/capture
            if require_captures or path.is_file():
                paths.add(path)
    if expression_pairs_selected(files):
        path = work_root/'expression-boundaries/receipt.json'
        if require_captures or path.is_file():
            paths.add(path)
    if 'test/schema/wr-declaration-identity.test.mjs' in files:
        path = work_root/'wr-declaration-native/native.json'
        if require_captures or path.is_file():
            paths.add(path)
    if 'test/conformance/run-index-planner-ts.mjs' in files:
        path = work_root/'index-planner-typed-native.json'
        if require_captures or path.is_file():
            paths.add(path)
    return {str(path.relative_to(work_root)): hashlib.sha256(path.read_bytes()).hexdigest()
            for path in sorted(paths)}


def discover_files(root):
    return sorted({str(f.relative_to(root)) for pattern in (
        'test/conformance/*.test.mjs', 'test/conformance/row-vector/*.test.mjs',
        'test/conformance/run-*-ts.mjs',
        'test/storage/*.test.mjs', 'test/parser/*.test.mjs',
        'test/schema/*.test.mjs') for f in root.glob(pattern)})


def test_command(file, work_root=None, file_seconds=100):
    if file in DATE_FIXTURES:
        if work_root is None:
            raise ValueError('date fixture command requires a planned work root')
        return ['node', '--experimental-strip-types', file,
                str(work_root/'date-native'/DATE_FIXTURES[file][1])]
    # This script requires a positional fixture, unlike node:test suites.
    if file == 'test/conformance/run-audit-chinook-b1-b5-ts.mjs':
        return ['node', '--experimental-strip-types', file, 'examples/browser/chinook.sqlite']
    return ['node', '--experimental-strip-types', '--test',
            f'--test-timeout={file_seconds * 1000}', file]


def component(command, log, seconds, env):
    start = time.monotonic()
    with log.open('wb') as out:
        proc = subprocess.Popen(command, stdout=out, stderr=subprocess.STDOUT,
                                env=env, start_new_session=True)
        timeout = False
        try:
            code = proc.wait(timeout=seconds)
        except subprocess.TimeoutExpired:
            timeout = True
            os.killpg(proc.pid, signal.SIGTERM)
            try:
                code = proc.wait(timeout=3)
            except subprocess.TimeoutExpired:
                os.killpg(proc.pid, signal.SIGKILL)
                code = proc.wait()
            finally:
                # The leader may exit on TERM while its workers ignore it.
                # Waiting for the leader alone does not contain that session.
                # Always finish timeout containment of the original process group;
                # keep the leader's actual exit and timeout classification.
                try:
                    os.killpg(proc.pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass
    return dict(command=command, exit=code, classification='timeout' if timeout else
                'completed' if code == 0 else 'fail', seconds=round(time.monotonic()-start, 3),
                log=str(log), log_sha256=hashlib.sha256(log.read_bytes()).hexdigest())


CHINOOK_CTE = pathlib.Path('test/conformance/cte-chinook-lead.test.mjs')


def chinook_selected(files):
    target = CHINOOK_CTE.resolve()
    return any(pathlib.Path(file).resolve() == target for file in files)


def chinook_artifact_hash(path):
    try:
        return hashlib.sha256(pathlib.Path(path).read_bytes()).hexdigest()
    except OSError:
        return None


def chinook_qualified_inputs(log):
    # Expected digests come from the successful qualifier, not the receipt.
    q = json.loads(log.read_text().splitlines()[-1])
    if q['status'] != 'qualified-new-development-artifact':
        raise ValueError('Chinook qualifier did not publish a qualified artifact')
    inputs = {q['receipt']: q['receiptSha256'], q['library']['path']: q['library']['sha256']}
    if len(inputs) != 2 or any(not digest or chinook_artifact_hash(path) != digest
                               for path, digest in inputs.items()):
        raise ValueError('Chinook qualified artifact digest mismatch before launch')
    return inputs, dict(CHINOOK_ORACLE_RECEIPT=q['receipt'],
                        CHINOOK_ORACLE_RECEIPT_SHA256=q['receiptSha256'],
                        CHINOOK_ORACLE_LIBRARY_SHA256=q['library']['sha256'])


def run_batches(files, work, work_root, env, file_seconds, batch_size,
                batch_seconds, report, save):
    """Serial ordered batches; each has an independent safety ceiling.

    A ceiling stops that batch, records its unrun tail, and permits the next
    batch. Fixtures and frozen input identity belong to the whole invocation.
    """
    report['batches'] = []
    report['not_run'] = []
    for start in range(0, len(files), batch_size):
        selected = files[start:start + batch_size]
        began = time.monotonic()
        batch = dict(files=selected, results=[], not_run=[], classification='completed')
        report['batches'].append(batch)
        for offset, file in enumerate(selected):
            remaining = batch_seconds - (time.monotonic() - began)
            if remaining <= 0:
                batch['classification'] = 'timeout'
                batch['not_run'] = selected[offset:]
                report['not_run'].extend(batch['not_run'])
                break
            result = component(test_command(file, work_root, file_seconds),
                               work/f'{start + offset:03d}.log',
                               min(file_seconds, remaining), env)
            result['file'] = file
            result['timeout_scope'] = ('batch' if remaining < file_seconds else 'file') if result['classification'] == 'timeout' else None
            batch['results'].append(result)
            report['results'].append(result)
            if result['classification'] != 'completed':
                batch['classification'] = 'fail'
            if result['timeout_scope'] == 'batch':
                batch['classification'] = 'timeout'
                batch['not_run'] = selected[offset + 1:]
                report['not_run'].extend(batch['not_run'])
                save()
                print(result['classification'], result['exit'], file, flush=True)
                break
            save()
            print(result['classification'], result['exit'], file, flush=True)
        batch['seconds'] = round(time.monotonic() - began, 3)
        save()


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('files', nargs='*')
    p.add_argument('--jobs', type=int, default=1, help='must be 1: batches execute serially')
    p.add_argument('--batch-size', type=int, default=80, help='maximum files per serial batch (default: 80)')
    p.add_argument('--batch-seconds', type=int, default=600, help='independent per-batch safety ceiling (default: 600)')
    p.add_argument('--watchdog-seconds', type=int, default=100, help='positive per-file watchdog (default: 100)')
    p.add_argument('--oracle-library', type=pathlib.Path, help='existing dev oracle; capture producers verify the pinned source identity')
    args = p.parse_args()
    if args.watchdog_seconds < 1:
        p.error('--watchdog-seconds must be positive')
    if args.jobs != 1:
        p.error('--jobs must be 1 for serial batches')
    if args.batch_size < 1 or args.batch_size > 80:
        p.error('--batch-size must be between 1 and 80')
    if args.batch_seconds < 1:
        p.error('--batch-seconds must be positive')
    require_source_root()
    work = pathlib.Path(os.environ['SAIVAGE_CARD_WORK_ROOT']) / 'integration-run'
    work.mkdir(parents=True, exist_ok=True)
    root = pathlib.Path.cwd()
    files = args.files or discover_files(root)
    if not files:
        raise SystemExit('empty inventory')
    env = dict(os.environ, CHINOOK_DB='examples/browser/chinook.sqlite',
               JSQLITE_CHINOOK='examples/browser/chinook.sqlite')
    def git(*args):
        return subprocess.check_output(['git', *args])
    hashes = source_inventory(files)
    report = dict(head=git('rev-parse', 'HEAD').decode().strip(),
                  status=git('status', '--porcelain').decode(),
                  index_sha256=hashlib.sha256(git('ls-files', '--stage', '-z')).hexdigest(),
                  inputs=hashes, files=files, node=subprocess.check_output(['node','--version'],text=True).strip(),
                  watchdog_seconds=args.watchdog_seconds, concurrency=args.jobs,
                  batch_size=args.batch_size, batch_seconds=args.batch_seconds,
                  prerequisites=[], results=[])
    def save():
        (work/'manifest.json').write_text(json.dumps(report, indent=2)+'\n')
    save()
    sqlf = sqlf_module()
    sqlf_kinds = sqlf.selected(files)
    try:
        report['sqlf_original_inputs'] = {kind: sqlf.qualified_fixtures(kind) for kind in sqlf_kinds}
    except (OSError, KeyError, AssertionError) as error:
        report['sqlf_fixture_error'] = str(error)
        report['not_run'] = files
        save()
        return 1
    work_root = pathlib.Path(os.environ['SAIVAGE_CARD_WORK_ROOT']).resolve()
    library = args.oracle_library.resolve() if args.oracle_library else work_root/'oracle-build/build/libsqlite3-oracle.so'
    commands = prerequisite_commands(files, library, work_root)
    nested_distinct_offset_selected = 'test/conformance/nested-distinct-offset.test.mjs' in files
    if nested_distinct_offset_selected:
        env['SQLF_NATIVE_LIBRARY'] = str(library)
    if 'test/conformance/covered-deferred.test.mjs' in files:
        # Fresh planned output wins over any ambient capture from another run.
        env['COVERED_DEFERRED_DIR'] = str(work_root/'covered-deferred-native')
    for file, (_, output, variable) in COMPOUND_FIXTURES.items():
        if file in files:
            # Planned fresh outputs override ambient roots, never a fallback.
            env[variable] = str(work_root/output)
    # Fixture variables are invocation-owned, not ambient fallback inputs.
    env = {k:v for k,v in env.items() if k not in SELECT_FIXTURES}
    for key in selected_fixture_keys(files):
        env[key] = str(work_root/SELECT_FIXTURES[key][0])
    # Fresh typed oracle must override an ambient retained/foreign capture.
    env.pop('WR_ORACLE', None)
    env.pop('WR_FIXTURES', None)
    if 'test/schema/wr-declaration-identity.test.mjs' in files:
        env['WR_ORACLE'] = str(library)
        env['WR_FIXTURES'] = str(work_root/'wr-declaration-native')
    env.pop('INDEX_FIXTURES', None)
    if 'test/schema/index-term-semantics.test.mjs' in files:
        env['INDEX_FIXTURES'] = str(work_root/'index-terms-native')
    env.pop('INDEX_PLANNER_TYPED_NATIVE', None)
    if 'test/conformance/run-index-planner-ts.mjs' in files:
        env['INDEX_PLANNER_TYPED_NATIVE'] = str(work_root/'index-planner-typed-native.json')
    if commands or nested_distinct_offset_selected:
        if args.oracle_library:
            report['oracle_library'] = dict(path=str(library), sha256=hashlib.sha256(library.read_bytes()).hexdigest() if library.is_file() else None)
        else:
            commands.insert(0, ['sh', 'tools/oracle/build.sh'])
        # Producer outputs are evidence: use a fresh purpose work root on rerun.
        # WR producer deliberately refuses to overwrite old fixtures.
        if any(pathlib.Path(f).name.startswith('skipscan-') for f in files):
            env['SKIPSCAN_NATIVE_ROOT'] = str(work_root/'skipscan-native')
        report['fixture_environment'] = {k:env[k] for k in ('SAIVAGE_CARD_WORK_ROOT','SKIPSCAN_NATIVE_ROOT','CHINOOK_DB','JSQLITE_CHINOOK','MULTI_OUTPUT_FIXTURES','WIDE_COMPOUND_FIXTURES','COVERED_DEFERRED_DIR','WR_ORACLE','WR_FIXTURES','INDEX_FIXTURES','INDEX_PLANNER_TYPED_NATIVE','SQLF0003_CORPUS', *SELECT_FIXTURES) if k in env}
        if nested_distinct_offset_selected:
            report['fixture_environment']['SQLF_NATIVE_LIBRARY'] = str(library)
        for i, command in enumerate(commands):
            result = component(command, work/f'prerequisite-{i}.log', 180, env)
            report['prerequisites'].append(result); save()
            if result['classification'] != 'completed':
                report['not_run'] = files; save(); return 1
        try:
            assert {kind: sqlf.qualified_fixtures(kind) for kind in sqlf_kinds} == report['sqlf_original_inputs']
            report['generated_inputs'] = generated_inventory(files, work_root, require_captures=True)
        except FileNotFoundError as error:
            print(str(error), file=sys.stderr)
            report['missing_generated_input'] = str(error.filename)
            report['not_run'] = files
            save()
            return 1
        except (AssertionError, KeyError, OSError) as error:
            report['sqlf_fixture_error'] = str(error)
            report['not_run'] = files
            save()
            return 1
        save()
    # Emit once sequentially before concurrent demo units launch a browser.
    # Direct units use the same owner; installed-demo roots are never rebuilt.
    if any(f in ('test/demo/entry.test.mjs', 'test/demo/browser.test.mjs') for f in files):
        result = component(['node', 'test/demo/prerequisite.mjs'], work/'demo-prerequisite.log', args.watchdog_seconds, env)
        report['prerequisites'].append(result); save()
        if result['classification'] != 'completed':
            report['not_run'] = files; save(); return 1
    if chinook_selected(files):
        # Independent of the legacy capture library and of the Node watchdog.
        try:
            chinook_work = pathlib.Path(tempfile.mkdtemp(prefix='chinook-', dir=work.resolve()))
            log = chinook_work/'qualification.log'
            build_tmp = chinook_work
            if build_tmp.is_relative_to(root.resolve()):
                build_tmp = pathlib.Path(tempfile.mkdtemp(prefix='jsqlite-chinook-build-', dir='/tmp'))
            result = component(['python3', '-I', 'tools/oracle/qualify-shared.py'],
                               log, 420, dict(env, TMPDIR=str(build_tmp)))
            report['prerequisites'].append(result)
            if result['classification'] != 'completed':
                report['not_run'] = files; save(); return 1
            inputs, fixture_env = chinook_qualified_inputs(log)
        except (OSError, IndexError, KeyError, TypeError, ValueError) as error:
            report['chinook_prerequisite_error'] = str(error)
            report['not_run'] = files; save(); return 1
        report['chinook_qualified_inputs'] = inputs
        native_report = chinook_work/'native.json'
        fixture_env['CHINOOK_FIXTURE_REPORT'] = str(native_report)
        env.update(fixture_env)
        report.setdefault('fixture_environment', {}).update(
            fixture_env, CHINOOK_DB=env['CHINOOK_DB'], JSQLITE_CHINOOK=env['JSQLITE_CHINOOK'])
        save()
    run_batches(files, work, work_root, env, args.watchdog_seconds,
                args.batch_size, args.batch_seconds, report, save)
    final_hashes = source_inventory(files)
    report['input_drift'] = sorted(f for f in hashes.keys() | final_hashes.keys()
                                   if hashes.get(f) != final_hashes.get(f))
    if 'chinook_qualified_inputs' in report:
        report['input_drift'].extend(path for path, digest in inputs.items()
                                     if chinook_artifact_hash(path) != digest)
        digest = chinook_artifact_hash(native_report)
        if digest is not None:
            report['chinook_fixture_report'] = dict(path=str(native_report), sha256=digest)
        elif any(r['classification'] == 'completed' and chinook_selected([r['file']])
                 for r in report['results']):
            report['missing_chinook_fixture_report'] = str(native_report)
    # Generated paths are relative to the invocation work root, unlike source
    # inputs. Preserve actual component results; drift fails the aggregate.
    if 'generated_inputs' in report:
        original = report['generated_inputs']
        final = generated_inventory(files, work_root)
        report['input_drift'].extend(
            str(work_root/f) for f in sorted(original.keys() | final.keys())
            if original.get(f) != final.get(f))
    for kind, original in report['sqlf_original_inputs'].items():
        try:
            final = sqlf.inventory(kind)
        except OSError:
            final = {}
        report['input_drift'].extend(path for path in sorted(original.keys() | final.keys())
                                     if original.get(path) != final.get(path))
    save()
    return int(bool(report['input_drift']) or bool(report['not_run']) or
               'missing_chinook_fixture_report' in report or
               any(r['classification']!='completed' for r in report['results']))

if __name__ == '__main__':
    raise SystemExit(main())
