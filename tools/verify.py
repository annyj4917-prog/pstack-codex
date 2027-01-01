"""Check the marketplace and the exact runtime payload. Use --record only after reviewing changes."""
import argparse
from pathlib import Path
import hashlib
import json
import re
import zipfile

ROOT = Path(__file__).resolve().parents[1]
PLUGIN = ROOT/'plugins/pstack'
SKILLS = PLUGIN/'skills'
LOCK = ROOT/'upstream/runtime-lock.json'


def sha(f):
    return hashlib.sha256(f.read_bytes()).hexdigest()


def require(condition, detail):
    if not condition:
        raise ValueError(detail)


def check(record=False):
    read=lambda f: json.loads(f.read_bytes())
    pin=read(ROOT/'upstream/pinned.json')
    sources=read(ROOT/'upstream/sources.json')
    require(pin['commit']==sources['cursor']['commit'],'source pin drift')
    archive=ROOT/'upstream'/pin['archive']
    require(sha(archive)==pin['sha256'],'upstream zip drift')
    with zipfile.ZipFile(archive) as z:
        files=[f for f in z.infolist() if not f.is_dir()]
        require(len(files)==pin['files'] and sum(f.file_size for f in files)==pin['bytes'],'archive counts')
        require(not z.testzip(),'archive CRC')
        required=[f.filename for f in files if re.fullmatch(
            r'(skills/[^/]+/SKILL.md|skills/poteto-mode/playbooks/[^/]+\.md|agents/[^/]+\.md)', f.filename)]
        for name in required:
            require((PLUGIN/name).is_file(),'unmapped upstream entry '+name)
        for f in files:
            if f.filename.startswith('automations/benny/'):
                target=ROOT/'integrations'/f.filename[len('automations/'):]
                require(target.read_bytes()==z.read(f),'Benny template drift '+f.filename)
    marketplace=read(ROOT/'.agents/plugins/marketplace.json')
    meta=read(PLUGIN/'.codex-plugin/plugin.json')
    entry=marketplace['plugins'][0]
    require((ROOT/entry['source']['path']).resolve()==PLUGIN and entry['name']==meta['name']=='pstack','plugin source')
    require((PLUGIN/meta['skills']).resolve()==SKILLS,'skill path')
    hooks=read(PLUGIN/meta['hooks'])['hooks']['SessionStart'][0]['hooks']
    for key in ['command','commandWindows']:
        require(hooks[0][key]=='node "'+'$'+'{CLAUDE_PLUGIN_ROOT}/hooks/start.mjs"','hook entrypoint')
    skills=sorted(SKILLS.glob('*/SKILL.md'))
    playbooks=list((SKILLS/'poteto-mode/playbooks').glob('*.md'))
    for f in skills:
        content=f.read_text(encoding='utf8')
        require(content.startswith('---\n') and re.search('^name: '+re.escape(f.parent.name)+'$',content,re.M),str(f))
    for f in PLUGIN.rglob('*.md'):
        for rel in re.findall(r'\]\(([^: ()\n#]+)(?:#[^)]*)?\)', f.read_text(encoding='utf8')):
            require((f.parent/rel).exists(),str(f)+' -> '+rel)
    files={f.relative_to(ROOT).as_posix():sha(f) for folder in [PLUGIN,ROOT/'.agents',ROOT/'integrations']
           for f in sorted(folder.rglob('*')) if f.is_file() and not set(f.parts)&{'__pycache__','node_modules'}}
    lock=dict(version=meta['version'],sources=sources,files=files)
    if record:
        LOCK.write_bytes((json.dumps(lock,indent=2)+'\n').encode())
    expected=read(LOCK)
    if expected!=lock:
        previous=expected['files']
        raise ValueError('Runtime lock mismatch '+str([k for k in set(files)|set(previous)
                        if files.get(k)!=previous.get(k)][:15]))
    print(json.dumps(dict(version=meta['version'], files=len(files), skills=len(skills),
         cursorSkills=sum(n.endswith('/SKILL.md') for n in required),
         cursorPlaybooks=sum('/playbooks/' in n for n in required),playbooks=len(playbooks),
         agents=len(list((PLUGIN/'agents').glob('*.md'))),archive=pin['sha256'],ok=True)))


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--record', action='store_true')
    check(parser.parse_args().record)
