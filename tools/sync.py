"""Inspect both Git sources, or merge a pinned change into a NEW candidate directory."""
import argparse
import hashlib
import io
import json
from pathlib import Path, PureWindowsPath
import re
import shutil
import subprocess
import sys
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parents[1]
LOCK = 'upstream/sources.json'
PLUGIN = 'plugins/pstack/'


def write_json(path, data):
    path.write_bytes((json.dumps(data, ensure_ascii=False, indent=2)+'\n').encode())


def git(repo, *args):
    return subprocess.run(['git', '-C', str(repo), *args], stdout=subprocess.PIPE, check=True).stdout


def rev(value):
    if not re.fullmatch('[0-9a-f]{40}', value):
        raise ValueError('Use a full lowercase commit SHA')
    return value


def inventory(repo, sha, name):
    tree = sha + (':pstack' if name == 'cursor' else '')
    entries = git(repo, 'ls-tree', '-rz', tree)
    result = {}
    for record in entries.rstrip(b'\0').split(b'\0'):
        if not record:
            continue
        info, path = record.decode().split('\t', 1)
        mode, kind, oid = info.split()
        result[path] = (mode, kind, oid)
    return result


def safe(path):
    for part in path.split('/'):
        if (not part or re.search(r'[\\:\x00-\x1F*?"<>|]', part)
                or part.endswith(('.', ' ')) or part.lower() in ('.git','.codex','.agents')
                or PureWindowsPath(part).is_reserved()):
            raise ValueError('Unsupported upstream path ' + repr(path))
    return path


def mapping(name, path):
    if name == 'cursor':
        if path.startswith('automations/benny/'):
            return 'integrations/' + path[len('automations/'):]
        if path == 'LICENSE':
            return 'upstream/LICENSE-cursor'
        if not path.startswith(('skills/', 'agents/')):
            return None
        dest = PLUGIN + path
    else:
        if path in ('tools/forks.json','tools/upstream.json'):
            return 'upstream/denyer-' + ('forks' if 'forks' in path else 'components') + '.json'
        if path in ('NOTICE.md','NOTICE-skills.md','LICENSE-cursor-team-kit','LICENSE-thermos','LICENSE'):
            return 'third-party/' + path
        if not path.startswith((PLUGIN+'skills/',PLUGIN+'lib/',PLUGIN+'agents/')) and path != PLUGIN+'models.json':
            return None
        if path.startswith(PLUGIN+'skills/statechart/'):
            return None
        dest = path
    if any(x in dest for x in ('/test/', '/replay/')) or dest.endswith(('.test.ts','.test-helper.ts','types.compile.ts')):
        return None
    return safe(dest)


def merge(ours, old, new, temp):
    if ours == new:
        return 'same', ours
    if ours == old:
        return ('delete' if new is None else 'update'), new
    if None in (ours, old, new) or any(b'\0' in x for x in (ours, old, new)):
        return 'conflict', ours
    paths = [temp / label for label in ('codex','base','incoming')]
    for file, data in zip(paths, (ours, old, new)):
        file.write_bytes(data)
    p = subprocess.run(['git','merge-file','--diff3','-p','-L','codex','-L','base','-L','incoming',*paths],
                       stdout=subprocess.PIPE)
    if not 0 <= p.returncode <= 127:
        raise RuntimeError('git merge-file failed')
    return ('conflict' if p.returncode else 'merged'), p.stdout


def copy_candidate(root, out):
    if out == root or root in out.parents:
        raise ValueError('Choose a new directory outside the source tree')
    out.mkdir(parents=True, exist_ok=False)
    for name in ['.agents','plugins','upstream','tools','integrations','third-party','tests-v2','docs-v2',
                 'README.md','LICENSE','.gitignore','.gitattributes']:
        src = root/name
        if not src.exists():
            continue
        if src.is_symlink() or any(f.is_symlink() for f in src.rglob('*')):
            raise ValueError('Symlinks are not supported in the source')
        if src.is_dir():
            shutil.copytree(src,out/name,ignore=shutil.ignore_patterns('__pycache__','*.pyc','node_modules','.git'))
        else:
            shutil.copyfile(src,out/name)


