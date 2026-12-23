"""Standard library checks, no model import or network."""
import hashlib
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch
import uuid
import zipfile

sys.path.insert(0, str(Path(__file__).resolve().parents[1]/'model'))
from safe_io import ROOT, configuration, inspect_input, job_path, safe_name
from run_model import package


class Adapter(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name).resolve()
        self.job = self.root/'runs'/str(uuid.uuid4())
        self.job.mkdir(parents=True)

    def test_baseline(self):
        data = (ROOT/'model/style_weaver.py').read_bytes().replace(b'\r\n', b'\n')
        self.assertEqual(hashlib.sha256(data).hexdigest(),
                         'bba9e7dc2f11be2cc2fb219a9fa93d688f6f4adb09762a40c849c3096a210137')

    def test_output(self):
        self.assertEqual(job_path(self.job, self.root), self.job)
        for invalid in (self.root, self.root/'..'/self.job.name, self.root/'runs'/'bad'):
            with self.assertRaises(ValueError):
                job_path(invalid, self.root)
        (self.job/'results').mkdir()
        with self.assertRaises(ValueError):
            job_path(self.job, self.root)

    def test_config(self):
        for key, value in [('TARGET_SIZE','1'),('TARGET_SIZE','bad'),('USE_SOCIAL','yes'),
                           ('CATALOGUE_ZIP',str(self.root/'missing.zip'))]:
            with patch.dict(os.environ, {'SW_'+key:value}, clear=True), self.assertRaises(ValueError):
                configuration()

    def test_bootstrap_preflight(self):
        with patch.dict(os.environ, {'SW_USE_SOCIAL':'false'}, clear=True), \
                patch('safe_io.input_path', return_value=self.root/'missing.zip'), \
                patch('safe_io.importlib.util.find_spec', return_value=True), \
                patch('safe_io.importlib.metadata.version', return_value='3.0.1'):
            status, *_ = configuration()
            self.assertFalse(status['ready'])
            self.assertIn('pandas==2.3.3', status['missing'][0])
            self.assertIn('SW_ALLOW_DOWNLOADS', status['error'])

    def test_archive(self):
        for name in ('../escape','a/../../b','c:/test','con.txt','/root','a\\b','folder/./file'):
            with self.assertRaises(ValueError):
                safe_name(name)
        path = self.root/'input.zip'
        with zipfile.ZipFile(path,'w') as z:
            z.writestr('posts.csv','id,image_path,timestamp,caption,hashtags\n')
            z.writestr('a/b.png',b'')
        self.assertFalse(inspect_input(path, social=True))
        with patch.dict(os.environ,{'SW_MAX_ARCHIVE_ENTRIES':'1'}), self.assertRaises(ValueError):
            inspect_input(path, social=True)
        with zipfile.ZipFile(path,'a') as z:
            z.writestr('A/B.png',b'')
        with self.assertRaises(ValueError):
            inspect_input(path, social=True)

    def test_package(self):
        folder = self.job/'results'
        folder.mkdir()
        for name in ('model.pkl','dashboard.html','secret.env','raw.jpg','clip_features.npy'):
            (folder/name).write_bytes(b'excluded')
        (folder/'compute_report.csv').write_text('mode\ncatalogue')
        (folder/'predicted_palette.csv').write_text('colour\nBlue')
        package(self.job, {'synthetic_test_data':True})
        with zipfile.ZipFile(self.job/'Style_Weaver_Results.zip') as z:
            self.assertEqual(set(z.namelist()), {'compute_report.csv','predicted_palette.csv','manifest.json'})
            manifest = json.loads(z.read('manifest.json'))
            self.assertTrue(manifest['synthetic_test_data'])
            self.assertEqual(len(manifest['report_hashes']),2)


if __name__ == '__main__':
    unittest.main()
