//+------------------------------------------------------------------+
//| ZaaGbpJpy.mq5 — dua aturan BUY GBPJPY jam tetap (video tradebydata)|
//|                                                                  |
//| Aturan = SENIN (artikel MQL5 "Buy GBPJPY Every Monday"):          |
//|   BUY Senin 16:00 WIB → TUTUP Selasa 04:00 WIB                   |
//|   musim panas AS (Minggu ke-2 Mar – Minggu ke-1 Nov): 15:00→03:00|
//| Aturan = MALAM (penelitian Jiang, "Currency Returns in Different |
//|   Time Zones"): BUY Senin–Jumat 22:00 WIB → TUTUP 04:00 WIB       |
//|   musim panas AS: 21:00→03:00                                    |
//| Tanpa SL & TP, 1 posisi per hari. Backtest 2015–Nov 2026 (Des 2026)|
//| per 0,01 lot: SENIN +$343 (10/12 tahun untung, PF 1,31),          |
//| MALAM +$332 (9/12 tahun, PF 1,08).                               |
//|                                                                  |
//| Pasang: tempel di chart GBPJPY (Exness: GBPJPYm), timeframe bebas,|
//| pilih Aturan di input. Mau dua aturan bareng → tempel di 2 chart   |
//| GBPJPY, magic otomatis beda. MT5 harus nyala dari jam masuk sampai |
//| jam tutup. MT5 mati pas jam masuk → hari itu dilewati; mati pas    |
//| jam tutup → ditutup begitu nyala lagi. Jam dari GMT (jam Windows   |
//| harus benar).                                                    |
//+------------------------------------------------------------------+
#property copyright "Zaa Office"
#property version   "1.00"
#property strict
#include <Trade/Trade.mqh>

enum ATURAN { SENIN = 0, MALAM = 1 };
input ATURAN Aturan           = SENIN;  // SENIN = Senin 16:00→Selasa 04:00 · MALAM = Sen–Jum 22:00→04:00
input double Lot              = 0.01;   // modal Rp1jt → 0,01
input int    JendelaMasukMenit= 5;      // boleh masuk sampai X menit setelah jam masuk
input int    DaruratSLpip     = 0;      // 0 = tanpa SL (sesuai aturan). Isi mis. 300 buat rem darurat
input int    MaxSpreadPip     = 5;      // jangan masuk kalau spread > X pip (0 = abaikan)
input bool   NotifHP          = true;   // push notif ke MetaTrader HP
input ulong  MagicDasar       = 20261210; // magic = MagicDasar + Aturan
input bool   LaporTelegram    = true;   // laporan habis posisi ditutup ke bot trading
input string FileTelegram     = "zaa_tg.txt"; // Common\Files: baris 1 token bot, baris 2 chat id
input double KursUSDIDR       = 18400;
// Telegram butuh izin: Tools → Options → Expert Advisors → "Allow WebRequest" + https://api.telegram.org

CTrade trade;
const int WIB = 7 * 3600;
ulong Magic;

datetime NowWib() { return TimeGMT() + WIB; }
string NamaAturan() { return Aturan == SENIN ? "GBPJPY Senin" : "GBPJPY malam"; }
int LamaMenit() { return Aturan == SENIN ? 720 : 360; }
// musim panas AS: Minggu ke-2 Maret s/d Minggu ke-1 November (dicek pakai tanggal WIB hari masuk)
int MingguKe(int y, int m, int n) { MqlDateTime t; TimeToStruct(StringToTime(StringFormat("%04d.%02d.01", y, m)), t); return 1 + (7 - t.day_of_week) % 7 + (n - 1) * 7; }
bool MusimPanasAS(datetime wib) {
   MqlDateTime t; TimeToStruct(wib, t);
   datetime d = StringToTime(StringFormat("%04d.%02d.%02d", t.year, t.mon, t.day));
   datetime a = StringToTime(StringFormat("%04d.03.%02d", t.year, MingguKe(t.year, 3, 2)));
   datetime b = StringToTime(StringFormat("%04d.11.%02d", t.year, MingguKe(t.year, 11, 1)));
   return d >= a && d < b;
}
int JamMasuk(datetime wib) { return (Aturan == SENIN ? 16 : 22) - (MusimPanasAS(wib) ? 1 : 0); }
bool HariAktif(datetime wib) {
   MqlDateTime t; TimeToStruct(wib, t);
   if (Aturan == SENIN) return t.day_of_week == 1;
   return t.day_of_week >= 1 && t.day_of_week <= 5;
}
string Kunci() { return "ZaaGJ_" + _Symbol + "_" + (string)Magic; }
long TanggalKey(datetime wib) { MqlDateTime t; TimeToStruct(wib, t); return t.year * 10000 + t.mon * 100 + t.day; }
datetime JamMasukHari(datetime wib) { MqlDateTime t; TimeToStruct(wib, t); return StringToTime(StringFormat("%04d.%02d.%02d %02d:00", t.year, t.mon, t.day, JamMasuk(wib))); }

