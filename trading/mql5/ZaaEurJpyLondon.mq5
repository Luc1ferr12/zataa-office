//+------------------------------------------------------------------+
//| ZaaEurJpyLondon.mq5 — London breakout EURJPY (video tradebydata)  |
//|                                                                  |
//| Aturan (jam WIB, kotak & jam masuk TETAP sepanjang tahun):        |
//|   1. Kotak = high & low 07:00–13:00 WIB                          |
//|   2. 14:00–17:00: candle 5 menit pertama yang CLOSE di atas high  |
//|      → BUY, close di bawah low → SELL (candle sebelumnya masih    |
//|      di dalam kotak). Maks 1 trade per hari.                     |
//|   3. SL 35 pip, TP 70 pip.                                       |
//|   4. Belum kena SL/TP → tutup 04:55 WIB besok paginya            |
//|      (musim panas AS, Mar–Nov: 03:55).                           |
//| Backtest FXCM 1 menit 2015–Nov 2026 (6 Des 2026): 2.123 trade,    |
//| menang 43%, lot 0,01: +$273, rugi terbesar ±$3,5 per trade,       |
//| floating terburuk −$7, 9/12 tahun untung. (Video: +$29.444/1 lot) |
//|                                                                  |
//| Pasang: chart EURJPY (Exness: EURJPYm), timeframe bebas.          |
//| MT5 harus nyala 14:00–17:00 WIB (masuk) dan sampai jam tutup      |
//| kalau posisi masih kebuka (SL/TP tetap jalan di server walau MT5  |
//| mati; cuma tutup jam 04:55 yang butuh MT5 nyala).                 |
//+------------------------------------------------------------------+
#property copyright "Zaa Office"
#property version   "1.00"
#property strict
#include <Trade/Trade.mqh>

input double Lot           = 0.01;
input int    SLPip         = 35;
input int    TPPip         = 70;
input int    KotakMulai    = 7;      // jam WIB
input int    KotakSampai   = 13;     // jam WIB (kotak = KotakMulai:00 – KotakSampai:00)
input int    MasukMulai    = 14;     // jam WIB
input int    MasukSampai   = 17;     // jam WIB
input int    MaxSpreadPip  = 4;      // 0 = abaikan
input bool   NotifHP       = true;
input ulong  Magic         = 20261216;
input bool   LaporTelegram = true;
input string FileTelegram  = "zaa_tg.txt"; // Common\Files: baris 1 token bot, baris 2 chat id
input double KursUSDIDR    = 18400;
// Telegram butuh izin: Tools → Options → Expert Advisors → "Allow WebRequest" + https://api.telegram.org

CTrade trade;
const int WIB = 7 * 3600;

datetime NowWib() { return TimeGMT() + WIB; }
long OffServer() { return (long)(TimeTradeServer() - TimeGMT()) - WIB; }   // WIB → waktu server
int MingguKe(int y, int m, int n) { MqlDateTime t; TimeToStruct(StringToTime(StringFormat("%04d.%02d.01", y, m)), t); return 1 + (7 - t.day_of_week) % 7 + (n - 1) * 7; }
bool MusimPanasAS(datetime wib) {
   MqlDateTime t; TimeToStruct(wib, t);
   datetime d = StringToTime(StringFormat("%04d.%02d.%02d", t.year, t.mon, t.day));
   return d >= StringToTime(StringFormat("%04d.03.%02d", t.year, MingguKe(t.year, 3, 2))) && d < StringToTime(StringFormat("%04d.11.%02d", t.year, MingguKe(t.year, 11, 1)));
}
datetime Hari(datetime wib) { MqlDateTime t; TimeToStruct(wib, t); return StringToTime(StringFormat("%04d.%02d.%02d", t.year, t.mon, t.day)); }
int HariMinggu(datetime wib) { MqlDateTime t; TimeToStruct(wib, t); return t.day_of_week; }
long TanggalKey(datetime wib) { MqlDateTime t; TimeToStruct(wib, t); return t.year * 10000 + t.mon * 100 + t.day; }
string Kunci() { return "ZaaEJ_" + _Symbol + "_" + (string)Magic; }
double Pip() { return (_Digits == 3 || _Digits == 5) ? _Point * 10 : _Point; }
datetime JamTutup(datetime hariMasuk) { return hariMasuk + 86400 + (MusimPanasAS(hariMasuk) ? 3 * 3600 + 55 * 60 : 4 * 3600 + 55 * 60); }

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
   string body = "chat_id=" + chat + "&parse_mode=HTML&disable_web_page_preview=true&text=" + UrlEnc("<b>Selena</b> (EA EURJPY): " + html);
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
void Lapor(string pesan, bool tg = true) {
   Print(pesan);
   if (NotifHP && !MQLInfoInteger(MQL_TESTER)) SendNotification("Zaa EURJPY: " + pesan);
   if (tg) Telegram(pesan);
}

