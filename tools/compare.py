"""Compare an upstream Git archive or checkout to the pinned subtree. Never extracts or executes files."""
from pathlib import Path
import argparse, csv, hashlib, json, zipfile

def main():
    root = Path(__file__).resolve().parents[1]/"upstream"
    pin = json.loads((root/"pinned.json").read_text(encoding="utf8"))
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("source", type=Path, nargs="?", default=root/pin["archive"])
    source = cli.parse_args().source
    with (root/"inventory.tsv").open(encoding="utf8") as f:
        known = {r["path"]: r for r in csv.DictReader(f,delimiter="\t")}
    def digest(data):
        return hashlib.sha256(data).hexdigest()
    if source.is_dir():
        new = {p.relative_to(source).as_posix():digest(p.read_bytes())
               for p in source.rglob("*") if p.is_file() and not p.is_symlink()}
    else:
        with zipfile.ZipFile(source) as z:
            new = {f.filename:digest(z.read(f)) for f in z.infolist() if not f.is_dir()}
    if ".cursor-plugin/plugin.json" not in new:
        cli.error("请提供 pstack 子目录或以该目录内容为根的 Git ZIP。")
    changes = []
    for k in sorted(set(new) | set(known)):
        old = known.get(k,{})
        if new.get(k) == old.get("sha256"): continue
        status = "added" if not old else ("removed" if k not in new else "changed")
        changes.append([status,k,old.get("counterpart","unmapped")])
    print(json.dumps(dict(pinned=pin["commit"],files=len(new),changes=changes),indent=2,ensure_ascii=False))
    return int(bool(changes))

if __name__ == "__main__":
    raise SystemExit(main())