void Lapor(string pesan) {
   Print(pesan);
   if (NotifHP && !MQLInfoInteger(MQL_TESTER)) SendNotification("Zaa " + NamaAturan() + ": " + pesan);
}

// ---------------------------------------------------------------- Telegram (bot trading, Selena)
string UrlEnc(string s) {
   uchar b[]; int n = StringToCharArray(s, b, 0, WHOLE_ARRAY, CP_UTF8) - 1;
   string o = "";
   for (int i = 0; i < n; i++) {
      uchar c = b[i];
      if ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '-' || c == '_' || c == '.' || c == '~') o += CharToString(c);
      else o += StringFormat("%%%02X", c);
   }
   return o;
}
bool Telegram(string html) {
   if (!LaporTelegram || MQLInfoInteger(MQL_TESTER)) return false;
   int f = FileOpen(FileTelegram, FILE_READ | FILE_SHARE_READ | FILE_TXT | FILE_COMMON | FILE_ANSI);
   if (f == INVALID_HANDLE) f = FileOpen(FileTelegram, FILE_READ | FILE_SHARE_READ | FILE_TXT | FILE_ANSI);
   if (f == INVALID_HANDLE) { Print("Telegram: file ", FileTelegram, " nggak kebaca (err ", GetLastError(), ")"); return false; }
   string token = FileReadString(f), chat = FileReadString(f); FileClose(f);
   StringTrimLeft(token); StringTrimRight(token); StringTrimLeft(chat); StringTrimRight(chat);
   string body = "chat_id=" + chat + "&parse_mode=HTML&disable_web_page_preview=true&text=" + UrlEnc("<b>Selena</b> (EA " + NamaAturan() + "): " + html);
   char data[], res[]; string hdr;
   StringToCharArray(body, data, 0, StringLen(body), CP_UTF8);
   ResetLastError();
   int code = WebRequest("POST", "https://api.telegram.org/bot" + token + "/sendMessage", "Content-Type: application/x-www-form-urlencoded\r\n", 10000, data, res, hdr);
   if (code != 200) { Print("Telegram gagal (", code, ", err ", GetLastError(), "): cek izin WebRequest https://api.telegram.org"); return false; }
   return true;
}
string FormatRibu(double v) {
   string s = IntegerToString((long)MathRound(MathAbs(v))), o = "";
   for (int i = StringLen(s) - 1, k = 0; i >= 0; i--, k++) { if (k && k % 3 == 0) o = "." + o; o = StringSubstr(s, i, 1) + o; }
   return (v < 0 ? "-" : "") + o;
}
string Uang(double v) {
   string cur = AccountInfoString(ACCOUNT_CURRENCY);
   double usd = (cur == "USC") ? v / 100 : (cur == "USD" ? v : 0);
   string rp = usd != 0 && KursUSDIDR > 0 ? StringFormat(" (≈Rp%s)", FormatRibu(usd * KursUSDIDR)) : "";
   return StringFormat("%s%.2f %s%s", v >= 0 ? "+" : "", v, cur, rp);
}
// rekap posisi EA ini yang ditutup di [dari, sampai): jumlah, menang, total uang, total pip
void Rekap(datetime dari, datetime sampai, int &n, int &win, double &tot, double &pips) {
   n = 0; win = 0; tot = 0; pips = 0;
   if (!HistorySelect(dari, sampai)) return;
   double pip = (_Digits == 3 || _Digits == 5) ? _Point * 10 : _Point;
   for (int i = 0; i < HistoryDealsTotal(); i++) {
      ulong d = HistoryDealGetTicket(i);
      if (HistoryDealGetString(d, DEAL_SYMBOL) != _Symbol || HistoryDealGetInteger(d, DEAL_ENTRY) != DEAL_ENTRY_OUT) continue;
      long pos = HistoryDealGetInteger(d, DEAL_POSITION_ID); double in = 0;
      bool kita = (ulong)HistoryDealGetInteger(d, DEAL_MAGIC) == Magic;   // ditutup manual → magic 0, dicek dari deal masuk
      for (int j = 0; j < HistoryDealsTotal(); j++) {
         ulong e = HistoryDealGetTicket(j);
         if (HistoryDealGetInteger(e, DEAL_POSITION_ID) != pos || HistoryDealGetInteger(e, DEAL_ENTRY) != DEAL_ENTRY_IN) continue;
         in = HistoryDealGetDouble(e, DEAL_PRICE);
         if ((ulong)HistoryDealGetInteger(e, DEAL_MAGIC) == Magic) kita = true;
      }
      if (!kita) continue;
      double p = HistoryDealGetDouble(d, DEAL_PROFIT) + HistoryDealGetDouble(d, DEAL_SWAP) + HistoryDealGetDouble(d, DEAL_COMMISSION);
      if (in > 0) pips += (HistoryDealGetDouble(d, DEAL_PRICE) - in) / pip;   // selalu posisi BUY
      n++; tot += p; if (p > 0) win++;
   }
}
// laporan dikirim sekali, setelah jam tutup & posisi sudah nggak ada
void LaporanTutup(datetime now) {
   datetime d0 = now - (Aturan == SENIN ? 13 : 12) * 3600;   // mundur ke hari masuk (tutup 03/04:00 WIB besoknya)
   MqlDateTime t; TimeToStruct(d0, t);
   datetime masuk = JamMasukHari(d0), tutup = masuk + LamaMenit() * 60;
   if (!HariAktif(d0) || now < tutup + 60 || now > tutup + 4 * 3600) return;
   string k = Kunci() + "_lapor";
   if (GlobalVariableCheck(k) && (long)GlobalVariableGet(k) == TanggalKey(d0)) return;
   static datetime coba = 0;
   if (now - coba < 600) return;
   coba = now;
   long off = (long)(TimeTradeServer() - TimeGMT()) - WIB;
   int n, w, nm, wm, na, wa; double p, pp, pm, ppm, pa, ppa;
   Rekap((datetime)(masuk + off - 600), (datetime)(tutup + off + 4 * 3600), n, w, p, pp);
   Rekap((datetime)(StringToTime(StringFormat("%04d.%02d.01", t.year, t.mon)) + off), TimeTradeServer() + 60, nm, wm, pm, ppm);
   Rekap(0, TimeTradeServer() + 60, na, wa, pa, ppa);
   string hari[] = {"Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"};
   string msg = StringFormat("☀️ <b>Laporan %s</b> · masuk %s %02d/%02d\n", NamaAturan(), hari[t.day_of_week], t.day, t.mon);
   if (n > 0) msg += StringFormat("%s BUY %.2f lot %02d:00→%s WIB: <b>%s%.1f pip · %s</b>\n", p > 0 ? "✅" : "🔻", Lot, JamMasuk(d0), TimeToString(tutup, TIME_MINUTES), pp >= 0 ? "+" : "", pp, Uang(p));
   else msg += "⚪ <b>Nggak masuk</b> (MT5 mati / telat nyala / spread kelebaran / pasar libur). Cek tab Experts di MT5.\n";
   msg += StringFormat("Bulan ini: %d trade, %d menang · %s%.1f pip · %s\n", nm, wm, ppm >= 0 ? "+" : "", ppm, Uang(pm));
   msg += StringFormat("Sejak mulai: %d trade, winrate %s · %s\n", na, na ? StringFormat("%.0f%%", 100.0 * wa / na) : "-", Uang(pa));
   msg += StringFormat("Saldo %.2f · ekuitas %.2f %s", AccountInfoDouble(ACCOUNT_BALANCE), AccountInfoDouble(ACCOUNT_EQUITY), AccountInfoString(ACCOUNT_CURRENCY));
   if (Telegram(msg) || !LaporTelegram) GlobalVariableSet(k, (double)TanggalKey(d0));
}