bool PosisiKita(ulong &tk) {
   for (int i = PositionsTotal() - 1; i >= 0; i--) {
      ulong t = PositionGetTicket(i);
      if (t && PositionGetString(POSITION_SYMBOL) == _Symbol && (ulong)PositionGetInteger(POSITION_MAGIC) == Magic) { tk = t; return true; }
   }
   return false;
}
// hasil posisi yang udah ketutup (SL/TP/manual) → lapor sekali
void LaporTutup(ulong posId) {
   if (!HistorySelectByPosition(posId)) return;
   double tot = 0, in = 0, out = 0; long arah = -1; string sebab = "";
   for (int i = 0; i < HistoryDealsTotal(); i++) {
      ulong d = HistoryDealGetTicket(i);
      tot += HistoryDealGetDouble(d, DEAL_PROFIT) + HistoryDealGetDouble(d, DEAL_SWAP) + HistoryDealGetDouble(d, DEAL_COMMISSION);
      if (HistoryDealGetInteger(d, DEAL_ENTRY) == DEAL_ENTRY_IN) { in = HistoryDealGetDouble(d, DEAL_PRICE); arah = HistoryDealGetInteger(d, DEAL_TYPE); }
      else {
         out = HistoryDealGetDouble(d, DEAL_PRICE);
         long r = HistoryDealGetInteger(d, DEAL_REASON);
         sebab = r == DEAL_REASON_SL ? "kena SL" : r == DEAL_REASON_TP ? "kena TP 🎯" : r == DEAL_REASON_EXPERT ? "tutup jam" : "ditutup manual";
      }
   }
   if (arah < 0 || out == 0) return;
   double pip = (arah == DEAL_TYPE_BUY ? out - in : in - out) / Pip();
   Lapor(StringFormat("%s %s %s: %.3f → %.3f · <b>%s%.1f pip · %s</b> · saldo %.2f %s", tot > 0 ? "✅" : "🔻", arah == DEAL_TYPE_BUY ? "BUY" : "SELL", sebab, in, out,
      pip >= 0 ? "+" : "", pip, Uang(tot), AccountInfoDouble(ACCOUNT_BALANCE), AccountInfoString(ACCOUNT_CURRENCY)));
}

