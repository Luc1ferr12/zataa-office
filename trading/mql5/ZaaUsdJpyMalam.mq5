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
#property version   "1.00"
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
   Print("ZaaUsdJpyMalam siap di ", _Symbol, " · lot ", DoubleToString(Lot, 2), " · selisih server−GMT ", (TimeTradeServer() - TimeGMT()) / 3600, " jam");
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