def archive(repo, target, out):
    folder = out/'upstream'
    pinned = json.loads((folder/'pinned.json').read_bytes())
    tree = rev(git(repo,'rev-parse',target+':pstack').decode().strip())
    data = git(repo,'-c','core.autocrlf=false','archive','--format=zip',target+':pstack')
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        files = [f for f in z.infolist() if not f.is_dir()]
        version = json.loads(z.read('plugin.json'))['version']
        for f in files:
            safe(f.filename.replace('.cursor-plugin/', 'cursor-plugin/'))
        pinned.update(commit=target, tree=tree, version=version, archive='pstack-'+target[:12]+'.zip',
                      sha256=hashlib.sha256(data).hexdigest(), files=len(files), bytes=sum(f.file_size for f in files))
    (folder/pinned['archive']).write_bytes(data)
    write_json(folder/'pinned.json',pinned)


def sync(root, name, target, local=None, out=None):
    sources = json.loads((root/LOCK).read_bytes())
    src = sources[name]
    old, new = rev(src['commit']), rev(target)
    report = dict(source=name, base=old, target=new, changes=[], unmapped=[], conflicts=[], rebuild=False)
    with tempfile.TemporaryDirectory() as tmp:
        temp = Path(tmp)
        repo = local or temp
        if not local:
            git(repo,'init','--quiet')
            git(repo,'fetch','--no-tags','--depth=1',src['url'],*sorted({old,new}))
        for commit in {old,new}:
            if git(repo,'cat-file','-t',commit).strip()!=b'commit':
                raise ValueError('Target must be a commit')
        before, after = (inventory(repo, c, name) for c in (old,new))
        if out:
            copy_candidate(root, out)
        seen = set()
        for path in sorted(before.keys() | after.keys()):
            a,b = before.get(path),after.get(path)
            if a == b:
                continue
            dest = mapping(name, path)
            if not dest:
                report['unmapped'].append(path)
                continue
            if (dest.casefold() in seen or any(item and item[0] not in ('100644','100755') for item in [a,b])
                    or (a and b and a[0]!=b[0])):
                report['conflicts'].append(path)
                continue
            seen.add(dest.casefold())
            srcfile = root/dest
            if srcfile.resolve()!=srcfile or (srcfile.exists() and not srcfile.is_file()):
                raise ValueError('Invalid local path '+dest)
            def blob(item):
                return git(repo,'cat-file','blob',item[2]) if item else None
            action, data = merge(srcfile.read_bytes() if srcfile.exists() else None, blob(a), blob(b), temp)
            report['changes'].append(dict(path=path, dest=dest, action=action))
            if action=='conflict':
                report['conflicts'].append(path)
            if dest.startswith(PLUGIN+'skills/poteto-mode/scripts/') and dest.endswith(('.ts','.cjs')):
                report['rebuild']=True
            if out and action!='same':
                f = out/dest
                if action=='delete':
                    f.unlink()
                elif data is not None:
                    f.parent.mkdir(parents=True,exist_ok=True)
                    f.write_bytes(data)
                    if b and b[0]=='100755':
                        f.chmod(0o755)
        if out:
            if not report['conflicts']:
                if name=='cursor' and old!=new:
                    archive(repo, new, out)
                src['commit']=new
                write_json(out/LOCK, sources)
            write_json(out/'sync-report.json', report)
    return report


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('mode', choices=['status','plan','stage'])
    p.add_argument('name', nargs='?', choices=['cursor','denyer'])
    p.add_argument('--target')
    p.add_argument('--repo', type=Path, help='Trusted local Git clone containing both commits')
    p.add_argument('--out', type=Path)
    a = p.parse_args()
    if a.mode=='status':
        if a.repo and not a.name:
            p.error('--repo needs a source name')
        for key,item in json.loads((ROOT/LOCK).read_bytes()).items():
            if a.name and key!=a.name:
                continue
            head=git(a.repo,'rev-parse','HEAD') if a.repo else git(ROOT,'ls-remote',item['url'],'HEAD')
            tip=rev(head.decode().split()[0])
            print(json.dumps(dict(source=key, pinned=item['commit'], head=tip, aligned=tip==item['commit'])))
        return 0
    if not a.name or not a.target or bool(a.out)!=(a.mode=='stage'):
        p.error('plan/stage requires a source and --target. Only stage requires --out')
    report=sync(ROOT,a.name,a.target,a.repo,a.out.resolve() if a.out else None)
    print(json.dumps(report,ensure_ascii=True,indent=2))
    return 1 if report['conflicts'] else 0


if __name__=='__main__':
    try:
        sys.exit(main())
    except (OSError, ValueError, subprocess.CalledProcessError, RuntimeError) as error:
        sys.exit(str(error))
