//+------------------------------------------------------------------+
//| ZaaUsdJpyMalam.mq5 — strategi jam malam USDJPY punya Owner        |
//|                                                                  |
//| Aturan (backtest 2024–2026, Des 2026):                           |
//|   Mar–Nov : BUY 22:00 WIB, TUTUP 03:55 WIB besoknya              |
//|   Des–Feb : BUY 23:00 WIB, TUTUP 04:55 WIB besoknya              |
//|   Senin–Jumat, tanpa SL & TP, 1 posisi per malam.                |
//|                                                                  |
//| Pasang: tempel di chart USDJPY (Exness: USDJPYm / USDJPY, ikut    |
//| simbol chart), timeframe bebas, nyalakan Algo Trading.           |
//| MT5 harus tetap nyala dari sebelum jam masuk sampai jam tutup.   |
//| Kalau MT5 mati pas jam masuk → malam itu dilewati (nggak masuk    |
//| telat). Kalau MT5 mati pas jam tutup → ditutup begitu nyala lagi. |
//| Jam dihitung dari waktu GMT (jam Windows harus benar).           |
//+------------------------------------------------------------------+
#property copyright "Zaa Office"
#property version   "1.11"
#property strict
#include <Trade/Trade.mqh>

input double Lot              = 0.01;   // Lot per malam (modal Rp1jt → 0,01)
input bool   Senin            = true;
input bool   Selasa           = true;
input bool   Rabu             = true;
input bool   Kamis            = true;
input bool   Jumat            = true;
input int    JamMasukMarNov   = 22;     // jam masuk WIB, Maret–November
input int    JamMasukDesFeb   = 23;     // jam masuk WIB, Desember–Februari
input int    LamaMenit        = 355;    // lama posisi: 5 jam 55 menit (22:00→03:55 / 23:00→04:55)
input int    JendelaMasukMenit= 5;      // boleh masuk sampai X menit setelah jam masuk
input int    DaruratSLpip     = 0;      // 0 = tanpa SL (aturan Owner). Isi mis. 300 buat rem darurat
input int    MaxSpreadPip     = 3;      // jangan masuk kalau spread > X pip (0 = abaikan)
input bool   NotifHP          = true;   // push notif ke MetaTrader HP (isi MetaQuotes ID di Options → Notifications)
input ulong  Magic            = 20261207;
input bool   LaporTelegram    = true;   // laporan pagi ke bot trading (habis posisi ditutup)
input string FileTelegram     = "zaa_tg.txt"; // di folder Common\Files: baris 1 token bot, baris 2 chat id
input double KursUSDIDR       = 18400;  // buat nampilin ≈ rupiah (akun USD; akun cent USC dibagi 100)
// Telegram butuh izin: Tools → Options → Expert Advisors → centang "Allow WebRequest" + tambah https://api.telegram.org

CTrade trade;
const int WIB = 7 * 3600;

datetime NowWib() {
   // di Strategy Tester TimeGMT() = waktu server; Exness pakai GMT+0, jadi tetap pas
   return TimeGMT() + WIB;
}
int JamMasuk(datetime wib) {
   MqlDateTime t; TimeToStruct(wib, t);
   return (t.mon >= 3 && t.mon <= 11) ? JamMasukMarNov : JamMasukDesFeb;
}
bool HariAktif(datetime wib) {
   MqlDateTime t; TimeToStruct(wib, t);
   switch (t.day_of_week) {
      case 1: return Senin; case 2: return Selasa; case 3: return Rabu;
      case 4: return Kamis; case 5: return Jumat;
   }
   return false;
}
string Kunci() { return "ZaaUJ_" + _Symbol + "_" + (string)Magic; }
long TanggalKey(datetime wib) { MqlDateTime t; TimeToStruct(wib, t); return t.year * 10000 + t.mon * 100 + t.day; }

