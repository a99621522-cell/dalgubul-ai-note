import sys
from pathlib import Path
ROOT = Path("/home/user/dalgubul-ai-note")
sys.path.insert(0, str(ROOT / "scripts"))
import hwpx_blocks as HB
B = []
def T(t): B.append({"table": [[t]], "head": False})
def H(t): B.append({"p": "h2", "segs": [[t, "h2"]]})
def S(t): B.append({"p": "h3", "segs": [[t, "h3"]]})
def O(t): B.append({"p": "body", "segs": [[t, "body"]]})
def D(t): B.append({"p": "bullet", "segs": [[t, "bullet"]]})
def N(t): B.append({"p": "note", "segs": [[t, "note"]]})
def TB(rows, **k): B.append({"table": rows, "head": True, **k})
def CH(chart, cap): B.append({"chart": chart, "caption": cap})
def build(slug, draft):
    outs = [ROOT / "public/hwpx" / f"{slug}.hwpx", ROOT / "docs/drafts" / draft]
    for o in outs:
        HB.build_hwpx(B, o, form=True, cover=False); print(o, o.stat().st_size)
