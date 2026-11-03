#!/usr/bin/env python3
"""Deploy CI-built images onto the existing named EC2 stack; never replace its DB."""
import argparse
import copy
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tarfile
import time
from urllib.parse import quote, unquote, urlsplit
import urllib.request

CURRENT = Path('/home/ubuntu/capstone-current')
RELEASES = Path('/home/ubuntu/capstone-actions')
INCOMING = Path('/home/ubuntu/capstone-incoming')
APPS = ('backend', 'frontend', 'worker')
LOG = None


def run(args, **kwargs):
    return subprocess.run(args, check=True, stderr=LOG, **({'stdout': LOG} | kwargs))


def output(args):
    return subprocess.check_output(args, stderr=LOG, text=True).strip()


def inspect(name):
    return json.loads(output(['docker', 'inspect', name]))[0]


def environment(container):
    return dict(item.split('=', 1) for item in container['Config']['Env'])


def digest(path):
    with path.open('rb') as source:
        return hashlib.file_digest(source, 'sha256').hexdigest()


def validate_manifest(manifest):
    sha = manifest['commit']
    if not re.fullmatch(r'[0-9a-f]{40}', sha) or not re.fullmatch(sha + r'-[0-9]+-[0-9]+', manifest['release']):
        raise ValueError('Invalid release identifier')
    if not re.fullmatch(r'[0-9a-f]{64}', manifest['archive_sha256']):
        raise ValueError('Invalid archive digest')
    if set(manifest['images']) != {'backend', 'frontend'}:
        raise ValueError('Exactly two application images required')
    for name, image in manifest['images'].items():
        if image['tag'] != f'moyeoyong-{name}:{sha}' or not re.fullmatch(r'sha256:[0-9a-f]{64}', image['id']):
            raise ValueError('Invalid image reference')


def verified_image_id(image, commit, archive):
    actual = inspect(image['tag'])
    image_id = actual['Id']
    if (not re.fullmatch(r'sha256:[0-9a-f]{64}', image_id)
            or actual['Config'].get('Labels', {}).get('org.opencontainers.image.revision') != commit):
        raise ValueError('Loaded image revision or identifier is invalid')
    if image_id == image['id']:
        return image_id
    # Classic Docker reports the config digest; containerd reports the manifest digest.
    with tarfile.open(archive, 'r|gz') as saved:
        for member in saved:
            if member.name != 'blobs/sha256/' + image_id.removeprefix('sha256:'):
                continue
            if not member.isfile() or not 0 < member.size <= 1024 * 1024:
                break
            payload = saved.extractfile(member).read()
            if 'sha256:' + hashlib.sha256(payload).hexdigest() != image_id:
                break
            metadata = json.loads(payload)
            if (metadata.get('schemaVersion') == 2
                    and metadata.get('mediaType') in ('application/vnd.oci.image.manifest.v1+json',
                                                      'application/vnd.docker.distribution.manifest.v2+json')
                    and metadata.get('config', {}).get('digest') == image['id']):
                return image_id
            break
    raise ValueError('Loaded image does not match the tested release')


def runtime_config(previous, manifest):
    config = copy.deepcopy(previous)
    for name in APPS:
        service = config['services'][name]
        if service.get('container_name') != name:
            raise ValueError('Runtime Compose must name backend, frontend and worker explicitly')
        service.pop('build', None)
        service['image'] = manifest['images']['backend' if name == 'worker' else name]['id']
    return config