int OnInit() {
   trade.SetExpertMagicNumber(Magic);
   trade.SetDeviationInPoints(30);
   EventSetTimer(10);
   Print("ZaaEurJpyLondon siap di ", _Symbol, " · lot ", DoubleToString(Lot, 2), " · kotak ", KotakMulai, ":00–", KotakSampai, ":00 WIB, masuk ", MasukMulai, ":00–", MasukSampai, ":00, SL ", SLPip, " TP ", TPPip, " pip");
   if (!MQLInfoInteger(MQL_TESTER))
      Telegram(StringFormat("🔌 EA nyala di %s (%s %s) · lot %.2f · saldo %.2f %s. Kotak %02d:00–%02d:00 WIB, tembus M5 %02d:00–%02d:00, SL %d / TP %d pip, tutup 04:55 WIB (Mar–Nov 03:55).",
         _Symbol, AccountInfoString(ACCOUNT_SERVER), AccountInfoInteger(ACCOUNT_TRADE_MODE) == ACCOUNT_TRADE_MODE_REAL ? "REAL" : "DEMO", Lot,
         AccountInfoDouble(ACCOUNT_BALANCE), AccountInfoString(ACCOUNT_CURRENCY), KotakMulai, KotakSampai, MasukMulai, MasukSampai, SLPip, TPPip));
   Cek();
   return INIT_SUCCEEDED;
}
void OnDeinit(const int reason) { EventKillTimer(); Comment(""); }
void OnTimer() { Cek(); }
void OnTick()  { if (MQLInfoInteger(MQL_TESTER)) Cek(); }

