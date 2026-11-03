import copy
import importlib.util
import io
import json
from pathlib import Path
import subprocess
import tarfile
import tempfile
import unittest
from contextlib import ExitStack
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('deployment', Path(__file__).resolve().parents[1] / 'deploy_ec2.py')
d = importlib.util.module_from_spec(spec)
spec.loader.exec_module(d)
SHA = 'a' * 40


def manifest():
    return {'commit': SHA, 'release': SHA + '-123-1', 'archive_sha256': 'b' * 64,
            'images': {name: {'tag': 'moyeoyong-' + name + ':' + SHA, 'id': 'sha256:' + 'c' * 64}
                       for name in ('backend', 'frontend')}}


def container(role='resident_app'):
    return {'Id': 'old-id', 'Image': 'sha256:' + 'c' * 64,
            'HostConfig': {'PortBindings': {}, 'RestartPolicy': {}, 'LogConfig': {}},
            'Config': {'Env': ['DATABASE_URL=postgresql://' + role + ':fixture@db/ourtown',
            'APP_ENV=production', 'DB_AUTO_CREATE=0', 'FRONTEND_URL=https://web.example.test',
            'BACKEND_PUBLIC_URL=https://api.example.test']}, 'Mounts': []}


class DeploymentSafety(unittest.TestCase):
    def test_classic_image_id_and_revision_are_verified(self):
        image = manifest()['images']['backend']
        actual = {'Id': image['id'], 'Config': {'Labels': {'org.opencontainers.image.revision': SHA}}}
        with patch.object(d, 'inspect', return_value=actual):
            self.assertEqual(d.verified_image_id(image, SHA, None), image['id'])
            actual['Config']['Labels'] = {}
            with self.assertRaises(ValueError): d.verified_image_id(image, SHA, None)

    def test_containerd_manifest_digest_is_linked_to_the_tested_config_digest(self):
        image = manifest()['images']['backend']
        payload = json.dumps({'schemaVersion': 2, 'mediaType': 'application/vnd.oci.image.manifest.v1+json',
                              'config': {'digest': image['id']}}).encode()
        loaded_id = 'sha256:' + d.hashlib.sha256(payload).hexdigest()
        actual = {'Id': loaded_id, 'Config': {'Labels': {'org.opencontainers.image.revision': SHA}}}
        with tempfile.TemporaryDirectory() as root, patch.object(d, 'inspect', return_value=actual):
            path = Path(root) / 'images.tar.gz'
            with tarfile.open(path, 'w:gz') as saved:
                member = tarfile.TarInfo('blobs/sha256/' + loaded_id[7:]); member.size = len(payload)
                saved.addfile(member, io.BytesIO(payload))
            self.assertNotEqual(loaded_id, image['id'])
            self.assertEqual(d.verified_image_id(image, SHA, path), loaded_id)
            self.assertEqual(image['id'], manifest()['images']['backend']['id'])

    def test_containerd_rejects_unrelated_tampered_missing_or_symlink_manifests(self):
        image = manifest()['images']['backend']
        for case in ('unrelated-config', 'tampered', 'missing', 'symlink', 'index', 'wrong-revision'):
            with self.subTest(case=case), tempfile.TemporaryDirectory() as root:
                payload = json.dumps({'schemaVersion': 2,
                                      'mediaType': 'application/vnd.oci.image.index.v1+json' if case == 'index'
                                      else 'application/vnd.oci.image.manifest.v1+json',
                                      'config': {'digest': 'sha256:' + 'd' * 64 if case == 'unrelated-config' else image['id']}}).encode()
                loaded_id = 'sha256:' + d.hashlib.sha256(payload).hexdigest()
                actual = {'Id': loaded_id, 'Config': {'Labels': {'org.opencontainers.image.revision':
                                                               'd' * 40 if case == 'wrong-revision' else SHA}}}
                path = Path(root) / 'images.tar.gz'
                with tarfile.open(path, 'w:gz') as saved:
                    if case != 'missing':
                        data = payload + b' ' if case == 'tampered' else payload
                        member = tarfile.TarInfo('blobs/sha256/' + loaded_id[7:]); member.size = len(data)
                        if case == 'symlink': member.type = tarfile.SYMTYPE; member.linkname = '/etc/passwd'; member.size = 0
                        saved.addfile(member, io.BytesIO(data))
                with patch.object(d, 'inspect', return_value=actual), self.assertRaises(ValueError):
                    d.verified_image_id(image, SHA, path)

    def test_deploy_failures_restore_apps_and_only_success_changes_current_pointer(self):
        for failing_step in ('storage', 'backup', 'migrate', 'ready', 'environment', None):
            with self.subTest(step=failing_step), tempfile.TemporaryDirectory() as root, ExitStack() as stack:
                root = Path(root); incoming_root = root / 'incoming'; incoming_root.mkdir()
                previous = root / 'previous'; previous.mkdir()
                current = root / 'current'; current.symlink_to(previous, target_is_directory=True)
                config = {'services': {name: {'container_name': name, 'image': 'old'} for name in d.APPS}}
                (previous / 'compose.runtime.json').write_text(json.dumps(config))
                data = manifest(); incoming = incoming_root / data['release']; incoming.mkdir()
                (incoming / 'images.tar.gz').write_bytes(b'fixture archive')
                data['archive_sha256'] = d.digest(incoming / 'images.tar.gz')
                (incoming / 'manifest.json').write_text(json.dumps(data))
                old = {name: container() for name in d.APPS}
                stack.enter_context(patch.object(d, 'CURRENT', current))
                stack.enter_context(patch.object(d, 'INCOMING', incoming_root))
                stack.enter_context(patch.object(d, 'RELEASES', root / 'releases'))
                stack.enter_context(patch.object(d, 'preflight', return_value=(old, {'db': 'db-id', 'moyeoyong-proxy': 'proxy-id'})))
                started = False
                def inspection(name):
                    if name in old:
                        if not started: return old[name]
                        current_container = copy.deepcopy(old[name])
                        current_container['Config']['Env'].append('PYTHONUNBUFFERED=1')
                        if failing_step == 'environment':
                            current_container['Config']['Env'].append('UNTESTED_RUNTIME_SETTING=1')
                        return current_container
                    if name in ('db', 'moyeoyong-proxy'): return {'Id': 'db-id' if name == 'db' else 'proxy-id'}
                    return {'Id': 'sha256:' + 'c' * 64, 'Config': {'Env': ['PYTHONUNBUFFERED=1'],
                                                                'Labels': {'org.opencontainers.image.revision': SHA}}}
                stack.enter_context(patch.object(d, 'inspect', side_effect=inspection))
                stack.enter_context(patch.object(d, 'sql', return_value='u121_private_messages'))
                def command(args, **kwargs):
                    nonlocal started
                    if args[:2] == ['docker', 'compose'] and 'up' in args: started = True
                run = stack.enter_context(patch.object(d, 'run', side_effect=command))
                restore = stack.enter_context(patch.object(d, 'restore'))
                storage = stack.enter_context(patch.object(d, 'check_storage_access',
                    side_effect=RuntimeError('storage unavailable') if failing_step == 'storage' else None))
                if failing_step == 'storage':
                    with self.assertRaisesRegex(RuntimeError, 'storage unavailable'): d.deploy(incoming)
                    restore.assert_not_called()
                    self.assertFalse(any(call.args[0][:2] == ['docker', 'stop'] for call in run.call_args_list))
                    self.assertEqual(current.resolve(), previous)
                    continue
                for step in ('backup', 'migrate', 'ready'):
                    effect = RuntimeError('injected failure') if step == failing_step else (
                        (lambda old, release: (release / 'database.dump').write_bytes(b'backup')) if step == 'backup' else None)
                    stack.enter_context(patch.object(d, step, side_effect=effect))
                if failing_step is None:
                    d.deploy(incoming)
                    restore.assert_not_called()
                    self.assertEqual(current.resolve(), root / 'releases' / data['release'])
                    saved = json.loads((current / 'manifest.json').read_text())
                    self.assertEqual(saved['commit'], SHA)
                    self.assertEqual(saved['previous'], str(previous))
                    self.assertEqual(saved['runtime_image_ids'], {name: image['id'] for name, image in data['images'].items()})
                    compose = [call.args[0] for call in run.call_args_list if call.args[0][:2] == ['docker', 'compose']]
                    self.assertTrue(compose)
                    self.assertTrue(all(cmd[3] == 'capstone-' + saved['rollback_suffix'] for cmd in compose))
                    continue
                error = 'Runtime environment changed' if failing_step == 'environment' else 'injected failure'
                with self.assertRaisesRegex(RuntimeError, error): d.deploy(incoming)
                restore.assert_called_once()
                self.assertEqual(restore.call_args.args[1], list(d.APPS) if failing_step in ('ready', 'environment') else [])
                self.assertEqual(current.resolve(), previous)
                commands = [call.args[0] for call in run.call_args_list]
                if failing_step not in ('ready', 'environment'):
                    self.assertFalse(any('up' in command for command in commands))
                self.assertFalse((root / 'releases' / data['release'] / 'manifest.json').exists())

    def test_manifest_rejects_path_traversal_unrelated_images_and_invalid_digests(self):
        d.validate_manifest(manifest())
        for key, bad in [('release', '../other'), ('commit', 'main'), ('archive_sha256', 'bad')]:
            data = manifest(); data[key] = bad
            with self.assertRaises(ValueError): d.validate_manifest(data)
        data = manifest(); data['images']['frontend']['tag'] = 'untrusted/image:latest'
        with self.assertRaises(ValueError): d.validate_manifest(data)

    def test_runtime_config_preserves_secrets_volumes_networks_and_database(self):
        config = {'services': {name: {'container_name': name, 'image': 'old', 'build': './app',
                   'environment': {'SECRET_KEY': 'fixture'}, 'volumes': ['/data:/app/private'],
                   'networks': ['existing'], 'read_only': True} for name in d.APPS},
                  'networks': {'existing': {'external': True}}}
        config['services']['db'] = {'image': 'postgres:16-alpine', 'volumes': ['db:/data']}
        original = copy.deepcopy(config)
        result = d.runtime_config(config, manifest())
        self.assertEqual(config, original)
        self.assertEqual(result['services']['db'], original['services']['db'])
        self.assertEqual(result['networks'], original['networks'])
        for name in d.APPS:
            self.assertNotIn('build', result['services'][name])
            self.assertEqual(result['services'][name]['environment'], original['services'][name]['environment'])
            self.assertEqual(result['services'][name]['volumes'], original['services'][name]['volumes'])
            self.assertTrue(result['services'][name]['read_only'])

    def test_unexpected_container_names_fail_before_deployment(self):
        with self.assertRaises(ValueError):
            d.runtime_config({'services': {'backend': {'container_name': 'other'}}}, manifest())

    def test_archive_checksum_failure_never_runs_docker(self):
        with tempfile.TemporaryDirectory() as root:
            incoming = Path(root) / manifest()['release']; incoming.mkdir()
            (incoming / 'manifest.json').write_text(json.dumps(manifest()))
            (incoming / 'images.tar.gz').write_bytes(b'corrupt')
            with patch.object(d, 'INCOMING', Path(root)), patch.object(d, 'run') as run, patch.object(d, 'preflight') as check:
                with self.assertRaises(ValueError): d.deploy(incoming)
                run.assert_not_called(); check.assert_not_called()

    def test_incoming_directory_outside_expected_root_is_rejected(self):
        with tempfile.TemporaryDirectory() as root, patch.object(d, 'INCOMING', Path(root) / 'incoming'), patch.object(d, 'run') as run:
            with self.assertRaises(ValueError): d.deploy(Path(root))
            run.assert_not_called()

    def test_failed_migration_removes_owner_credentials_and_does_not_grant(self):
        old = {name: container() for name in d.APPS}
        config = {'services': {'backend': {'environment': {'DATABASE_URL': 'runtime'}}}}
        database = {'Config': {'Env': ['POSTGRES_PASSWORD=synthetic-owner-password', 'POSTGRES_DB=ourtown']}}
        with tempfile.TemporaryDirectory() as root, patch.object(d, 'objects', return_value=set()), \
             patch.object(d, 'inspect', return_value=database), patch.object(d, 'sql') as sql:
            def fail(args, **kwargs):
                migration = json.loads((Path(root) / 'compose.migration.json').read_text())
                self.assertIn('postgres:', migration['services']['backend']['environment']['DATABASE_URL'])
                raise subprocess.CalledProcessError(1, ['alembic'])
            with patch.object(d, 'run', side_effect=fail):
                with self.assertRaises(subprocess.CalledProcessError): d.migrate(config, old, Path(root))
            self.assertFalse((Path(root) / 'compose.migration.json').exists())
            self.assertEqual(config['services']['backend']['environment']['DATABASE_URL'], 'runtime')
            sql.assert_not_called()

    def test_migration_grants_only_new_objects_and_no_owner_role(self):
        old = {name: container() for name in d.APPS}
        database = {'Config': {'Env': ['POSTGRES_PASSWORD=synthetic-owner-password']}}
        with tempfile.TemporaryDirectory() as root, patch.object(d, 'objects', side_effect=[{'r:users'}, {'r:users', 'r:new_table', 'S:new_table_id_seq'}]), \
             patch.object(d, 'inspect', return_value=database), patch.object(d, 'run'), patch.object(d, 'sql') as sql:
            d.migrate({'services': {'backend': {}}}, old, Path(root))
            statements = [call.args[0] for call in sql.call_args_list]
            self.assertEqual(len(statements), 2)
            self.assertTrue(all('"resident_app"' in query and '"users"' not in query for query in statements))
            self.assertFalse((Path(root) / 'compose.migration.json').exists())

    def test_backup_failure_prevents_any_file_backup(self):
        with tempfile.TemporaryDirectory() as root, patch.object(d, 'run', side_effect=subprocess.CalledProcessError(1, ['pg_dump'])) as run:
            with self.assertRaises(subprocess.CalledProcessError): d.backup({'backend': container()}, Path(root))
            self.assertEqual(run.call_count, 1)

    def test_storage_probe_uses_verified_image_without_network_or_runtime_secrets(self):
        with tempfile.TemporaryDirectory() as root, patch.object(d, 'run') as run:
            old = {'backend': container()}
            old['backend']['Mounts'] = [{'Source': root, 'Destination': '/app/uploads'}]
            config = {'services': {'backend': {'image': 'sha256:' + 'c' * 64, 'user': '10001:10001',
                                               'environment': {'SECRET_KEY': 'synthetic-secret'}}}}
            d.check_storage_access(old, config)
            args = run.call_args.args[0]
            self.assertEqual(args[args.index('--network') + 1], 'none')
            self.assertIn('--read-only', args)
            self.assertIn('10001:10001', args)
            self.assertIn(config['services']['backend']['image'], args)
            self.assertNotIn('synthetic-secret', ' '.join(args))
            self.assertEqual(run.call_args.kwargs['timeout'], 30)
            run.side_effect = subprocess.CalledProcessError(1, ['docker'])
            with self.assertRaises(subprocess.CalledProcessError): d.check_storage_access(old, config)

    def test_rollback_restores_only_renamed_apps_and_never_removes_database(self):
        with patch.object(d.subprocess, 'run', return_value=subprocess.CompletedProcess([], 0)), patch.object(d, 'run') as run:
            d.restore({name: container() for name in d.APPS}, ['backend', 'frontend'], 'release')
            commands = [call.args[0] for call in run.call_args_list]
            self.assertIn(['docker', 'rename', 'frontend-rollback-release', 'frontend'], commands)
            self.assertIn(['docker', 'start', 'worker'], commands)
            self.assertFalse(any('db' in cmd or 'down' in cmd or 'rm' in cmd or 'downgrade' in cmd for cmd in commands))

    def test_partial_stop_failure_still_restarts_all_previous_apps(self):
        with patch.object(d, 'run') as run:
            d.restore({name: container() for name in d.APPS}, [], 'release')
            self.assertEqual([call.args[0] for call in run.call_args_list], [['docker', 'start', name] for name in d.APPS])

    def test_rollback_errors_are_reported_after_other_apps_are_restarted(self):
        with patch.object(d, 'run', side_effect=[subprocess.CalledProcessError(1, ['docker']), None, None]) as run:
            with self.assertRaisesRegex(RuntimeError, 'backend'): d.restore({name: container() for name in d.APPS}, [], 'release')
            self.assertEqual(run.call_count, 3)


if __name__ == '__main__':
    unittest.main()
