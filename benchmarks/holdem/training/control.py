"""Two numeric inputs, a fitted logistic regression, and the exact comparison."""
import json
import math
import re
import sys
from pathlib import Path

from experiment import read, report, validate


def features(row):
    # The two numbers come from the prompt as rendered, including its rounding.
    equity, price = re.findall(r"equity(?: including ties)?: ([\d.]+)%", row["state"])
    return float(equity) / 100, float(price) / 100, 1.0


def dot(w, x):
    return sum(a*b for a, b in zip(w, x))


def run(data):
    validate(data)
    w = [0.0, 0.0, 0.0]
    examples = [(features(r), int(r["expected"]["action"] == "Call")) for r in read(data, "train")]
    # Full-batch gradient descent minimizes log loss. No hand-crafted difference feature.
    for _ in range(300):
        grad = [0.0, 0.0, 0.0]
        for x, y in examples:
            error = 1 / (1 + math.exp(-dot(w, x))) - y
            for i in range(3):
                grad[i] += error*x[i]
        w = [a - 4*b/len(examples) for a, b in zip(w, grad)]
    result = {"coefficients": w}
    for split in ["validation", "test", "close"]:
        inputs = [features(row) for row in read(data, split)]
        result[split] = {
            "logistic": report(data, split, "".join("C" if dot(w,x)>0 else "F" for x in inputs)),
            "comparison": report(data, split, "".join("C" if e>p else "F" for e,p,_ in inputs)),
        }
    return result


if __name__ == "__main__":
    print(json.dumps(run(Path(sys.argv[1])), indent=2))
