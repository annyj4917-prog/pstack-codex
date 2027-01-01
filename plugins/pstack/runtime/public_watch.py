"""Read-only fallback for public GitHub PRs. No credentials, writes or merge verdict."""
import argparse
import json
import re
import sys
import time
import urllib.request


def fetch(path):
    req = urllib.request.Request('https://api.github.com/repos/' + path, headers={
        'Accept': 'application/vnd.github+json', 'User-Agent': 'pstack-codex/2'})
    with urllib.request.urlopen(req, timeout=15) as response:
        return json.load(response)


def sample(repo, pr, get=fetch):
    path = f'{repo}/pulls/{pr}'
    start = get(path)
    head = start['head']['sha']
    if not re.fullmatch('[a-f0-9]{40}', head):
        raise ValueError('Invalid PR head')
    prefix = f'{repo}/commits/{head}'
    runs = get(prefix + '/check-runs?per_page=100')
    status = get(prefix + '/status?per_page=100')
    end = get(path)
    result = dict(repo=repo, pr=pr, state=end['state'], merged=end.get('merged'),
                  head=head, complete=False, ci='unknown', mergeVerdict=None)
    if end['head']['sha'] != head or end['base']['sha'] != start['base']['sha']:
        return dict(result, ci='stale', latest=end['head']['sha'])
    jobs = runs['check_runs']
    statuses = status['statuses']
    result.update(base=end['base']['sha'], draft=end.get('draft'),
                  complete=len(jobs) == runs['total_count'] and len(statuses) == status['total_count'],
                  checks=[(j['name'], j['conclusion'] or j['status']) for j in jobs],
                  statuses=[(s['context'], s['state']) for s in statuses])
    failed = {'failure', 'timed_out', 'action_required', 'cancelled', 'stale', 'startup_failure'}
    if any(j['conclusion'] in failed for j in jobs) or any(s['state'] in ('error','failure') for s in statuses):
        result['ci'] = 'failure'
    elif any(j['status'] != 'completed' for j in jobs) or any(s['state']=='pending' for s in statuses):
        result['ci'] = 'pending'
    elif (result['complete'] and all(j['conclusion'] in ('success','neutral','skipped') for j in jobs)
          and all(s['state']=='success' for s in statuses) and
          (statuses or any(j['conclusion']=='success' for j in jobs))):
        result['ci'] = 'passed'
    return result


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('repo')
    p.add_argument('pr', type=int)
    p.add_argument('--timeout', type=int, default=300)
    p.add_argument('--interval', type=int, default=60)
    p.add_argument('--once','--status-only', action='store_true')
    p.add_argument('--until-action', action='store_true', help='Stop on observed failure (1) or visible CI success (0)')
    a = p.parse_args()
    if (not re.fullmatch(r'[A-Za-z0-9][\w.-]*/[A-Za-z0-9._-]+', a.repo, re.ASCII)
            or a.repo.split('/')[1] in ('.','..') or a.pr < 1 or a.timeout < 1 or a.interval < 5):
        p.error('Expected OWNER/REPO PR, positive timeout and interval >= 5 seconds')
    until = time.monotonic() + a.timeout
    while time.monotonic() < until:
        try:
            event = sample(a.repo, a.pr)
        except (OSError, KeyError, ValueError, TypeError) as error:
            print(json.dumps({'error':str(error), 'ci':'unknown'}), file=sys.stderr)
            return 2
        print(json.dumps(event, ensure_ascii=True), flush=True)
        if a.once or (event['state'] == 'closed' and event['ci'] != 'stale'):
            return 0
        if a.until_action and event['ci'] in ('failure','passed'):
            return int(event['ci']=='failure')
        time.sleep(max(0, min(a.interval, until - time.monotonic())))
    return 3


if __name__ == '__main__':
    sys.exit(main())
