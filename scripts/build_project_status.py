"""Build the offline project map. Review status.json before --accept-review."""
import argparse
import hashlib
import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / 'docs/project-status'

def fingerprint():
    paths = subprocess.check_output(['git', 'ls-files', '-z', 'frontend/app', 'frontend/public', 'frontend/package.json', 'frontend/package-lock.json', 'frontend/next.config.ts', 'backend/app', 'backend/alembic', 'backend/requirements.txt', 'frontend/android', 'docker', '*Dockerfile', '*compose*.yml', '.github/workflows', 'scripts/deploy_ec2.py'], cwd=ROOT).decode().split('\0')
    digest = hashlib.sha256()
    for path in sorted(filter(None, paths)):
        digest.update(path.encode() + b'\0' + (ROOT/path).read_bytes())
    return digest.hexdigest()

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--check', action='store_true', help='Fail when source or rendered HTML changed')
    parser.add_argument('--accept-review', action='store_true', help='Record source only after reviewing statuses and evidence')
    args = parser.parse_args()
    if args.check and args.accept_review:
        parser.error('Choose check or accept-review')
    data = json.loads((DEST/'status.json').read_text())
    ids = [t['id'] for t in data['tasks']]
    assert len(ids) == len(set(ids)), 'Duplicate task IDs'
    for task in data['tasks']:
        assert (ROOT/task['evidence']).is_file(), task['evidence']
    current = fingerprint()
    if args.accept_review:
        data['reviewed_fingerprint'] = current
        data['reviewed_commit'] = subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip()
        (DEST/'status.json').write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')
    assert data.get('reviewed_fingerprint') == current, 'Code changed. Review task statuses/evidence, then use --accept-review.'
    data['pages'] = [str(p.relative_to(ROOT)) for p in sorted((ROOT/'frontend/app').rglob('page.tsx'))]
    data['routers'] = [str(p.relative_to(ROOT)) for p in sorted((ROOT/'backend/app/routers').glob('*.py'))]
    data['software'] = json.loads((DEST/'software.json').read_text())
    packages = json.loads((ROOT/'frontend/package-lock.json').read_text())['packages']
    direct = packages['']
    data['software']['frontend_lock'] = [{'name': path, 'version': package['version'], 'scope': '개발' if package.get('dev') else '운영 의존성'} for path, package in packages.items() if path and 'version' in package]
    data['software']['frontend_direct'] = [{'name': name, 'version': packages['node_modules/'+name]['version'], 'scope': label} for group, label in [('dependencies','운영'),('devDependencies','개발·테스트')] for name in direct.get(group,{})]
    html = (DEST/'template.html').read_text().replace('__DATA__',json.dumps(data,ensure_ascii=False).replace('<','\\u003c'))
    target=DEST/'index.html'
    if args.check:
        assert target.read_text() == html, 'HTML is stale. Run build_project_status.py.'
    else:
        target.write_text(html)
    print(f'{len(ids)} tasks / {len(data["pages"])} pages / source and HTML consistent')

if __name__ == '__main__':
    main()
