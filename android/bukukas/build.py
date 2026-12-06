"""Build APK Buku Kas tanpa Gradle/Android Studio: aapt2 → javac → d8 → zip → zipalign → apksigner.
Butuh: Android SDK (build-tools + platform) & JDK 17. Pakai:  python android/bukukas/build.py
Hasil: android/bukukas/build/BukuKas.apk + salinan ke docs/uang/BukuKas.apk (link download di GitHub Pages).
Kunci tanda tangan di ~/.android/bukukas.jks (+ .pass) — DI LUAR repo, backup! Kunci beda = APK nggak bisa update, harus uninstall dulu.
"""
import os, sys, glob, shutil, secrets, subprocess, time, zipfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
OUT = HERE / 'build'
SDK = Path(os.environ.get('ANDROID_HOME') or os.environ.get('ANDROID_SDK_ROOT') or Path(os.environ['LOCALAPPDATA']) / 'Android' / 'Sdk')
BT = sorted((SDK / 'build-tools').iterdir())[-1]
JAR = sorted((SDK / 'platforms').iterdir())[-1] / 'android.jar'
EXE = '.exe' if os.name == 'nt' else ''
BAT = '.bat' if os.name == 'nt' else ''
KS = Path.home() / '.android' / 'bukukas.jks'
PASS = KS.with_suffix('.pass')
VERSION = '1.0'
CODE = int(time.time() // 60) - 29_000_000   # naik terus tiap build (menit), biar APK baru bisa nimpa yang lama


def run(*cmd):
    shown = ['***' if i and str(cmd[i - 1]).endswith('pass') else str(c) for i, c in enumerate(cmd)]   # jangan cetak password
    print('>', ' '.join(shown)[:160])
    subprocess.run([str(c) for c in cmd], check=True, shell=False)


def main():
    if OUT.exists():
        shutil.rmtree(OUT)
    (OUT / 'gen').mkdir(parents=True)
    (OUT / 'classes').mkdir()

    run(BT / f'aapt2{EXE}', 'compile', '--dir', HERE / 'res', '-o', OUT / 'res.zip')
    run(BT / f'aapt2{EXE}', 'link', '-o', OUT / 'base.apk', '-I', JAR, '--manifest', HERE / 'AndroidManifest.xml',
        '--java', OUT / 'gen', '--min-sdk-version', '26', '--target-sdk-version', '34',
        '--version-code', CODE, '--version-name', VERSION, OUT / 'res.zip')

    srcs = glob.glob(str(HERE / 'src' / '**' / '*.java'), recursive=True) + glob.glob(str(OUT / 'gen' / '**' / '*.java'), recursive=True)
    run('javac', '-nowarn', '-Xlint:-options', '-source', '11', '-target', '11', '-encoding', 'UTF-8', '-cp', JAR, '-d', OUT / 'classes', *srcs)
    classes = glob.glob(str(OUT / 'classes' / '**' / '*.class'), recursive=True)
    subprocess.run([str(BT / f'd8{BAT}'), '--release', '--min-api', '26', '--lib', str(JAR), '--output', str(OUT), *classes], check=True, shell=(os.name == 'nt'))

    # tambah classes.dex ke APK (entri lama disalin apa adanya: resources.arsc wajib tetap tidak dikompres)
    with zipfile.ZipFile(OUT / 'base.apk') as zin, zipfile.ZipFile(OUT / 'unsigned.apk', 'w') as zout:
        for it in zin.infolist():
            zout.writestr(it, zin.read(it.filename), compress_type=it.compress_type)
        zout.write(OUT / 'classes.dex', 'classes.dex', compress_type=zipfile.ZIP_DEFLATED)
    run(BT / f'zipalign{EXE}', '-f', '-p', '4', OUT / 'unsigned.apk', OUT / 'aligned.apk')

    if not KS.exists():
        KS.parent.mkdir(parents=True, exist_ok=True)
        PASS.write_text('k' + secrets.token_hex(16))
        run('keytool', '-genkeypair', '-keystore', KS, '-alias', 'bukukas', '-keyalg', 'RSA', '-keysize', '2048', '-validity', '10000',
            '-storepass', PASS.read_text(), '-keypass', PASS.read_text(), '-dname', 'CN=Buku Kas, O=Zaa Office, C=ID')
        print(f'!! kunci tanda tangan baru: {KS} (+ {PASS.name}) - backup dua file ini')
    apk = OUT / 'BukuKas.apk'
    subprocess.run([str(BT / f'apksigner{BAT}'), 'sign', '--ks', str(KS), '--ks-key-alias', 'bukukas', '--ks-pass', f'file:{PASS}', '--out', str(apk), str(OUT / 'aligned.apk')], check=True, shell=(os.name == 'nt'))
    subprocess.run([str(BT / f'apksigner{BAT}'), 'verify', str(apk)], check=True, shell=(os.name == 'nt'))
    shutil.copy(apk, ROOT / 'docs' / 'uang' / 'BukuKas.apk')
    print(f'OK {apk} ({apk.stat().st_size // 1024} KB, versi {VERSION} / {CODE}) -> docs/uang/BukuKas.apk')


if __name__ == '__main__':
    sys.exit(main())
