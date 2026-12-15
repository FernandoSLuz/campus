"""Python 3 host with a private pipe and standard library only."""
import json
from pathlib import Path
import subprocess
import time

campus = Path(__file__).resolve().parents[2] / "bin" / "campus.mjs"
workspace = {
    "version": 1, "name": "Trail Log",
    "sessions": [{"id": "survey", "title": "Check the route", "status": "running"}],
}

with subprocess.Popen(
    ["node", str(campus), "snapshot", "-", "--mode", "flight", "--pack", "orbital"],
    stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, encoding="utf-8"
) as viewer:
    try:
        print(json.dumps(workspace), file=viewer.stdin, flush=True)
        ready = json.loads(viewer.stdout.readline())
        print(ready["url"], flush=True)
        time.sleep(6)
        workspace["sessions"][0]["status"] = "approval"
        print(json.dumps(workspace), file=viewer.stdin, flush=True)
        viewer.wait()
    except KeyboardInterrupt:
        pass
    finally:
        viewer.stdin.close()  # EOF releases the viewer and its port.
