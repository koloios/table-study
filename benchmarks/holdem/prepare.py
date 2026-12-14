"""Fetch pinned public artifacts outside the site. No package scripts run."""
import argparse
import base64
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import tarfile

here = Path(__file__).resolve().parent
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("directory", type=Path)
parser.add_argument("--offline", action="store_true", help="verify existing downloads only")
args = parser.parse_args()
cache = args.directory.resolve()
if here.parents[1] in (cache, *cache.parents):
    parser.error("Choose a cache outside the repository")
manifest = json.loads((here / "files.json").read_text())


def fetch(name, url, digest, algorithm="sha256"):
    dest = cache / name
    dest.parent.mkdir(parents=True, exist_ok=True)
    temp = dest.with_suffix(dest.suffix + ".part")
    check = dest if dest.exists() else temp
    if check == temp:
        if args.offline:
            raise FileNotFoundError(dest)
        print("Downloading", name, flush=True)
        subprocess.run(["curl", "-fsSL", "--retry", "2", "--proto", "=https",
                        url, "-o", str(temp)], check=True)
    h = hashlib.new(algorithm)
    with check.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            h.update(block)
    if h.digest() != digest:
        raise ValueError(f"Checksum mismatch for {check}")
    if check == temp:
        check.replace(dest)
    return dest


for k, model in manifest["weights"].items():
    base = "https://huggingface.co/{repo}/resolve/{revision}/".format(**model)
    for name, sha in model["files"].items():
        fetch(k + "/" + name, base + name, bytes.fromhex(sha))

for k, dep in manifest["dependencies"].items():
    algo, checksum = dep["integrity"].split("-", 1)
    archive = fetch(k + ".tgz", dep["url"], base64.b64decode(checksum), algo)
    with tarfile.open(archive) as package:
        for member in package:
            path = Path(member.name)
            if not member.isfile() or path.parts[0] != "package" or ".." in path.parts:
                continue
            dest = cache / k / path.relative_to("package")
            if cache not in dest.resolve().parents:
                raise ValueError(dest)
            dest.parent.mkdir(parents=True, exist_ok=True)
            with package.extractfile(member) as src, dest.open("wb") as dst:
                shutil.copyfileobj(src, dst)
print("Verified browser dependencies and model files in", cache)
