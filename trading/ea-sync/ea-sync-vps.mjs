// MT5 di VPS (Wine, service zaa-mt5): salin data EA ZaaMonitor → tmp/ea-live.json (tab Trading → EA MT5 di web).
// Jalan tiap menit lewat zaa-ea-sync.timer. Cuma nimpa kalau datanya dari akun yang login dan lebih baru
// dari yang sudah ada (laptop masih boleh kirim juga; yang terbaru yang dipakai).
import { readFileSync, writeFileSync, renameSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SRC = process.env.EA_LIVE_SRC ||
  join(process.env.HOME, '.mt5/drive_c/users', process.env.USER || 'ubuntu', 'AppData/Roaming/MetaQuotes/Terminal/Common/Files/zaa_ea_live.json');
const DST = join(ROOT, 'tmp', 'ea-live.json');

let baru;
try { baru = JSON.parse(readFileSync(SRC, 'utf8')); } catch { process.exit(0); }   // belum ada / lagi ditulis
if (!baru.login || !baru.at) process.exit(0);                                       // MT5 belum login
let lama = {};
try { lama = JSON.parse(readFileSync(DST, 'utf8')); } catch {}
if ((lama.at || 0) >= baru.at) process.exit(0);
writeFileSync(DST + '.vps', JSON.stringify(baru));
renameSync(DST + '.vps', DST);