void Lapor(string pesan) {
   Print(pesan);
   if (NotifHP && !MQLInfoInteger(MQL_TESTER)) SendNotification("Zaa USDJPY: " + pesan);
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
   if (f == INVALID_HANDLE) f = FileOpen(FileTelegram, FILE_READ | FILE_SHARE_READ | FILE_TXT | FILE_ANSI);   // cadangan: MQL5\Files terminal ini
   if (f == INVALID_HANDLE) { Print("Telegram: file ", FileTelegram, " nggak kebaca (err ", GetLastError(), ") di Common\\Files maupun MQL5\\Files"); return false; }
   string token = FileReadString(f), chat = FileReadString(f); FileClose(f);
   StringTrimLeft(token); StringTrimRight(token); StringTrimLeft(chat); StringTrimRight(chat);
   string body = "chat_id=" + chat + "&parse_mode=HTML&disable_web_page_preview=true&text=" + UrlEnc("<b>Selena</b> (EA USDJPY): " + html);
   char data[], res[]; string hdr;
   StringToCharArray(body, data, 0, StringLen(body), CP_UTF8);
   ResetLastError();
   int code = WebRequest("POST", "https://api.telegram.org/bot" + token + "/sendMessage", "Content-Type: application/x-www-form-urlencoded\r\n", 10000, data, res, hdr);
   if (code != 200) { Print("Telegram gagal (", code, ", err ", GetLastError(), "): cek izin WebRequest https://api.telegram.org"); return false; }
   return true;
}
string Uang(double v) {
   string cur = AccountInfoString(ACCOUNT_CURRENCY);
   double usd = (cur == "USC") ? v / 100 : (cur == "USD" ? v : 0);
   string rp = usd != 0 && KursUSDIDR > 0 ? StringFormat(" (≈Rp%s)", FormatRibu(usd * KursUSDIDR)) : "";
   return StringFormat("%s%.2f %s%s", v >= 0 ? "+" : "", v, cur, rp);
}
string FormatRibu(double v) {
   string s = IntegerToString((long)MathRound(MathAbs(v))), o = "";
   for (int i = StringLen(s) - 1, k = 0; i >= 0; i--, k++) { if (k && k % 3 == 0) o = "." + o; o = StringSubstr(s, i, 1) + o; }
   return (v < 0 ? "-" : "") + o;
}
// rekap deal penutupan EA ini: [dari, sampai) → jumlah trade, menang, total profit (profit+swap+komisi)
void Rekap(datetime dari, datetime sampai, int &n, int &win, double &tot, double &pips) {
   n = 0; win = 0; tot = 0; pips = 0;
   if (!HistorySelect(dari, sampai)) return;
   double pip = (_Digits == 3 || _Digits == 5) ? _Point * 10 : _Point;
   for (int i = 0; i < HistoryDealsTotal(); i++) {
      ulong d = HistoryDealGetTicket(i);
      if (HistoryDealGetString(d, DEAL_SYMBOL) != _Symbol || HistoryDealGetInteger(d, DEAL_ENTRY) != DEAL_ENTRY_OUT) continue;
      // posisi EA ini = deal tutup ber-magic EA, ATAU deal masuknya ber-magic EA (Owner nutup manual → deal tutup magic 0)
      long pos = HistoryDealGetInteger(d, DEAL_POSITION_ID); double in = 0;
      bool kita = (ulong)HistoryDealGetInteger(d, DEAL_MAGIC) == Magic;
      for (int j = 0; j < HistoryDealsTotal(); j++) {
         ulong e = HistoryDealGetTicket(j);
         if (HistoryDealGetInteger(e, DEAL_POSITION_ID) != pos || HistoryDealGetInteger(e, DEAL_ENTRY) != DEAL_ENTRY_IN) continue;
         in = HistoryDealGetDouble(e, DEAL_PRICE);
         if ((ulong)HistoryDealGetInteger(e, DEAL_MAGIC) == Magic) kita = true;
      }
      if (!kita) continue;
      double p = HistoryDealGetDouble(d, DEAL_PROFIT) + HistoryDealGetDouble(d, DEAL_SWAP) + HistoryDealGetDouble(d, DEAL_COMMISSION);
      if (in > 0) pips += (HistoryDealGetDouble(d, DEAL_PRICE) - in) / pip;
      n++; tot += p; if (p > 0) win++;
   }
}
// laporan pagi: dikirim sekali per malam, setelah jam tutup & posisi sudah nggak ada
void LaporanPagi(datetime now) {
   datetime d0 = now - 12 * 3600;                // tanggal malam masuk (WIB)
   MqlDateTime t; TimeToStruct(d0, t);
   datetime masuk = StringToTime(StringFormat("%04d.%02d.%02d %02d:00", t.year, t.mon, t.day, JamMasuk(d0)));
   datetime tutup = masuk + LamaMenit * 60;
   if (!HariAktif(d0) || now < tutup + 60 || now > tutup + 4 * 3600) return;
   string k = Kunci() + "_lapor";
   if (GlobalVariableCheck(k) && (long)GlobalVariableGet(k) == TanggalKey(d0)) return;
   static datetime coba = 0;
   if (now - coba < 600) return;                // gagal kirim → coba lagi tiap 10 menit
   coba = now;
   long off = (long)(TimeTradeServer() - TimeGMT()) - WIB;   // WIB → waktu server
   int n, w, nm, wm, na, wa; double p, pp, pm, ppm, pa, ppa;
   Rekap((datetime)(masuk + off - 600), (datetime)(tutup + off + 4 * 3600), n, w, p, pp);
   Rekap((datetime)(StringToTime(StringFormat("%04d.%02d.01", t.year, t.mon)) + off), TimeTradeServer() + 60, nm, wm, pm, ppm);
   Rekap(0, TimeTradeServer() + 60, na, wa, pa, ppa);
   string hari[] = {"Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"};
   string msg = StringFormat("☀️ <b>Laporan pagi</b> · malam %s %02d/%02d\n", hari[t.day_of_week], t.day, t.mon);
   if (n > 0) msg += StringFormat("%s BUY %.2f lot %02d:00→%s WIB: <b>%s%.1f pip · %s</b>\n", p > 0 ? "✅" : "🔻", Lot, JamMasuk(d0), TimeToString(tutup, TIME_MINUTES), pp >= 0 ? "+" : "", pp, Uang(p));
   else msg += "⚪ Semalam <b>nggak masuk</b> (MT5 mati / telat nyala / spread kelebaran / pasar libur). Cek tab Experts di MT5.\n";
   msg += StringFormat("Bulan ini: %d trade, %d menang · %s%.1f pip · %s\n", nm, wm, ppm >= 0 ? "+" : "", ppm, Uang(pm));
   msg += StringFormat("Sejak mulai: %d trade, winrate %s · %s\n", na, na ? StringFormat("%.0f%%", 100.0 * wa / na) : "-", Uang(pa));
   msg += StringFormat("Saldo %s · ekuitas %.2f %s", StringFormat("%.2f", AccountInfoDouble(ACCOUNT_BALANCE)), AccountInfoDouble(ACCOUNT_EQUITY), AccountInfoString(ACCOUNT_CURRENCY));
   if (Telegram(msg) || !LaporTelegram) GlobalVariableSet(k, (double)TanggalKey(d0));
}