void Cek() {
   datetime now = NowWib();
   long off = OffServer();
   ulong tk = 0;

   // ---- posisi kebuka: tutup di jam tutup
   if (PosisiKita(tk)) {
      GlobalVariableSet(Kunci() + "_pos", (double)PositionGetInteger(POSITION_IDENTIFIER));
      datetime tutup = GlobalVariableCheck(Kunci() + "_tutup") ? (datetime)GlobalVariableGet(Kunci() + "_tutup") : JamTutup(Hari(now - 6 * 3600));
      if (now >= tutup) {
         if (!trade.PositionClose(tk)) Print("Gagal tutup #", tk, ": ", trade.ResultRetcodeDescription());
         return;   // laporannya lewat LaporTutup di putaran berikut
      }
      Comment(StringFormat("Zaa EURJPY · %s #%I64u · floating %.2f · SL %.3f · TP %.3f · tutup %s WIB", PositionGetInteger(POSITION_TYPE) == POSITION_TYPE_BUY ? "BUY" : "SELL",
         tk, PositionGetDouble(POSITION_PROFIT) + PositionGetDouble(POSITION_SWAP), PositionGetDouble(POSITION_SL), PositionGetDouble(POSITION_TP), TimeToString(tutup, TIME_DATE | TIME_MINUTES)));
      return;
   }
   // ---- posisi baru aja ketutup (SL/TP/jam) → lapor sekali
   if (GlobalVariableCheck(Kunci() + "_pos")) {
      ulong pid = (ulong)GlobalVariableGet(Kunci() + "_pos");
      GlobalVariableDel(Kunci() + "_pos");
      LaporTutup(pid);
   }

   datetime hari = Hari(now);
   int dw = HariMinggu(now);
   bool aktif = dw >= 1 && dw <= 5;
   datetime m0 = hari + MasukMulai * 3600, m1 = hari + MasukSampai * 3600;
   bool sudah = GlobalVariableCheck(Kunci()) && (long)GlobalVariableGet(Kunci()) == TanggalKey(now);
   Comment(StringFormat("Zaa EURJPY · %s · kotak %02d:00–%02d:00, masuk %02d:00–%02d:00 WIB", !aktif ? "hari ini libur" : sudah ? "hari ini udah selesai" : "nunggu", KotakMulai, KotakSampai, MasukMulai, MasukSampai));
   if (!aktif || sudah || now < m0 + 5 * 60 || now >= m1 + 5 * 60) return;

   // kotak dari M1 (waktu server)
   MqlRates k[];
   int nk = CopyRates(_Symbol, PERIOD_M1, (datetime)(hari + KotakMulai * 3600 + off), (datetime)(hari + KotakSampai * 3600 - 60 + off), k);
   if (nk < 200) { Print("Data M1 kotak cuma ", nk, " bar, tunggu"); return; }
   double H = k[0].high, L = k[0].low;
   for (int i = 1; i < nk; i++) { H = MathMax(H, k[i].high); L = MathMin(L, k[i].low); }

   // candle M5 yang udah close dari (MasukMulai − 5 menit) sampai sekarang; cari tembusan PERTAMA
   MqlRates c[];
   int nc = CopyRates(_Symbol, PERIOD_M5, (datetime)(m0 - 300 + off), (datetime)(MathMin(now, m1) - 300 + off), c);
   if (nc < 2) return;
   int sinyal = 0, idx = -1;
   for (int i = 1; i < nc; i++) {
      datetime bw = (datetime)((long)c[i].time - off);
      if (bw < m0 || bw >= m1) continue;
      bool dalam = c[i - 1].close <= H && c[i - 1].close >= L;
      if (dalam && c[i].close > H) { sinyal = 1; idx = i; break; }
      if (dalam && c[i].close < L) { sinyal = -1; idx = i; break; }
   }
   if (!sinyal) {
      if (now >= m1 + 4 * 60) { GlobalVariableSet(Kunci(), (double)TanggalKey(now)); Lapor(StringFormat("⚪ Hari ini nggak ada tembusan kotak (H %.3f · L %.3f, %.1f pip) sampai %02d:00 WIB → nggak trade.", H, L, (H - L) / Pip(), MasukSampai)); }
      return;
   }
   // tembusannya harus candle yang barusan close (kalau MT5 telat nyala & udah lewat, hari ini dilewati)
   datetime sinyalClose = (datetime)((long)c[idx].time - off) + 300;
   if (now - sinyalClose > 120) {
      GlobalVariableSet(Kunci(), (double)TanggalKey(now));
      Lapor(StringFormat("⚠️ Tembusan %s jam %s WIB kelewat (MT5 telat nyala / putus) → hari ini nggak masuk.", sinyal > 0 ? "atas" : "bawah", TimeToString(sinyalClose, TIME_MINUTES)));
      return;
   }
   double ask = SymbolInfoDouble(_Symbol, SYMBOL_ASK), bid = SymbolInfoDouble(_Symbol, SYMBOL_BID);
   if (ask <= 0) return;
   double spread = (ask - bid) / Pip();
   if (MaxSpreadPip > 0 && spread > MaxSpreadPip) { Print("Spread ", DoubleToString(spread, 1), " pip kelebaran, tunggu"); return; }
   double st = SymbolInfoDouble(_Symbol, SYMBOL_VOLUME_STEP), mn = SymbolInfoDouble(_Symbol, SYMBOL_VOLUME_MIN);
   double lot = MathMax(mn, MathFloor(Lot / st) * st);
   double e = sinyal > 0 ? ask : bid;
   double sl = NormalizeDouble(sinyal > 0 ? e - SLPip * Pip() : e + SLPip * Pip(), _Digits);
   double tp = NormalizeDouble(sinyal > 0 ? e + TPPip * Pip() : e - TPPip * Pip(), _Digits);
   bool ok = sinyal > 0 ? trade.Buy(lot, _Symbol, 0, sl, tp, "Zaa London") : trade.Sell(lot, _Symbol, 0, sl, tp, "Zaa London");
   if (!ok) { Print("Gagal masuk: ", trade.ResultRetcodeDescription(), " (dicoba lagi)"); return; }
   datetime tutup = JamTutup(hari);
   GlobalVariableSet(Kunci(), (double)TanggalKey(now));
   GlobalVariableSet(Kunci() + "_tutup", (double)tutup);
   Lapor(StringFormat("%s %.2f lot @ %.3f · kotak H %.3f L %.3f (%.1f pip), close M5 %.3f · SL %.3f · TP %.3f · tutup %s WIB",
      sinyal > 0 ? "🟢 BUY" : "🔴 SELL", lot, trade.ResultPrice(), H, L, (H - L) / Pip(), c[idx].close, sl, tp, TimeToString(tutup, TIME_DATE | TIME_MINUTES)));
}