def sql(query):
    return output(['docker', 'exec', 'db', 'psql', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', 'ourtown', '-Atc', query])


def objects():
    return set(sql("SELECT relkind::text || ':' || relname::text FROM pg_class JOIN pg_namespace n ON n.oid=relnamespace "
                   "WHERE n.nspname='public' AND relkind IN ('r','S')").splitlines())


def identifier(value):
    return '"' + value.replace('"', '""') + '"'


def migrate(config, old, release):
    before = objects()
    migration = copy.deepcopy(config)
    env = environment(old['backend'])
    url = urlsplit(env['DATABASE_URL'])
    database = environment(inspect('db'))
    if database.get('POSTGRES_USER', 'postgres') != 'postgres' or database.get('POSTGRES_DB', 'ourtown') != 'ourtown':
        raise ValueError('This deployment targets the existing postgres owner / ourtown database')
    if not url.hostname or url.username in (None, 'postgres'):
        raise ValueError('Application must use its existing restricted database role')
    host = url.hostname + (':' + str(url.port) if url.port else '')
    env['DATABASE_URL'] = url._replace(netloc='postgres:' + quote(database['POSTGRES_PASSWORD'], safe='') + '@' + host).geturl()
    migration['services']['backend']['environment'] = env
    path = release / 'compose.migration.json'
    path.write_text(json.dumps(migration))
    try:
        run(['docker', 'compose', '-p', 'capstone-migration', '-f', str(path),
             'run', '--rm', '--no-deps', '--entrypoint', 'alembic', 'backend', 'upgrade', 'head'])
    finally:
        path.unlink(missing_ok=True)
    # Grant only newly created objects; retain the teammate's existing role boundaries.
    created = objects() - before
    roles = {unquote(urlsplit(environment(old[name])['DATABASE_URL']).username or '') for name in ('backend', 'worker')}
    for role in roles:
        if not role or role == 'postgres':
            raise ValueError('Restricted runtime role required')
        for item in sorted(created):
            kind, name = item.split(':', 1)
            if name == 'alembic_version':
                continue
            grant = 'SELECT, INSERT, UPDATE, DELETE ON TABLE' if kind == 'r' else 'USAGE, SELECT ON SEQUENCE'
            sql(f'GRANT {grant} public.{identifier(name)} TO {identifier(role)}')


def backup(old, release):
    with (release / 'database.dump').open('wb') as target:
        run(['docker', 'exec', 'db', 'pg_dump', '-U', 'postgres', '-d', 'ourtown', '-Fc'], stdout=target)
    with (release / 'database.dump').open('rb') as source:
        run(['docker', 'exec', '-i', 'db', 'pg_restore', '--list'], stdin=source)
    for mount in old['backend']['Mounts']:
        if mount['Destination'] in ('/app/uploads', '/app/private'):
            source = Path(mount['Source']).resolve()
            if not source.is_dir() or source == Path('/') or release.resolve().is_relative_to(source):
                raise ValueError('Invalid persistent data mount')
            run(['tar', '-czf', str(release / (Path(mount['Destination']).name + '.tar.gz')), '-C', str(source), '.'])


def check_storage_access(old, config):
    service = config['services']['backend']
    args = ['docker', 'run', '--rm', '--network', 'none', '--read-only', '--cap-drop', 'ALL',
            '--security-opt', 'no-new-privileges']
    if service.get('user'):
        args += ['--user', str(service['user'])]
    paths = []
    for mount in old['backend']['Mounts']:
        if mount['Destination'] in ('/app/uploads', '/app/private'):
            source = Path(mount['Source']).resolve()
            if source == Path('/') or not source.is_dir():
                raise ValueError('Invalid persistent data mount')
            args += ['--mount', f'type=bind,src={source},dst={mount["Destination"]}']
            paths.append(mount['Destination'])
    if paths:
        check = "import os,sys; assert all(os.access(p, os.R_OK|os.W_OK|os.X_OK) for p in sys.argv[1:]), 'Application storage is not accessible to the new image user'"
        run(args + ['--entrypoint', 'python', service['image'], '-c', check, *paths], timeout=30)


def restore(old, renamed, suffix):
    errors = []
    for name in reversed(renamed):
        # Keep a failed container for diagnosis; never remove volumes or downgrade the DB.
        exists = subprocess.run(['docker', 'inspect', name], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0
        try:
            if exists:
                run(['docker', 'stop', '--time', '15', name])
                run(['docker', 'rename', name, name + '-failed-' + suffix])
            run(['docker', 'rename', name + '-rollback-' + suffix, name])
        except subprocess.CalledProcessError:
            errors.append(name)
    for name in old:
        try:
            run(['docker', 'start', name])
        except subprocess.CalledProcessError:
            errors.append(name)
    if errors:
        raise RuntimeError('Automatic rollback incomplete: ' + ', '.join(sorted(set(errors))))


def ready(old):
    env = environment(old['backend'])
    origins = [env['FRONTEND_URL'].rstrip('/'), env['BACKEND_PUBLIC_URL'].rstrip('/')]
    if any(urlsplit(url).scheme != 'https' or not urlsplit(url).hostname for url in origins):
        raise ValueError('Existing HTTPS origins required')
    for attempt in range(60):
        try:
            for url in (origins[0] + '/', origins[0] + '/messages', origins[1] + '/health/ready'):
                with urllib.request.urlopen(url, timeout=5) as response:
                    if response.status != 200:
                        raise RuntimeError('Readiness returned non-200')
            if all(inspect(name)['State'].get('Health', {}).get('Status') == 'healthy' for name in ('backend', 'worker')):
                return
        except (OSError, RuntimeError, subprocess.CalledProcessError):
            pass
        time.sleep(2)
    raise RuntimeError('Release did not become ready')


def preflight():
    if not CURRENT.is_symlink() or not (CURRENT / 'compose.runtime.json').is_file():
        raise ValueError('Existing current release and protected runtime Compose required')
    old = {name: inspect(name) for name in APPS}
    preserved = {name: inspect(name)['Id'] for name in ('db', 'moyeoyong-proxy')}
    for name in ('backend', 'worker'):
        env = environment(old[name])
        if env.get('APP_ENV') != 'production' or env.get('DB_AUTO_CREATE') != '0':
            raise ValueError('Production settings must already be enabled')
        if unquote(urlsplit(env['DATABASE_URL']).username or '') in ('', 'postgres'):
            raise ValueError('Existing restricted runtime DB roles required')
    env = environment(old['backend'])
    for key in ('FRONTEND_URL', 'BACKEND_PUBLIC_URL'):
        url = urlsplit(env[key])
        if url.scheme != 'https' or not url.hostname or url.username:
            raise ValueError('Existing HTTPS origins required')
    objects()  # Check database/catalog access before stopping any application.
    return old, preserved


def deploy(incoming):
    global LOG
    print('DEPLOYMENT_STAGE validate-release', flush=True)
    if incoming.is_symlink() or incoming.resolve().parent != INCOMING.resolve():
        raise ValueError('Release must be a direct directory inside capstone-incoming')
    for name in ('manifest.json', 'images.tar.gz'):
        if (incoming / name).is_symlink() or not (incoming / name).is_file():
            raise ValueError('Regular release files required')
    manifest = json.loads((incoming / 'manifest.json').read_text())
    validate_manifest(manifest)
    if incoming.name != manifest['release'] or digest(incoming / 'images.tar.gz') != manifest['archive_sha256']:
        raise ValueError('Release identity or archive checksum mismatch')
    if shutil.disk_usage(RELEASES.parent).free < (incoming / 'images.tar.gz').stat().st_size * 3 + 2 * 1024**3:
        raise RuntimeError('Insufficient space for images and rollback; nothing stopped')
    previous = CURRENT.resolve()
    old, preserved = preflight()
    previous_config = json.loads((previous / 'compose.runtime.json').read_text())
    release = RELEASES / manifest['release']
    release.mkdir(parents=True, mode=0o700)  # Never overwrite an earlier attempt.
    with (release / 'deploy.log').open('w') as log:
        LOG = log
        print('DEPLOYMENT_STAGE load-images', flush=True)
        run(['docker', 'load', '-i', str(incoming / 'images.tar.gz')])
        print('DEPLOYMENT_STAGE verify-images', flush=True)
        resolved = copy.deepcopy(manifest)
        for image in resolved['images'].values():
            image['id'] = verified_image_id(image, manifest['commit'], incoming / 'images.tar.gz')
        config = runtime_config(previous_config, resolved)
        (release / 'compose.runtime.json').write_text(json.dumps(config))
        (release / 'previous-path').write_text(str(previous))
        (release / 'before-containers.json').write_text(json.dumps(old))
        suffix = manifest['release'][:12] + '-' + manifest['release'][41:]
        # A shared project name lets Compose delete renamed rollback containers on the next release.
        args = ['docker', 'compose', '-p', 'capstone-' + suffix, '-f', str(release / 'compose.runtime.json')]
        print('DEPLOYMENT_STAGE validate-runtime', flush=True)
        run(args + ['config', '--quiet'])
        if CURRENT.resolve() != previous or any(inspect(name)['Id'] != value['Id'] for name, value in old.items()):
            raise RuntimeError('Production changed while preparing; nothing stopped')
        print('DEPLOYMENT_STAGE verify-storage', flush=True)
        check_storage_access(old, config)
        renamed = []
        try:
            print('DEPLOYMENT_STAGE backup-and-migrate', flush=True)
            run(['docker', 'stop', '--time', '20', 'worker', 'backend', 'frontend'])
            backup(old, release)
            migrate(config, old, release)
            for name in APPS:
                run(['docker', 'rename', name, name + '-rollback-' + suffix])
                renamed.append(name)
            print('DEPLOYMENT_STAGE start-services', flush=True)
            run(args + ['up', '-d', '--no-deps', '--no-build', *APPS])
            print('DEPLOYMENT_STAGE health-check', flush=True)
            ready(old)
            print('DEPLOYMENT_STAGE verify-runtime', flush=True)
            for name in APPS:
                current = inspect(name)
                if current['Image'] != config['services'][name]['image']:
                    raise RuntimeError('Running image does not match the release')
                expected_env = environment(inspect(config['services'][name]['image']))
                expected_env.update(environment(old[name]))
                if environment(current) != expected_env:
                    raise RuntimeError('Runtime environment changed unexpectedly')
                for key in ('PortBindings', 'RestartPolicy', 'LogConfig'):
                    if current['HostConfig'][key] != old[name]['HostConfig'][key]:
                        raise RuntimeError('Runtime configuration changed unexpectedly')
                if {(m['Source'], m['Destination']) for m in current['Mounts']} != {(m['Source'], m['Destination']) for m in old[name]['Mounts']}:
                    raise RuntimeError('Persistent mounts changed unexpectedly')
            if preserved != {name: inspect(name)['Id'] for name in preserved}:
                raise RuntimeError('Database or proxy was replaced unexpectedly')
            manifest.update(previous=str(previous), rollback_suffix=suffix,
                            runtime_image_ids={name: image['id'] for name, image in resolved['images'].items()},
                            migration=sql('SELECT version_num FROM alembic_version'), database_backup_sha256=digest(release / 'database.dump'))
            (release / 'manifest.json').write_text(json.dumps(manifest, indent=2))
            pointer = release / 'current-link'
            pointer.symlink_to(release)
            pointer.replace(CURRENT)
        except Exception:
            restore(old, renamed, suffix)
            print('DEPLOYMENT_FAILED: previous application containers restarted; DB was not downgraded', flush=True)
            raise
        finally:
            LOG = None
        # A lost SSH log stream must not roll back an already committed release.
        try:
            print('DEPLOYMENT_SUCCESS ' + manifest['commit'], flush=True)
        except BrokenPipeError:
            pass


def main():
    import fcntl
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('incoming', type=Path, nargs='?')
    parser.add_argument('--check', action='store_true', help='Read-only check of the current server prerequisites')
    args = parser.parse_args()
    os.umask(0o077)
    if args.check:
        preflight()
        print('Existing production containers and runtime Compose found; no deployment performed')
        return
    if not args.incoming:
        parser.error('incoming directory is required')
    with (CURRENT.parent / '.capstone-deploy.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        deploy(args.incoming)


if __name__ == '__main__':
    main()
