import importlib.util
import json
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('backup', Path(__file__).resolve().parents[1] / 'backup_ec2.py')
b = importlib.util.module_from_spec(spec)
spec.loader.exec_module(b)


class BackupSafety(unittest.TestCase):
    def test_retention_keeps_unuploaded_manual_and_symlink_files(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            for n in range(5):
                p = root / f'capstone-20261029T00000{n}Z-12345678.tar.gz'
                p.write_bytes(b'backup')
                if n < 4:
                    p.with_suffix('.gz.uploaded').write_text('ok')
            manual = root / 'manual.tar.gz'
            manual.write_bytes(b'manual')
            link = root / 'capstone-20261028T000000Z-12345678.tar.gz'
            link.symlink_to(manual)
            link.with_suffix('.gz.uploaded').write_text('ok')
            b.prune(root, 2)
            self.assertTrue(manual.exists())
            self.assertTrue(link.is_symlink())
            self.assertFalse((root / 'capstone-20261029T000000Z-12345678.tar.gz').exists())
            for n in (2, 3, 4):
                self.assertTrue((root / f'capstone-20261029T00000{n}Z-12345678.tar.gz').exists())

    def test_remote_size_mismatch_fails_without_deleting_local(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / 'backup.tar.gz'
            p.write_bytes(b'backup')
            with patch.object(b, 'run', return_value=subprocess.CompletedProcess([], 0, '{"ContentLength": 0}')):
                with self.assertRaises(RuntimeError):
                    b.upload(p, 'bucket', 'prefix')
            self.assertTrue(p.exists())

    def test_upload_failure_does_not_prune_and_keeps_archive(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            uploads = root / 'uploads'; uploads.mkdir()
            private = root / 'private'; private.mkdir()
            backups = root / 'backups'
            def fake_run(args, **kwargs):
                if args[:2] == ['tar', '-czf']:
                    Path(args[2]).write_bytes(b'archive')
                return subprocess.CompletedProcess(args, 0)
            env = {'BACKUP_BUCKET': 'example-bucket', 'BACKUP_DIR': str(backups),
                   'UPLOADS_PATH': str(uploads), 'PRIVATE_PATH': str(private), 'BACKUP_MIN_FREE_MB': '0'}
            with patch.dict(b.os.environ, env), patch.object(b, 'run', side_effect=fake_run), \
                 patch.object(b, 'upload', side_effect=RuntimeError('failed')), patch.object(b, 'prune') as prune:
                with self.assertRaises(RuntimeError): b.backup()
                prune.assert_not_called()
            self.assertEqual(len(list(backups.glob('*.tar.gz'))), 1)
            self.assertEqual(list(backups.glob('*.uploaded')), [])

    def test_success_requires_size_and_digest(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / 'backup.tar.gz'; p.write_bytes(b'backup')
            digest = b.hashlib.sha256(b'backup').hexdigest()
            result = subprocess.CompletedProcess([], 0, json.dumps({'ContentLength': 6, 'Metadata': {'sha256': digest}}))
            with patch.object(b, 'run', return_value=result) as run:
                self.assertEqual(b.upload(p, 'example-bucket', 'prefix'), digest)
                self.assertIn('AES256', run.call_args_list[0].args[0])
                self.assertIn('--checksum-algorithm', run.call_args_list[0].args[0])


if __name__ == '__main__':
    unittest.main()
