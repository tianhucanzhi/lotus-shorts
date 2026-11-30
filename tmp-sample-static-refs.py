import json
import re
from pathlib import Path

g = json.loads(Path(r"F:\LLM\my_project\lotus-shorts\backend\assets\canvas-samples\chi-xie-rusong\graph.json").read_text(encoding="utf-8"))
text = json.dumps(g, ensure_ascii=False)
urls = sorted(set(re.findall(r"/static/[A-Za-z0-9._/-]+", text)))
print("count", len(urls))
for u in urls:
    print(u)

# also check poster sibling refs
for u in urls:
    if u.endswith(".mp4"):
        poster = u[:-4] + "_poster.jpg"
        print("poster in graph?", poster, poster in text)