bool PosisiKita(ulong &ticket, datetime &bukaWib) {
   for (int i = PositionsTotal() - 1; i >= 0; i--) {
      ulong tk = PositionGetTicket(i);
      if (tk == 0) continue;
      if (PositionGetString(POSITION_SYMBOL) != _Symbol || (ulong)PositionGetInteger(POSITION_MAGIC) != Magic) continue;
      ticket = tk;
      bukaWib = (datetime)PositionGetInteger(POSITION_TIME) - (TimeTradeServer() - TimeGMT()) + WIB;
      return true;
   }
   return false;
}

int OnInit() {
   Magic = MagicDasar + (ulong)Aturan;
   trade.SetExpertMagicNumber(Magic);
   trade.SetDeviationInPoints(30);
   EventSetTimer(10);
   datetime now = NowWib();
   string jadwal = Aturan == SENIN ? StringFormat("Senin %02d:00 → Selasa %02d:00 WIB", JamMasuk(now), (JamMasuk(now) + 12) % 24)
                                   : StringFormat("Senin–Jumat %02d:00 → %02d:00 WIB", JamMasuk(now), (JamMasuk(now) + 6) % 24);
   Print("ZaaGbpJpy (", NamaAturan(), ") siap di ", _Symbol, " · lot ", DoubleToString(Lot, 2), " · magic ", Magic, " · ", jadwal);
   if (!MQLInfoInteger(MQL_TESTER))
      Telegram(StringFormat("🔌 EA nyala di %s (%s %s) · lot %.2f · saldo %.2f %s. BUY %s.",
         _Symbol, AccountInfoString(ACCOUNT_SERVER), AccountInfoInteger(ACCOUNT_TRADE_MODE) == ACCOUNT_TRADE_MODE_REAL ? "REAL" : "DEMO",
         Lot, AccountInfoDouble(ACCOUNT_BALANCE), AccountInfoString(ACCOUNT_CURRENCY), jadwal));
   Cek();
   return INIT_SUCCEEDED;
}
void OnDeinit(const int reason) { EventKillTimer(); Comment(""); }
void OnTimer() { Cek(); }
void OnTick()  { if (MQLInfoInteger(MQL_TESTER)) Cek(); }

