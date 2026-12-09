import sys, shutil
from pathlib import Path
ROOT = Path("/home/user/dalgubul-ai-note")
sys.path.insert(0, str(ROOT / "scripts"))
import hwpx_blocks as HB

class R:
    def __init__(s): s.B = []
    def T(s, t): s.B.append({"table": [[t]], "head": False})
    def H(s, t): s.B.append({"p": "h2", "segs": [[t, "h2"]]})
    def S(s, t): s.B.append({"p": "h3", "segs": [[t, "h3"]]})
    def O(s, t): s.B.append({"p": "body", "segs": [[t, "body"]]})
    def D(s, t): s.B.append({"p": "bullet", "segs": [[t, "bullet"]]})
    def N(s, t): s.B.append({"p": "note", "segs": [[t, "note"]]})
    def TB(s, rows, **k): s.B.append({"table": rows, "head": True, **k})
    def CH(s, chart, cap): s.B.append({"chart": chart, "caption": cap})
    def save(s, slug, draft_name):
        pub = ROOT / f"public/hwpx/{slug}.hwpx"
        HB.build_hwpx(s.B, pub, form=True, cover=False)
        dr = ROOT / f"docs/drafts/{draft_name}"
        shutil.copyfile(pub, dr)
        print(pub, pub.stat().st_size // 1024, "KB"); print(dr)

def f1(x): return f"{x:,.1f}"
def pct(a, b): return f"{a / b * 100:.1f}%"
def chg(a, b): return f"{(a / b - 1) * 100:+.1f}%"
