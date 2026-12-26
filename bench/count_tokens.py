# /// script
# requires-python = ">=3.10"
# dependencies = ["tiktoken==0.12.0"]
# ///
"""Count exact text segments in one tokenizer process per benchmark run."""

import json
import sys

import tiktoken


if tiktoken.__version__ != "0.12.0":
    sys.exit("Expected tiktoken==0.12.0 for reproducible counts.")

texts = json.load(sys.stdin.buffer)
counts = {}
for name in ("o200k_base", "cl100k_base"):
    enc = tiktoken.get_encoding(name)
    counts[name] = [len(enc.encode_ordinary(text)) for text in texts]
json.dump({"tiktoken": tiktoken.__version__, "counts": counts}, sys.stdout)