void Cek() {
   datetime now = NowWib();
   ulong ticket; datetime bukaWib;
   double pip = (_Digits == 3 || _Digits == 5) ? _Point * 10 : _Point;

   if (PosisiKita(ticket, bukaWib)) {
      datetime masuk = JamMasukHari(bukaWib);
      if (bukaWib < masuk) masuk -= 86400;
      datetime tutup = masuk + LamaMenit() * 60;
      double profit = PositionGetDouble(POSITION_PROFIT) + PositionGetDouble(POSITION_SWAP);
      Comment(StringFormat("Zaa %s · posisi BUY #%I64u · floating %.2f · tutup %s WIB", NamaAturan(), ticket, profit, TimeToString(tutup, TIME_DATE | TIME_MINUTES)));
      if (now >= tutup) {
         if (trade.PositionClose(ticket)) Lapor(StringFormat("TUTUP #%I64u · hasil %.2f %s", ticket, profit, AccountInfoString(ACCOUNT_CURRENCY)));
         else Print("Gagal tutup #", ticket, ": ", trade.ResultRetcodeDescription());
      }
      return;
   }

   LaporanTutup(now);

   datetime masuk = JamMasukHari(now);
   Comment(StringFormat("Zaa %s · nunggu · masuk %02d:00 WIB (%s) · lot %.2f", NamaAturan(), JamMasuk(now), HariAktif(now) ? "hari ini aktif" : "hari ini libur", Lot));
   if (!HariAktif(now) || now < masuk || now >= masuk + JendelaMasukMenit * 60) return;
   if (GlobalVariableCheck(Kunci()) && (long)GlobalVariableGet(Kunci()) == TanggalKey(now)) return;

   double ask = SymbolInfoDouble(_Symbol, SYMBOL_ASK), bid = SymbolInfoDouble(_Symbol, SYMBOL_BID);
   if (ask <= 0) return;
   double spread = (ask - bid) / pip;
   if (MaxSpreadPip > 0 && spread > MaxSpreadPip) { Print("Spread ", DoubleToString(spread, 1), " pip kelebaran, tunggu"); return; }
   double sl = DaruratSLpip > 0 ? NormalizeDouble(ask - DaruratSLpip * pip, _Digits) : 0;
   if (trade.Buy(Lot, _Symbol, 0, sl, 0, "Zaa " + NamaAturan())) {
      GlobalVariableSet(Kunci(), (double)TanggalKey(now));
      Lapor(StringFormat("BUY %.2f lot @ %.3f · spread %.1f pip · tutup %s WIB", Lot, trade.ResultPrice(), spread, TimeToString(masuk + LamaMenit() * 60, TIME_DATE | TIME_MINUTES)));
   } else Print("Gagal BUY: ", trade.ResultRetcodeDescription(), " (dicoba lagi sampai jendela masuk habis)");
}
