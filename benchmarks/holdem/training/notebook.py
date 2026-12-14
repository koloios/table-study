"""Build a self-contained Colab notebook. Only the synthetic data is compressed."""
import argparse
import base64
import json
from pathlib import Path
import textwrap
import zlib

from experiment import HERE, validate


def build(data):
    validate(data)
    cells = []

    def cell(kind, text):
        block = dict(cell_type=kind, id=f"table-study-{len(cells):02}", metadata={},
                     source=text.strip().splitlines(keepends=True))
        if kind == "code":
            block.update(execution_count=None, outputs=[])
        cells.append(block)

    def md(s):
        cell("markdown", s)

    def code(s):
        cell("code", s)

    md("""# Table Study · A first Hold’em fine-tune
Can Laya compare two percentages reliably inside a full poker prompt?

Every decision is a heads-up postflop call or fold against an all-in. The prompt gives both
equity and price. Passing this test says nothing about reading a real opponent or choosing bet sizes.

**Use a fresh Colab GPU runtime.** Run all cells for a 32-row smoke test. For the full experiment,
set `RUN_FULL` below to `True` after checking the smoke result and rerun from that cell.
The notebook uses only the included synthetic deals, public packages and a pinned public English
checkpoint. It does not mount Drive or publish anything. Local runtime storage disappears on reset.
Allow several GB of space, including a separate 843 MB smoke checkpoint.
""")
    code('''import json, pathlib, subprocess, sys, tempfile
root = pathlib.Path(tempfile.mkdtemp(prefix="table-study-"))
def call(*args):
    with subprocess.Popen([str(a) for a in args], cwd=root, stdout=subprocess.PIPE,
                          stderr=subprocess.STDOUT, text=True, bufsize=1) as proc:
        for line in proc.stdout:
            print(line, end="", flush=True)
        if proc.wait():
            raise subprocess.CalledProcessError(proc.returncode, proc.args)
print("Workspace", root)
call("nvidia-smi", "--query-gpu=name,memory.total,memory.free", "--format=csv")
assert sys.version_info >= (3, 11), "Use a Python 3.11+ runtime"''')
    md("""## Set up an isolated trainer
Keep Colab's CUDA build of PyTorch. Install the trainer in a temporary virtual environment.
The training scripts below are plain Python and can be inspected before execution.""")
    code('''call(sys.executable, "-m", "venv", "--system-site-packages", "--without-pip", "env")
py = root / "env/bin/python"
requirements = ''' + repr((HERE / "requirements.txt").read_text().splitlines()) + '''
call(py, "-m", "pip", "install", "--quiet", *requirements)
call(py, "-c", "import torch, laya; print(torch.__version__, laya.__version__); assert torch.cuda.is_available()")''')
    for file in ["experiment.py", "control.py", "fetch.py", "full.py", "probe.py"]:
        body = (HERE / file).read_text()
        if "'''" in body:
            raise ValueError("Unexpected quote in source")
        code(f"(root / {file!r}).write_text(r'''{body}''')")
    md("""## Restore and verify the fixed dataset
The next cell contains compressed JSON data only. Run it without editing. Each pair uses the
same cards and changes the price or range. All variants stay in the same split.
There are 5,000 training rows, 500 calibration rows, 1,000 standard test rows and 500 close calls.""")
    manifest = json.loads((HERE / "manifest.json").read_text())
    inputs = {name: (data / name).read_text() for name in manifest["sha256"]}
    payload = base64.b64encode(zlib.compress(json.dumps(inputs, ensure_ascii=False).encode(), 9)).decode()
    code('''import base64, zlib
manifest = ''' + repr(manifest) + '''
(root / "manifest.json").write_text(json.dumps(manifest))
dataset = root / "data"
dataset.mkdir(exist_ok=True)
payload = """\n''' + "\n".join(textwrap.wrap(payload, 128)) + '''
"""
values = json.loads(zlib.decompress(base64.b64decode(payload)))
for name in manifest["sha256"]:
    (dataset / name).write_text(values[name])
call(py, "-c", "from experiment import validate, Path; validate(Path('data'))")
print("Dataset verified")''')
    cells[-1]["metadata"]["jupyter"] = {"source_hidden": True}
    md("""## Establish the comparison
A fitted three-parameter classifier sees only the two displayed numbers. The direct comparison
is the arithmetic reference. The two integers for each street and change are correct and total.""")
    code('''call(py, "control.py", dataset)''')
    md("""## Verify a real parameter update
Download the pinned checkpoint and verify its file hashes. Train on 32 examples, save, reload,
then score 16 validation examples. Use the printed peak memory to size the full run.
If CUDA runs out of memory, reduce `MICRO` to 2 or 1 and rerun this cell.""")
    code('''MICRO = 4
def run_trial(full):
    trial = pathlib.Path(tempfile.mkdtemp(dir=root, prefix="full-" if full else "smoke-"))
    flags = ["--full"] if full else []
    call(py, "full.py", dataset, "base", trial, "--micro", MICRO, *flags)
    return trial
call(py, "fetch.py", "base")
smoke = run_trial(False)
print("Smoke test saved in", smoke)''')
    md("""## Train and evaluate
Four epochs use shuffled answer orders, an effective batch of 16, and 1,252 optimizer updates.
Only validation hands set the calibration temperatures. A passing result needs 98% correct and
95% of pairs fully correct in **both** orders, with at most 1% changing action after reversal.
Close calls are reported separately. Each epoch saves weights in `latest` on the temporary
runtime. Those weights omit optimizer state. Keep the final summary before leaving Colab.""")
    code('''RUN_FULL = False
if RUN_FULL:
    assert (smoke / "summary.json").is_file()
    result = run_trial(True)
    print("Results", result)
    for split in ["test", "close"]:
        print(split, (result / (split + ".txt")).read_text())
else:
    print("Smoke test only. Set RUN_FULL to True here to start the full experiment.")''')
    md("""## Check wording sensitivity and save results locally
On the first 256 standard cases, compare the original and tuned checkpoint using two shorter
questions in both menu orders. This is exploratory. The pass criteria use the full prompts.
The small report includes predictions and metrics. Enable the optional checkpoint download only
if you want to keep the model for further offline tests. Neither file goes to GitHub.""")
    code('''SAVE_MODEL = False
if RUN_FULL:
    call(py, "probe.py", result)
    from google.colab import files
    import zipfile, shutil
    archive = result / "holdem-results.zip"
    with zipfile.ZipFile(archive, "w") as z:
        for name in ["summary.json", "test.txt", "close.txt", "probe.json", "model/rl_agent_config.json"]:
            z.write(result / name, name)
    files.download(str(archive))
    if SAVE_MODEL:
        files.download(shutil.make_archive(str(result / "holdem-model"), "zip", result / "model"))''')
    return dict(nbformat=4, nbformat_minor=5, cells=cells,
                metadata=dict(accelerator="GPU", kernelspec=dict(name="python3", display_name="Python 3"),
                              language_info=dict(name="python")))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("data", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    notebook = build(args.data)
    for c in notebook["cells"]:
        if c["cell_type"] == "code":
            compile("".join(c["source"]), c["id"], "exec")
    args.output.write_text(json.dumps(notebook, ensure_ascii=False, indent=1) + "\n")