bool PosisiKita(ulong &ticket, datetime &bukaWib) {
   for (int i = PositionsTotal() - 1; i >= 0; i--) {
      ulong tk = PositionGetTicket(i);
      if (tk == 0) continue;
      if (PositionGetString(POSITION_SYMBOL) != _Symbol || (ulong)PositionGetInteger(POSITION_MAGIC) != Magic) continue;
      ticket = tk;
      // waktu buka (server) → WIB lewat selisih server vs GMT saat ini
      datetime srv = (datetime)PositionGetInteger(POSITION_TIME);
      bukaWib = srv - (TimeTradeServer() - TimeGMT()) + WIB;
      return true;
   }
   return false;
}

int OnInit() {
   trade.SetExpertMagicNumber(Magic);
   trade.SetDeviationInPoints(30);
   EventSetTimer(10);
   Print("ZaaUsdJpyMalam siap di ", _Symbol, " · lot ", DoubleToString(Lot, 2), " · selisih server−GMT ", (long)(TimeTradeServer() - TimeGMT()) / 3600, " jam");
   if (!MQLInfoInteger(MQL_TESTER))
      Telegram(StringFormat("🔌 EA nyala di %s (%s %s) · lot %.2f · saldo %.2f %s. Masuk tiap Senin–Jumat %02d:00 WIB.",
         _Symbol, AccountInfoString(ACCOUNT_SERVER), AccountInfoInteger(ACCOUNT_TRADE_MODE) == ACCOUNT_TRADE_MODE_REAL ? "REAL" : "DEMO",
         Lot, AccountInfoDouble(ACCOUNT_BALANCE), AccountInfoString(ACCOUNT_CURRENCY), JamMasuk(NowWib())));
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

   // ---- ada posisi → tutup kalau sudah waktunya (jam masuk malam itu + 5 jam 55 menit)
   if (PosisiKita(ticket, bukaWib)) {
      MqlDateTime b; TimeToStruct(bukaWib, b);
      datetime masuk = StringToTime(StringFormat("%04d.%02d.%02d %02d:00", b.year, b.mon, b.day, JamMasuk(bukaWib)));
      if (bukaWib < masuk) masuk -= 86400;   // jaga-jaga kalau kebuka lewat tengah malam
      datetime tutup = masuk + LamaMenit * 60;
      double profit = PositionGetDouble(POSITION_PROFIT) + PositionGetDouble(POSITION_SWAP);
      Comment(StringFormat("Zaa USDJPY malam · posisi BUY #%I64u · floating %.2f · tutup %s WIB", ticket, profit, TimeToString(tutup, TIME_DATE | TIME_MINUTES)));
      if (now >= tutup) {
         if (trade.PositionClose(ticket)) Lapor(StringFormat("TUTUP #%I64u · hasil %.2f %s", ticket, profit, AccountInfoString(ACCOUNT_CURRENCY)));
         else Print("Gagal tutup #", ticket, ": ", trade.ResultRetcodeDescription());
      }
      return;
   }

   LaporanPagi(now);

   // ---- belum ada posisi → masuk tepat di jam masuk (cuma dalam jendela beberapa menit)
   MqlDateTime t; TimeToStruct(now, t);
   int jam = JamMasuk(now);
   datetime masuk = StringToTime(StringFormat("%04d.%02d.%02d %02d:00", t.year, t.mon, t.day, jam));
   Comment(StringFormat("Zaa USDJPY malam · nunggu · masuk berikutnya %02d:00 WIB (%s) · lot %.2f", jam, HariAktif(now) ? "hari ini aktif" : "hari ini libur", Lot));
   if (!HariAktif(now) || now < masuk || now >= masuk + JendelaMasukMenit * 60) return;
   if (GlobalVariableCheck(Kunci()) && (long)GlobalVariableGet(Kunci()) == TanggalKey(now)) return;   // malam ini sudah masuk

   double ask = SymbolInfoDouble(_Symbol, SYMBOL_ASK), bid = SymbolInfoDouble(_Symbol, SYMBOL_BID);
   if (ask <= 0) return;
   double spread = (ask - bid) / pip;
   if (MaxSpreadPip > 0 && spread > MaxSpreadPip) { Print("Spread ", DoubleToString(spread, 1), " pip kelebaran, tunggu"); return; }
   double sl = DaruratSLpip > 0 ? NormalizeDouble(ask - DaruratSLpip * pip, _Digits) : 0;
   if (trade.Buy(Lot, _Symbol, 0, sl, 0, "Zaa malam")) {
      GlobalVariableSet(Kunci(), (double)TanggalKey(now));
      Lapor(StringFormat("BUY %.2f lot @ %.3f · spread %.1f pip · tutup %s WIB", Lot, trade.ResultPrice(), spread, TimeToString(masuk + LamaMenit * 60, TIME_MINUTES)));
   } else Print("Gagal BUY: ", trade.ResultRetcodeDescription(), " (dicoba lagi sampai jendela masuk habis)");
}
