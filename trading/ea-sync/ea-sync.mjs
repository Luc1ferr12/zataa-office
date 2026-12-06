// Kirim data akun MT5 (ditulis EA ZaaMonitor ke Common\Files\zaa_ea_live.json) ke VPS → tab Trading → EA MT5 di web.
// Jalan di laptop lewat Task Scheduler "Zaa EA Sync" tiap 5 menit (ea-sync.vbs, tanpa jendela). Cuma baca file & SSH, nggak trading.
// Salinan yang dijalankan: C:\Users\<user>\zaa-ea-sync\ (di luar repo, biar nggak tergantung checkout mana yang lagi dipakai).
//   node ea-sync.mjs          # 1 kali kirim
import { readFileSync, writeFileSync, statSync, appendFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = join(process.env.APPDATA ?? '', 'MetaQuotes', 'Terminal', 'Common', 'Files', 'zaa_ea_live.json');
const HOSTS = ['zataa-vps', 'zataa-vps-443'];   // ~/.ssh/config (port 22 kadang diblok wifi → 443)
const log = (m) => appendFileSync(join(HERE, 'ea-sync.log'), `${new Date().toISOString()} ${m}\n`);

let raw;
try { raw = readFileSync(SRC, 'utf8'); } catch { log(`belum ada ${SRC} (EA ZaaMonitor belum dipasang?)`); process.exit(0); }
try { JSON.parse(raw); } catch { log('file JSON belum lengkap (lagi ditulis?), lewati'); process.exit(0); }
const ageMin = (Date.now() - statSync(SRC).mtimeMs) / 60e3;
const hash = createHash('sha1').update(raw).digest('hex');
const LAST = join(HERE, 'last.txt');
let last = ''; try { last = readFileSync(LAST, 'utf8'); } catch {}
if (last === hash) process.exit(0);   // nggak ada yang berubah (MT5 mati / pasar tutup) → nggak usah kirim

for (const h of HOSTS) {
  const r = spawnSync('ssh', ['-o', 'ConnectTimeout=10', '-o', 'BatchMode=yes', h,
    'mkdir -p ~/zataa-office/tmp && cat > ~/zataa-office/tmp/ea-live.json.part && mv ~/zataa-office/tmp/ea-live.json.part ~/zataa-office/tmp/ea-live.json'],
    { input: raw, encoding: 'utf8', timeout: 60_000 });
  if (r.status === 0) { writeFileSync(LAST, hash); if (ageMin > 10) log(`terkirim lewat ${h}, tapi file umurnya ${ageMin.toFixed(0)} menit (MT5 mati?)`); process.exit(0); }
  log(`gagal lewat ${h}: ${(r.stderr || r.error?.message || '').trim().slice(-160)}`);
}
process.exit(1);
