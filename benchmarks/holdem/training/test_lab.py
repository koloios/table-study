"""Dependency-free dataset, notebook and evaluation checks. Python 3.11+."""
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

import control
from colab_report import BASE, pair_results
from evidence import audit
from experiment import HERE, metrics, passes_standard_gate, read, report, validate
from notebook import build


class Lab(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.work = tempfile.TemporaryDirectory()
        cls.addClassCleanup(cls.work.cleanup)
        cls.data = Path(cls.work.name) / "original"
        subprocess.run(["node", HERE / "generate.cjs", cls.data], check=True, stdout=subprocess.DEVNULL)
        validate(cls.data)

    def test_pair_scores_and_gates(self):
        perfect = "".join(row["expected"]["action"][0] for row in read(self.data, "test"))
        wrong = perfect.translate(str.maketrans("CF", "FC"))
        for errors, change, passed in [(0, 0, True), (20, 0, True), (21, 0, False), (0, 11, False)]:
            normal = wrong[:errors] + perfect[errors:]
            rev = wrong[:errors+change] + perfect[errors+change:]
            result = report(self.data, "test", normal, rev)
            self.assertEqual(result["pairs_correct"], 500-(errors+1)//2)
            self.assertEqual(result["order_changes"], change)
            self.assertEqual(passes_standard_gate(result), passed)
        with self.assertRaises(ValueError):
            metrics([{}, {}], "CX")
        with self.assertRaises(ValueError):
            metrics([{}, {}], "C")

    def test_control(self):
        stats = control.run(self.data)
        for split, size in [("validation", 500), ("test", 1000), ("close", 500)]:
            self.assertEqual(stats[split]["comparison"]["correct"], size)
            self.assertEqual(stats[split]["comparison"]["mean_lost_bb"], 0)
        self.assertEqual(stats["test"]["logistic"]["correct"], 1000)
        self.assertEqual(stats["close"]["logistic"]["correct"], 498)

    def test_local_predictions(self):
        audit(self.data, json.loads((HERE / "pilot-results.json").read_text()))

    def test_colab_saved_outputs(self):
        # The notebook retained full-prompt aggregates and per-row compact outputs.
        saved = json.loads((HERE / "colab-results.json").read_text())
        summary = saved["summary"]
        self.assertEqual(summary["revision"], BASE)
        self.assertEqual(summary["passes_standard_gate"], passes_standard_gate(summary["test"]))
        for name in ("close", "test"):
            spots = json.loads((self.data / f"{name}.audit.json").read_text())
            full = summary[name]
            for group in [full, full["reversed"]]:
                self.assertEqual(group["rows"], len(spots))
                for field in ("street", "change"):
                    self.assertEqual(sum(v[0] for v in group[field].values()), group["correct"])
                    for value, (_, total) in group[field].items():
                        self.assertEqual(total, sum(s[field] == value for s in spots))
                both_wrong = len(spots)//2 + group["pairs_correct"] - group["correct"]
                self.assertGreaterEqual(both_wrong, 0)
                self.assertLessEqual(both_wrong + group["pairs_correct"], len(spots)//2)
            gap = abs(full["calls"] - full["reversed"]["calls"])
            self.assertGreaterEqual(full["order_changes"], gap)
            self.assertEqual((full["order_changes"]-gap) % 2, 0)
        self.assertEqual(len(saved["probe"]), 4)
        for name, picks in saved["probe"].items():
            self.assertEqual(pair_results(spots[:256], picks), saved["comparison"][name])

    def test_order_swap_preserves_labels(self):
        for a, b in zip(read(self.data, "test"), read(self.data, "test", True), strict=True):
            self.assertEqual(a["expected"], b["expected"])
            self.assertEqual(a["state"], b["state"])
            self.assertEqual(list(a["questions"]["action"]["criteria"]),
                             list(reversed(b["questions"]["action"]["criteria"])))

    def test_notebook_roundtrip_offline(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            context = dict(root=root, json=json, py=sys.executable,
                           call=lambda *args: subprocess.run(args, cwd=root, check=True))
            notebook = json.loads(json.dumps(build(self.data)))
            for cell in notebook["cells"]:
                if cell["cell_type"] != "code":
                    continue
                code = "".join(cell["source"])
                compiled = compile(code, cell["id"], "exec")
                # Only the generated source and dataset cells are run, offline.
                if code.startswith(("(root / ", "import base64, zlib")):
                    exec(compiled, context)
            for name in ["experiment.py", "control.py", "fetch.py", "full.py", "probe.py"]:
                self.assertEqual((root / name).read_bytes(), (HERE / name).read_bytes())
            validate(root / "data")
            (root / "data/train.jsonl").write_text("broken")
            with self.assertRaises(ValueError):
                validate(root / "data")


if __name__ == "__main__":
    unittest.main()
