"""Cross-check bundled upstream, pinned Git tree metadata, release and installed payload.
Usage: python tools/audit.py [--git /path/to/cursor-plugins] [--installed /path/to/pstack]
"""
import argparse, csv, hashlib, json, subprocess, zipfile
from pathlib import Path
from collections import Counter

base = Path(__file__).resolve().parents[1]
def require(ok, message):
    if not ok:
        raise ValueError(message)

def sha(data):
    return hashlib.sha256(data).hexdigest()

def hashes(folder):
    return {p.relative_to(folder).as_posix():sha(p.read_bytes()) for p in folder.rglob('*') if p.is_file()}

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--git',type=Path)
    parser.add_argument('--installed',type=Path)
    args=parser.parse_args()
    pin=json.loads((base/'upstream/pinned.json').read_bytes())
    archive=base/'upstream'/pin['archive']
    require(sha(archive.read_bytes())==pin['sha256'],'archive hash')
    with zipfile.ZipFile(archive) as z:
        infos=[i for i in z.infolist() if not i.is_dir()]
        src={i.filename:z.read(i) for i in infos}
    require(len(src)==len(infos)==pin['files'],'archive inventory')
    require(sum(map(len,src.values()))==pin['bytes'],'source byte count')
    if args.git:
        def git(*cmd):
            return subprocess.check_output(['git','-C',str(args.git),*cmd]).decode().strip()
        tree=git('rev-parse',pin['commit']+':pstack')
        require(tree==pin['tree'],'unexpected upstream tree')
        blobs={l.split('\t')[1]:l.split()[2] for l in git('ls-tree','-r',tree).splitlines()}
        actual={k:hashlib.sha1(b'blob '+str(len(v)).encode()+b'\x00'+v).hexdigest() for k,v in src.items()}
        require(blobs==actual,'upstream object mismatch')
    with (base/'upstream/inventory.tsv').open(encoding='utf8') as f:
        inv=list(csv.DictReader(f,delimiter='\t'))
    require(len(inv)==len(src) and {r['path'] for r in inv}==set(src),'inventory paths')
    for r in inv:
        v=src[r['path']]
        require(sha(v)==r['sha256'] and len(v)==int(r['bytes']),r['path'])
    manifest=json.loads((base/'manifest.json').read_bytes())
    payload=hashes(base/'pstack')
    require(payload==manifest['files'],'manifest')
    if args.installed:
        require(hashes(args.installed)==payload,'installed files differ')
    require((base/'LICENSE').read_bytes()==src['LICENSE']==(base/'pstack/LICENSE').read_bytes(),'license')
    counts=Counter()
    for k in src:
        s=k.split('/')
        if len(s)==3 and s[0]=='skills' and s[2]=='SKILL.md':
            name=s[1]
            if name.startswith('principle-'):
                counts['principles']+=1
                require(('`'+name[10:]+'`') in (base/'pstack/references/principles.md').read_text(encoding='utf8'),name)
            else:
                counts['skills']+=1
                dest='SKILL.md' if name=='poteto-mode' else 'references/'+name+'.md'
                require(dest in payload,dest)
        if k.startswith('skills/poteto-mode/playbooks/'):
            counts['playbooks']+=1
            require('references/'+s[-1] in payload,k)
    original={sha(v) for v in src.values()}
    exact=[k for k,h in payload.items() if h in original]
    changed=[k for k in payload if k.startswith('scripts/statechart/') and k not in exact]
    print(json.dumps(dict(release=manifest['version'],gitChecked=bool(args.git),installedChecked=bool(args.installed),
        archived=len(src),payload=len(payload),byteIdentical=len(exact),changedEngine=changed,
        mapped=counts,scope='Byte and route coverage only. No behavioral equivalence inferred.'),indent=2))

if __name__=='__main__':
    main()
