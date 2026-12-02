// Cukup di-import (`import './net.mjs'`), berlaku untuk seluruh proses.
// Node 22 mencoba IPv4/IPv6 bergantian dan menyerah tiap percobaan setelah 250 ms. Koneksi VPS → api.telegram.org
// kadang lebih lambat dari itu, jadi fetch langsung gagal "fetch failed" (ETIMEDOUT 0,3 dtk), terutama upload video
// (3 Des 2026, submit Shorts #276 gagal 3×, lolos dengan 2,5 dtk). Semua skrip yang ngomong ke Telegram meng-import file ini.
import { setDefaultAutoSelectFamilyAttemptTimeout } from 'node:net';

setDefaultAutoSelectFamilyAttemptTimeout(2500);
