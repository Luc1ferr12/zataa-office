//+------------------------------------------------------------------+
//| ZaaUsdCadOrb.mq5 — breakout candle 30 menit pertama bursa NY     |
//| (Marcel Link, "High Probability Trading"; video tradebydata)     |
//|                                                                  |
//| Aturan (jam WIB; musim panas AS = Minggu ke-2 Mar–Minggu ke-1 Nov |
//| semua mundur 1 jam):                                             |
//|   1. Candle 30 menit 21:30–22:00 (panas 20:30–21:00): catat H & L |
//|   2. 22:00 (panas 21:00): BUY STOP di H, SELL STOP di L.          |
//|      Yang kena duluan dipakai, satunya dibatalkan.               |
//|   3. SL di sisi candle seberang (BUY → L, SELL → H). Tanpa TP.    |
//|   4. Belum kena SL → tutup 04:00 (panas 03:00). Order yang belum  |
//|      kena sampai jam itu dibatalkan.                             |
//| Backtest 2015–Nov 2026 (Des 2026): 2.961 trade, menang 40%,       |
//| PF 1,15 pakai risiko tetap; lot 0,01 tetap: +$272, rugi terbesar  |
//| ±$5,6 per trade, 9/12 tahun untung.                              |
//|                                                                  |
//| Pasang: chart USDCAD (Exness: USDCADm), timeframe bebas.          |
//| MT5 harus nyala dari 21:00/22:00 sampai 03:00/04:00 WIB.          |
//+------------------------------------------------------------------+
#property copyright "Zaa Office"
#property version   "1.00"
#property strict
#include <Trade/Trade.mqh>

input double Lot              = 0.01;   // lot tetap (dipakai kalau RisikoUang = 0)
input double RisikoUang       = 0;      // >0 = lot dihitung biar rugi kalau kena SL ≈ segini (mata uang akun)
input bool   Senin            = true;
input bool   Selasa           = true;
input bool   Rabu             = true;
input bool   Kamis            = true;
input bool   Jumat            = true;
input int    JendelaPasangMenit = 10;   // boleh pasang order sampai X menit setelah 22:00/21:00
input int    MaxSpreadPip     = 3;      // jangan pasang kalau spread > X pip (0 = abaikan)
input bool   NotifHP          = true;
input ulong  Magic            = 20261212;
input bool   LaporTelegram    = true;
input string FileTelegram     = "zaa_tg.txt"; // Common\Files: baris 1 token bot, baris 2 chat id
input double KursUSDIDR       = 18400;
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
int JamPasang(datetime wib) { return MusimPanasAS(wib) ? 21 : 22; }
datetime PasangHari(datetime wib) { MqlDateTime t; TimeToStruct(wib, t); return StringToTime(StringFormat("%04d.%02d.%02d %02d:00", t.year, t.mon, t.day, JamPasang(wib))); }
bool HariAktif(datetime wib) {
   MqlDateTime t; TimeToStruct(wib, t);
   switch (t.day_of_week) { case 1: return Senin; case 2: return Selasa; case 3: return Rabu; case 4: return Kamis; case 5: return Jumat; }
   return false;
}
string Kunci() { return "ZaaUC_" + _Symbol + "_" + (string)Magic; }
long TanggalKey(datetime wib) { MqlDateTime t; TimeToStruct(wib, t); return t.year * 10000 + t.mon * 100 + t.day; }
double Pip() { return (_Digits == 3 || _Digits == 5) ? _Point * 10 : _Point; }

