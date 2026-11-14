"""Finite membership/hash controls for the authenticated projection boundary."""
import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location('bridge', Path(__file__).with_name('verify-baseline.py'))
bridge = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bridge)


class ProjectionTests(unittest.TestCase):
    def setUp(self):
        self.archive = {f'shared/{i}': ('100644', 1, 'hash') for i in range(2825)}
        self.base = dict(self.archive)
        self.base['a15-red.mjs'] = ('100644', 1103, bridge.HARNESS_SHA)
        self.archive.update({f'reference/{i}': ('100644', 1, 'hash') for i in range(2209)})
        self.archive.update({f'evidence/{i}.log': ('100644', 1, 'hash') for i in range(551)})

    def test_exact_projection(self):
        self.assertEqual(len(bridge.compare_projection(self.archive, self.base)), 2760)

    def test_shared_hash_or_mode_drift(self):
        for value in [('100644', 1, 'wrong'), ('100755', 1, 'hash')]:
            self.base['shared/0'] = value
            with self.assertRaisesRegex(ValueError, 'shared preimage drift'):
                bridge.compare_projection(self.archive, self.base)

    def test_missing_or_extra_member(self):
        del self.archive['shared/0']
        with self.assertRaisesRegex(ValueError, 'shared membership drift'):
            bridge.compare_projection(self.archive, self.base)

    def test_harness_drift(self):
        self.base['a15-red.mjs'] = ('100644', 1103, 'wrong')
        with self.assertRaisesRegex(ValueError, 'harness drift'):
            bridge.compare_projection(self.archive, self.base)

    def test_omission_not_in_declared_categories(self):
        self.archive['unexpected.ts'] = self.archive.pop('evidence/0.log')
        with self.assertRaisesRegex(ValueError, 'archive-only projection drift'):
            bridge.compare_projection(self.archive, self.base)


if __name__ == '__main__':
    unittest.main()
