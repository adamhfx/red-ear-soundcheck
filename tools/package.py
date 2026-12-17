"""Build a deterministic WordPress release ZIP and print the plugin version."""
from pathlib import Path
import re
import zipfile

root = Path(__file__).resolve().parents[1]
slug = 'redear-experiments'
plugin = root / slug
main = (plugin / (slug + '.php')).read_text(encoding='utf8')
version = re.search(r'^\s*\* Version: (\d+\.\d+\.\d+)\s*$', main, re.M)[1]
if f"const VERSION = '{version}';" not in main:
    raise SystemExit("The plugin header must match the VERSION constant.")
files = ['redear-experiments.php','uninstall.php','includes/api.php','includes/palette.php','includes/storage.php',
         'includes/updates.php','assets/admin.js','assets/visitor.js','assets/variant.js',
         'assets/admin.css','assets/prompt.js','assets/prompt.css','assets/soundcheck.png','README.md']
out = root / 'dist'
out.mkdir(exist_ok=True)
with zipfile.ZipFile(out / 'red-ear-soundcheck.zip', 'w') as archive:
    for name in files:
        source = (root if name == 'README.md' else plugin) / name
        data = source.read_bytes()
        if name.endswith('.png'):
            if not data.startswith(b'\x89PNG\r\n\x1a\n'):
                raise SystemExit('Missing logo')
        else:
            data = data.replace(b'\r\n', b'\n')
            if name == 'README.md':
                data = data.replace(b'docs/soundcheck-header.svg', b'assets/soundcheck.png')
        info = zipfile.ZipInfo(slug + '/' + name, (2026, 1, 1, 0, 0, 0))
        info.external_attr = 0o100644 << 16
        archive.writestr(info, data, zipfile.ZIP_DEFLATED, compresslevel=9)
print(version)
