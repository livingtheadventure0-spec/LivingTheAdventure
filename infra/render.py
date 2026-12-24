"""Prints stack.yaml with the CloudFront programs (*.js) put inside it."""
import json
import re
from pathlib import Path

here = Path(__file__).parent
print(re.sub(r'"@@([\w.-]+)@@"', lambda m: json.dumps((here / m[1]).read_text()), (here / "stack.yaml").read_text()))
