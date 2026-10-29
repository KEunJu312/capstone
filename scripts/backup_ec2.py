#!/usr/bin/env python3
"""Online PostgreSQL/files backup to a private S3 bucket using the EC2 IAM role."""
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
from datetime import datetime, timezone
import uuid


def run(args, **kwargs):
    return subprocess.run(args, check=True, **kwargs)


def upload(archive, bucket, prefix):
    with archive.open('rb') as source:
        hasher = hashlib.sha256()
        for chunk in iter(lambda: source.read(1024 * 1024), b''):
            hasher.update(chunk)
        digest = hasher.hexdigest()
    key = f'{prefix}/{archive.name}'
    run(['aws', 's3', 'cp', str(archive), f's3://{bucket}/{key}',
         '--only-show-errors', '--sse', 'AES256', '--checksum-algorithm', 'SHA256',
         '--metadata', f'sha256={digest}'])
    result = run(['aws', 's3api', 'head-object', '--bucket', bucket, '--key', key,
                  '--output', 'json'], capture_output=True, text=True)
    remote = json.loads(result.stdout)
    if remote.get('ContentLength') != archive.stat().st_size or remote.get('Metadata', {}).get('sha256') != digest:
        raise RuntimeError('S3 object verification failed; local backups retained')
    return digest


def prune(root, keep):
    # Only this script's uploaded, regular archives qualify. Never remove manual backups.
    archives = sorted(p for p in root.iterdir()
                      if re.fullmatch(r'capstone-\d{8}T\d{6}Z-[0-9a-f]{8}\.tar\.gz', p.name)
                      and p.is_file() and not p.is_symlink()
                      and p.with_suffix(p.suffix + '.uploaded').is_file()
                      and not p.with_suffix(p.suffix + '.uploaded').is_symlink())
    for path in archives[:-keep]:
        path.unlink()
        path.with_suffix(path.suffix + '.uploaded').unlink()


def backup():
    bucket = os.environ['BACKUP_BUCKET']
    prefix = os.environ.get('BACKUP_PREFIX', 'capstone/ec2').strip('/')
    if not re.fullmatch(r'[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]', bucket) or not re.fullmatch(r'[A-Za-z0-9_/-]+', prefix):
        raise ValueError('Invalid bucket or prefix')
    keep = int(os.environ.get('BACKUP_KEEP_LOCAL', '3'))
    if keep < 1:
        raise ValueError('BACKUP_KEEP_LOCAL must be positive')
    root = Path(os.environ.get('BACKUP_DIR', '/home/ubuntu/capstone-auto-backups'))
    sources = [Path(os.environ.get('UPLOADS_PATH', '/home/ubuntu/capstone-data/uploads')),
               Path(os.environ.get('PRIVATE_PATH', '/home/ubuntu/capstone-private'))]
    if not root.is_absolute() or any(not p.is_absolute() or not p.is_dir() for p in sources):
        raise ValueError('Backup and existing source paths must be absolute')
    if any(root.resolve().is_relative_to(p.resolve()) for p in sources):
        raise ValueError('Backup directory must not be inside source directories')
    os.umask(0o077)
    root.mkdir(parents=True, exist_ok=True, mode=0o700)
    with (root / '.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        if shutil.disk_usage(root).free < int(os.environ.get('BACKUP_MIN_FREE_MB', '2048')) * 1024**2:
            raise RuntimeError('Insufficient disk space; nothing deleted')
        stamp = datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')
        name = f'capstone-{stamp}-{uuid.uuid4().hex[:8]}.tar.gz'
        with tempfile.TemporaryDirectory(prefix='.pending-', dir=root) as temporary:
            work = Path(temporary)
            container = os.environ.get('BACKUP_DB_CONTAINER', 'db')
            database = os.environ.get('BACKUP_DATABASE', 'ourtown')
            with (work / 'database.dump').open('wb') as output:
                run(['docker', 'exec', container, 'pg_dump', '-U', 'postgres', '-d', database, '-Fc'], stdout=output)
            with (work / 'database.dump').open('rb') as source:
                run(['docker', 'exec', '-i', container, 'pg_restore', '--list'], stdin=source, stdout=subprocess.DEVNULL)
            (work / 'manifest.json').write_text(json.dumps({
                'created_utc': stamp, 'database': database,
                'sources': [str(p) for p in sources],
                'consistency': 'Online DB snapshot and later file copy; not an atomic cross-resource snapshot.'
            }, indent=2))
            archive = work / name
            command = ['tar', '-czf', str(archive), '-C', str(work), 'database.dump', 'manifest.json']
            # Keep distinct source paths in archive; no symlink dereferencing.
            for path in sources:
                command.extend(['-C', '/', str(path).lstrip('/')])
            run(command)
            run(['tar', '-tzf', str(archive)], stdout=subprocess.DEVNULL)
            completed = root / name
            archive.rename(completed)
        # Failed uploads keep the local archive, do not prune, and fail the systemd unit.
        digest = upload(completed, bucket, prefix)
        completed.with_suffix(completed.suffix + '.uploaded').write_text(digest + '\n')
        prune(root, keep)
        print('Backup uploaded and checked:', name, flush=True)


if __name__ == '__main__':
    backup()
