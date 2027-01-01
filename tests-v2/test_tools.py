import io
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
import zipfile

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT/'tools'), str(ROOT/'plugins/pstack/runtime')]
from public_watch import sample
import sync


class PublicWatch(unittest.TestCase):
    def check(self, result=None, moved=False, more=False):
        sha = 'a'*40
        pulls = []
        def get(path):
            if '/pulls/' in path:
                h = 'b'*40 if pulls and moved else sha
                pulls.append(h)
                return dict(head=dict(sha=h), base=dict(sha='c'*40), state='open')
            if '/check-runs?' in path:
                jobs = [] if not result else [dict(name='CI',conclusion=result,status='completed')]
                return dict(total_count=len(jobs)+int(more),check_runs=jobs)
            return dict(total_count=0,statuses=[])
        return sample('owner/repo',1,get)

    def test_head_drift_invalidates_success(self):
        self.assertEqual(self.check('success',True)['ci'],'stale')

    def test_no_false_green(self):
        for result, partial in [(None,False), ('skipped',False), ('success',True)]:
            self.assertEqual(self.check(result, more=partial)['ci'],'unknown')

    def test_checks_do_not_grant_merge(self):
        for conclusion, expected in [('success','passed'), ('failure','failure')]:
            event = self.check(conclusion)
            self.assertEqual(event['ci'], expected)
            self.assertIsNone(event['mergeVerdict'])


class Stage(unittest.TestCase):
    def setUp(self):
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        tmp = Path(d.name).resolve()
        self.repo, self.root, self.out = tmp/'repo', tmp/'local', tmp/'candidate'
        self.repo.mkdir()
        self.git('init','--quiet')
        self.git('config','core.autocrlf','false')
        self.rel = 'skills/sample/SKILL.md'
        self.up = self.repo/'pstack'/self.rel
        self.down = self.root/sync.PLUGIN/self.rel
        self.up.parent.mkdir(parents=True)
        self.down.parent.mkdir(parents=True)
        self.lock = self.root/sync.LOCK
        self.lock.parent.mkdir(parents=True)
        sync.write_json(self.lock.parent/'pinned.json',{})
        sync.write_json(self.repo/'pstack/plugin.json',{'version':'example'})
        old = b'a\nb\nc\nd\ne\n'
        self.down.write_bytes(old)
        self.base = self.commit(old)
        sync.write_json(self.lock,{'cursor':{'commit':self.base}})
        self.new = self.commit(b'a\nb\nc\nd\nincoming\n')

    def git(self,*args):
        return subprocess.check_output(['git','-c','safe.directory='+self.repo.as_posix(),
           '-c','user.name=fixture','-c','user.email=fixture@example.org',
           '-c','commit.gpgSign=false','-c','core.hooksPath='+str(self.repo/'no-hooks'),
           '-C', str(self.repo),*args])

    def commit(self, data):
        self.up.write_bytes(data)
        self.git('add','pstack')
        self.git('commit','-qm','sample')
        return self.git('rev-parse','HEAD').decode().strip()

    def run_sync(self, out):
        env = {**os.environ, 'GIT_CONFIG_COUNT':'1','GIT_CONFIG_KEY_0':'safe.directory',
               'GIT_CONFIG_VALUE_0':self.repo.as_posix()}
        from unittest.mock import patch
        with patch.dict(os.environ,env):
            return sync.sync(self.root,'cursor',self.new,self.repo,out)

    def test_dry_run_and_nonoverlapping_three_way_merge(self):
        local = b'local\nb\nc\nd\ne\n'
        self.down.write_bytes(local)
        self.assertEqual(self.run_sync(None)['changes'][0]['action'],'merged')
        self.assertFalse(self.out.exists())
        report = self.run_sync(self.out)
        self.assertEqual(report['conflicts'],[])
        self.assertEqual((self.out/sync.PLUGIN/self.rel).read_bytes(),b'local\nb\nc\nd\nincoming\n')
        self.assertEqual(self.down.read_bytes(),local)
        self.assertEqual(json.loads((self.out/sync.LOCK).read_bytes())['cursor']['commit'],self.new)
        pin = json.loads((self.out/'upstream/pinned.json').read_bytes())
        with zipfile.ZipFile(self.out/'upstream'/pin['archive']) as archive:
            self.assertEqual(archive.read(self.rel),self.up.read_bytes())
        with self.assertRaises(FileExistsError):
            self.run_sync(self.out)

    def test_conflict_keeps_old_pin(self):
        self.down.write_bytes(b'a\nb\nc\nd\nlocal\n')
        report = self.run_sync(self.out)
        self.assertEqual(report['conflicts'],[self.rel])
        self.assertEqual(self.lock.read_bytes(),(self.out/sync.LOCK).read_bytes())
        self.assertIn(b'<<<<<<< codex',(self.out/sync.PLUGIN/self.rel).read_bytes())

    def test_mapping_boundaries(self):
        for path in ('skills/../../bad','skills/.git/hooks/test','skills/bad:ads','skills/foo\\bar'):
            with self.assertRaises(ValueError):
                sync.mapping('cursor',path)
        self.assertIsNone(sync.mapping('cursor','skills/demo/test/fixture'))
        self.assertEqual(sync.mapping('denyer',sync.PLUGIN+self.rel),sync.PLUGIN+self.rel)
        self.assertIsNone(sync.mapping('denyer','installer/install.sh'))


if __name__ == '__main__':
    unittest.main()
