"""Fetch only the public data files for the pinned English checkpoint."""
import argparse
from pathlib import Path
import shutil
import urllib.request

from experiment import BASE, CHECKSUMS, verify


def fetch(folder):
    for name, digest in CHECKSUMS.items():
        target = folder / name
        if not target.exists():
            print("Downloading", name, flush=True)
            target.parent.mkdir(parents=True, exist_ok=True)
            tmp = target.with_suffix(".part")
            url = f"https://huggingface.co/convaiinnovations/laya/resolve/{BASE}/{name}"
            with urllib.request.urlopen(url, timeout=90) as stream, tmp.open("wb") as out:
                shutil.copyfileobj(stream, out)
            verify(folder, {str(tmp.relative_to(folder)): digest})
            tmp.replace(target)
        else:
            verify(folder, {name: digest})
    print("Verified", BASE)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("folder", type=Path)
    fetch(p.parse_args().folder)