void Lapor(string pesan) {
   Print(pesan);
   if (NotifHP && !MQLInfoInteger(MQL_TESTER)) SendNotification("Zaa USDCAD: " + pesan);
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
   string body = "chat_id=" + chat + "&parse_mode=HTML&disable_web_page_preview=true&text=" + UrlEnc("<b>Selena</b> (EA USDCAD): " + html);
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
// rekap posisi EA ini yang ditutup di [dari, sampai)
void Rekap(datetime dari, datetime sampai, int &n, int &win, double &tot, double &pips, string &arah) {
   n = 0; win = 0; tot = 0; pips = 0; arah = "";
   if (!HistorySelect(dari, sampai)) return;
   for (int i = 0; i < HistoryDealsTotal(); i++) {
      ulong d = HistoryDealGetTicket(i);
      if (HistoryDealGetString(d, DEAL_SYMBOL) != _Symbol || HistoryDealGetInteger(d, DEAL_ENTRY) != DEAL_ENTRY_OUT) continue;
      long pos = HistoryDealGetInteger(d, DEAL_POSITION_ID); double in = 0;
      bool kita = (ulong)HistoryDealGetInteger(d, DEAL_MAGIC) == Magic;
      for (int j = 0; j < HistoryDealsTotal(); j++) {
         ulong e = HistoryDealGetTicket(j);
         if (HistoryDealGetInteger(e, DEAL_POSITION_ID) != pos || HistoryDealGetInteger(e, DEAL_ENTRY) != DEAL_ENTRY_IN) continue;
         in = HistoryDealGetDouble(e, DEAL_PRICE);
         if ((ulong)HistoryDealGetInteger(e, DEAL_MAGIC) == Magic) kita = true;
      }
      if (!kita) continue;
      bool tutupBuy = HistoryDealGetInteger(d, DEAL_TYPE) == DEAL_TYPE_SELL;   // deal SELL = nutup posisi BUY
      double out = HistoryDealGetDouble(d, DEAL_PRICE);
      double p = HistoryDealGetDouble(d, DEAL_PROFIT) + HistoryDealGetDouble(d, DEAL_SWAP) + HistoryDealGetDouble(d, DEAL_COMMISSION);
      if (in > 0) pips += (tutupBuy ? out - in : in - out) / Pip();
      arah = tutupBuy ? "BUY" : "SELL";
      n++; tot += p; if (p > 0) win++;
   }
}
void LaporanPagi(datetime now) {
   datetime d0 = now - 12 * 3600;                        // hari pasang order (WIB)
   MqlDateTime t; TimeToStruct(d0, t);
   datetime pasang = PasangHari(d0), tutup = pasang + 6 * 3600;
   if (!HariAktif(d0) || now < tutup + 60 || now > tutup + 4 * 3600) return;
   string k = Kunci() + "_lapor";
   if (GlobalVariableCheck(k) && (long)GlobalVariableGet(k) == TanggalKey(d0)) return;
   static datetime coba = 0;
   if (now - coba < 600) return;
   coba = now;
   long off = OffServer();
   int n, w, nm, wm, na, wa; double p, pp, pm, ppm, pa, ppa; string arah, x;
   Rekap((datetime)(pasang + off - 600), (datetime)(tutup + off + 4 * 3600), n, w, p, pp, arah);
   Rekap((datetime)(StringToTime(StringFormat("%04d.%02d.01", t.year, t.mon)) + off), TimeTradeServer() + 60, nm, wm, pm, ppm, x);
   Rekap(0, TimeTradeServer() + 60, na, wa, pa, ppa, x);
   bool dipasang = GlobalVariableCheck(Kunci()) && (long)GlobalVariableGet(Kunci()) == TanggalKey(d0);
   string hari[] = {"Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"};
   string msg = StringFormat("☀️ <b>Laporan pagi USDCAD</b> · malam %s %02d/%02d\n", hari[t.day_of_week], t.day, t.mon);
   if (n > 0) msg += StringFormat("%s %s: <b>%s%.1f pip · %s</b>\n", p > 0 ? "✅" : "🔻", arah, pp >= 0 ? "+" : "", pp, Uang(p));
   else if (dipasang) msg += "⚪ Order dipasang, tapi harga nggak nembus high/low candle sampai jam tutup → batal.\n";
   else msg += "⚪ Semalam <b>nggak pasang order</b> (MT5 mati / telat nyala / spread kelebaran / pasar libur). Cek tab Experts.\n";
   msg += StringFormat("Bulan ini: %d trade, %d menang · %s%.1f pip · %s\n", nm, wm, ppm >= 0 ? "+" : "", ppm, Uang(pm));
   msg += StringFormat("Sejak mulai: %d trade, winrate %s · %s\n", na, na ? StringFormat("%.0f%%", 100.0 * wa / na) : "-", Uang(pa));
   msg += StringFormat("Saldo %.2f · ekuitas %.2f %s", AccountInfoDouble(ACCOUNT_BALANCE), AccountInfoDouble(ACCOUNT_EQUITY), AccountInfoString(ACCOUNT_CURRENCY));
   if (Telegram(msg) || !LaporTelegram) GlobalVariableSet(k, (double)TanggalKey(d0));
}

int HitungPosisi(ulong &tk) {
   int n = 0;
   for (int i = PositionsTotal() - 1; i >= 0; i--) {
      ulong t = PositionGetTicket(i);
      if (t && PositionGetString(POSITION_SYMBOL) == _Symbol && (ulong)PositionGetInteger(POSITION_MAGIC) == Magic) { tk = t; n++; }
   }
   return n;
}
int HitungOrder() {
   int n = 0;
   for (int i = OrdersTotal() - 1; i >= 0; i--) {
      ulong t = OrderGetTicket(i);
      if (t && OrderGetString(ORDER_SYMBOL) == _Symbol && (ulong)OrderGetInteger(ORDER_MAGIC) == Magic) n++;
   }
   return n;
}
void HapusOrder(string alasan) {
   for (int i = OrdersTotal() - 1; i >= 0; i--) {
      ulong t = OrderGetTicket(i);
      if (t && OrderGetString(ORDER_SYMBOL) == _Symbol && (ulong)OrderGetInteger(ORDER_MAGIC) == Magic) {
         if (trade.OrderDelete(t)) Print("Order #", t, " dibatalkan: ", alasan);
         else Print("Gagal batal order #", t, ": ", trade.ResultRetcodeDescription());
      }
   }
}
double HitungLot(double jarak) {
   double lot = Lot;
   if (RisikoUang > 0 && jarak > 0) {
      double tv = SymbolInfoDouble(_Symbol, SYMBOL_TRADE_TICK_VALUE), ts = SymbolInfoDouble(_Symbol, SYMBOL_TRADE_TICK_SIZE);
      if (tv > 0 && ts > 0) lot = RisikoUang / (jarak / ts * tv);
   }
   double st = SymbolInfoDouble(_Symbol, SYMBOL_VOLUME_STEP), mn = SymbolInfoDouble(_Symbol, SYMBOL_VOLUME_MIN), mx = SymbolInfoDouble(_Symbol, SYMBOL_VOLUME_MAX);
   lot = MathFloor(lot / st) * st;
   return MathMax(mn, MathMin(mx, lot));
}

int OnInit() {
   trade.SetExpertMagicNumber(Magic);
   trade.SetDeviationInPoints(30);
   EventSetTimer(10);
   datetime now = NowWib(); int j = JamPasang(now);
   Print("ZaaUsdCadOrb siap di ", _Symbol, " · ", RisikoUang > 0 ? "risiko " + DoubleToString(RisikoUang, 2) + "/trade" : "lot " + DoubleToString(Lot, 2), " · candle ", j - 1, ":30–", j, ":00 WIB, tutup ", (j + 6) % 24, ":00");
   if (!MQLInfoInteger(MQL_TESTER))
      Telegram(StringFormat("🔌 EA nyala di %s (%s %s) · %s · saldo %.2f %s. Candle %02d:30–%02d:00 WIB, order buy/sell stop %02d:00, tutup %02d:00 WIB.",
         _Symbol, AccountInfoString(ACCOUNT_SERVER), AccountInfoInteger(ACCOUNT_TRADE_MODE) == ACCOUNT_TRADE_MODE_REAL ? "REAL" : "DEMO",
         RisikoUang > 0 ? StringFormat("risiko %.2f per trade", RisikoUang) : StringFormat("lot %.2f", Lot),
         AccountInfoDouble(ACCOUNT_BALANCE), AccountInfoString(ACCOUNT_CURRENCY), j - 1, j, j, (j + 6) % 24));
   Cek();
   return INIT_SUCCEEDED;
}
void OnDeinit(const int reason) { EventKillTimer(); Comment(""); }
void OnTimer() { Cek(); }
void OnTick()  { if (MQLInfoInteger(MQL_TESTER)) Cek(); }

void Cek() {
   datetime now = NowWib();
   ulong tk = 0;
   int np = HitungPosisi(tk), no = HitungOrder();

   // ---- sesi lagi jalan: OCO + tutup di jam tutup
   if (np > 0 || no > 0) {
      datetime tutup = GlobalVariableCheck(Kunci() + "_tutup") ? (datetime)GlobalVariableGet(Kunci() + "_tutup") : 0;
      if (tutup == 0) { datetime ps = PasangHari(now - 12 * 3600); tutup = (now < PasangHari(now)) ? ps + 6 * 3600 : PasangHari(now) + 6 * 3600; }
      if (np > 0 && no > 0) HapusOrder("satunya sudah kena duluan");
      if (now >= tutup) {
         HapusOrder("jam tutup, nggak ada yang kena");
         for (int i = PositionsTotal() - 1; i >= 0; i--) {
            ulong t = PositionGetTicket(i);
            if (!t || PositionGetString(POSITION_SYMBOL) != _Symbol || (ulong)PositionGetInteger(POSITION_MAGIC) != Magic) continue;
            double pr = PositionGetDouble(POSITION_PROFIT) + PositionGetDouble(POSITION_SWAP);
            if (trade.PositionClose(t)) Lapor(StringFormat("TUTUP jam #%I64u · hasil %.2f %s", t, pr, AccountInfoString(ACCOUNT_CURRENCY)));
            else Print("Gagal tutup #", t, ": ", trade.ResultRetcodeDescription());
         }
         return;
      }
      if (np > 0 && PositionSelectByTicket(tk))
         Comment(StringFormat("Zaa USDCAD · posisi %s #%I64u · floating %.2f · SL %.5f · tutup %s WIB", PositionGetInteger(POSITION_TYPE) == POSITION_TYPE_BUY ? "BUY" : "SELL",
            tk, PositionGetDouble(POSITION_PROFIT) + PositionGetDouble(POSITION_SWAP), PositionGetDouble(POSITION_SL), TimeToString(tutup, TIME_DATE | TIME_MINUTES)));
      else Comment(StringFormat("Zaa USDCAD · buy stop & sell stop nunggu · batal %s WIB", TimeToString(tutup, TIME_DATE | TIME_MINUTES)));
      return;
   }

   LaporanPagi(now);

   // ---- pasang order di jam pasang
   datetime pasang = PasangHari(now);
   Comment(StringFormat("Zaa USDCAD · nunggu · candle %02d:30–%02d:00 WIB (%s)", JamPasang(now) - 1, JamPasang(now), HariAktif(now) ? "hari ini aktif" : "hari ini libur"));
   if (!HariAktif(now) || now < pasang || now >= pasang + JendelaPasangMenit * 60) return;
   if (GlobalVariableCheck(Kunci()) && (long)GlobalVariableGet(Kunci()) == TanggalKey(now)) return;

   // high/low candle 30 menit sebelum jam pasang, dari M1 (waktu server)
   MqlRates r[];
   datetime c0 = (datetime)(pasang - 1800 + OffServer()), c1 = (datetime)(pasang - 60 + OffServer());
   int n = CopyRates(_Symbol, PERIOD_M1, c0, c1, r);
   if (n < 20) { Print("Data M1 candle ", TimeToString(pasang - 1800, TIME_MINUTES), " cuma ", n, " bar, tunggu"); return; }
   double H = r[0].high, L = r[0].low;
   for (int i = 1; i < n; i++) { H = MathMax(H, r[i].high); L = MathMin(L, r[i].low); }
   H = NormalizeDouble(H, _Digits); L = NormalizeDouble(L, _Digits);

   double ask = SymbolInfoDouble(_Symbol, SYMBOL_ASK), bid = SymbolInfoDouble(_Symbol, SYMBOL_BID);
   if (ask <= 0) return;
   double spread = (ask - bid) / Pip();
   if (MaxSpreadPip > 0 && spread > MaxSpreadPip) { Print("Spread ", DoubleToString(spread, 1), " pip kelebaran, tunggu"); return; }
   double lot = HitungLot(H - L);
   datetime tutup = pasang + 6 * 3600;
   string info = StringFormat("candle H %.5f L %.5f (%.1f pip) · lot %.2f · tutup %s WIB", H, L, (H - L) / Pip(), lot, TimeToString(tutup, TIME_MINUTES));
   bool ok;
   if (ask >= H)      { ok = trade.Buy(lot, _Symbol, 0, L, 0, "Zaa ORB");  if (ok) Lapor("Harga sudah di atas high → BUY langsung @ " + DoubleToString(trade.ResultPrice(), _Digits) + " · SL " + DoubleToString(L, _Digits) + " · " + info); }
   else if (bid <= L) { ok = trade.Sell(lot, _Symbol, 0, H, 0, "Zaa ORB"); if (ok) Lapor("Harga sudah di bawah low → SELL langsung @ " + DoubleToString(trade.ResultPrice(), _Digits) + " · SL " + DoubleToString(H, _Digits) + " · " + info); }
   else {
      ok = trade.BuyStop(lot, H, _Symbol, L, 0, ORDER_TIME_GTC, 0, "Zaa ORB");
      if (ok) { if (!trade.SellStop(lot, L, _Symbol, H, 0, ORDER_TIME_GTC, 0, "Zaa ORB")) { Print("Gagal SELL STOP: ", trade.ResultRetcodeDescription()); HapusOrder("pasangannya gagal"); ok = false; } }
      if (ok) Lapor("Pasang BUY STOP " + DoubleToString(H, _Digits) + " & SELL STOP " + DoubleToString(L, _Digits) + " · " + info);
   }
   if (ok) { GlobalVariableSet(Kunci(), (double)TanggalKey(now)); GlobalVariableSet(Kunci() + "_tutup", (double)tutup); }
   else Print("Gagal pasang: ", trade.ResultRetcodeDescription(), " (dicoba lagi sampai jendela pasang habis)");
}
