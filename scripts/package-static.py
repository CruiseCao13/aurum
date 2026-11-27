"""Package the built static PWA after verifying the deployment allowlist."""
from pathlib import Path
import re
import sys
from zipfile import ZipFile, ZIP_DEFLATED, ZipInfo

ROOT = Path("dist").resolve()
STATIC = {
    "index.html", "sw.js", "manifest.webmanifest", "icon-180.png", "icon-192.png", "icon-512.png",
    "brand/meridian.png", "brand/hallmark.png", "brand/bearing.png", "statement-template.csv",
    "samples/round3-bank.csv", "samples/round3-payroll.json", "samples/round3-balance.json",
    "licenses/pdfjs.txt", "licenses/fflate.txt", "licenses/bank-statement-parser.txt", "licenses/actual-budget.txt",
}
ASSET = re.compile(r"assets/[A-Za-z0-9_.-]+-[A-Za-z0-9_-]{8,}\.(?:js|mjs|css)")


def create(destination, *, private=False):
    required = STATIC - {"sw.js"} if private else STATIC
    files = {}
    for path in ROOT.rglob("*"):
        if path.is_symlink():
            raise ValueError(f"Unexpected link in static build: {path.name}")
        if not path.is_file():
            continue
        name = path.relative_to(ROOT).as_posix()
        if name not in required and not ASSET.fullmatch(name):
            raise ValueError(f"Unexpected file in static build: {name}")
        files[name] = path
    if not required <= files.keys() or not any("pdf.worker" in name for name in files):
        raise ValueError("Incomplete build. Run npm run build:incremental for --private, or npm run build.")
    for name in required - {"index.html", "sw.js"}:
        if files[name].read_bytes() != (Path("public") / name).read_bytes():
            raise ValueError(f"Unexpected contents for {name}")
    destination.parent.mkdir(parents=True, exist_ok=True)
    with ZipFile(destination, "w", ZIP_DEFLATED, compresslevel=9) as archive:
        for name, path in sorted(files.items()):
            info = ZipInfo(name)
            info.external_attr = 0o644 << 16
            archive.writestr(info, path.read_bytes(), ZIP_DEFLATED)
    with ZipFile(destination) as archive:
        if archive.testzip() or set(archive.namelist()) != files.keys():
            raise ValueError("Archive verification failed")
    print(f"{len(files)} static files; index.html at archive root; {destination.stat().st_size} bytes")


if __name__ == "__main__":
    args = sys.argv[1:]
    if len(args) != 1 and (len(args) != 2 or args[1] != "--private"):
        sys.exit("Usage: python scripts/package-static.py path/to/aurum.zip [--private]")
    create(Path(args[0]).resolve(), private=len(args) == 2)
