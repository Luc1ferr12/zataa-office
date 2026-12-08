//+------------------------------------------------------------------+
//| ZaaXauDonchian.mq5 — Turtle sistem 2 di XAUUSD 30 menit           |
//| (Swart 2016, University of Cape Town; video tradebydata)         |
//|                                                                  |
//| Aturan (tiap candle M30 baru):                                   |
//|   1. Nggak ada posisi → BUY STOP di high 45 candle terakhir,      |
//|      SELL STOP di low 45 candle terakhir. Digeser tiap candle     |
//|      baru sampai salah satu kena; satunya dibatalkan.            |
//|   2. SL awal 2,5 × ATR(20) dari harga masuk.                      |
//|   3. Trailing Donchian 10: BUY ditutup di low 10 candle, SELL di  |
//|      high 10 candle (SL digeser, cuma boleh makin ngunci).        |
//|   4. Posisi boleh nginep / lewat weekend. 1 posisi saja.          |
//| Backtest 2015–13 Nov 2026 (Des 2026), spread $0,30: 4.219 trade,  |
//| menang 36%, untung/rugi 119%, +$3.162 per 0,01 lot, nggak ada     |
//| tahun rugi. Rugi terburuk 1 trade −$96 per 0,01 lot (2026).       |
//|                                                                  |
//| Pasang: chart XAUUSD (Exness: XAUUSDm), timeframe chart bebas     |
//| (EA selalu pakai M30). MT5 sebaiknya nyala terus (SL di server,   |
//| tapi geser trailing & pasang order butuh MT5 nyala).              |
//+------------------------------------------------------------------+
#property copyright "Zaa Office"
#property version   "1.00"
#property strict
#include <Trade/Trade.mqh>

input double          Lot           = 0.01;
input ENUM_TIMEFRAMES TF            = PERIOD_M30;
input int             DonchianMasuk = 45;     // candle buat buy/sell stop
input int             DonchianKeluar= 10;     // candle buat trailing stop
input int             AtrPeriode    = 20;
input double          AtrKali       = 2.5;    // SL awal = AtrKali × ATR
input double          MaxSpreadUSD  = 0.80;   // jangan pasang order kalau spread > $ ini (0 = abaikan)
input bool            NotifHP       = true;
input ulong           Magic         = 20261214;
input bool            LaporTelegram = true;
input string          FileTelegram  = "zaa_tg.txt"; // Common\Files: baris 1 token bot, baris 2 chat id
input double          KursUSDIDR    = 18400;
// Telegram butuh izin: Tools → Options → Expert Advisors → "Allow WebRequest" + https://api.telegram.org

CTrade trade;
int hAtr = INVALID_HANDLE;
datetime barTerakhir = 0;
ulong tiketTerakhir = 0;

string Kunci() { return "ZaaXD_" + _Symbol + "_" + (string)Magic; }
void Lapor(string pesan) {
   Print(pesan);
   if (NotifHP && !MQLInfoInteger(MQL_TESTER)) SendNotification("Zaa XAU Donchian: " + pesan);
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
   string body = "chat_id=" + chat + "&parse_mode=HTML&disable_web_page_preview=true&text=" + UrlEnc("<b>Selena</b> (EA XAU Donchian): " + html);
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
void Rekap(datetime dari, datetime sampai, int &n, int &win, double &tot) {
   n = 0; win = 0; tot = 0;
   if (!HistorySelect(dari, sampai)) return;
   for (int i = 0; i < HistoryDealsTotal(); i++) {
      ulong d = HistoryDealGetTicket(i);
      if (HistoryDealGetString(d, DEAL_SYMBOL) != _Symbol || HistoryDealGetInteger(d, DEAL_ENTRY) != DEAL_ENTRY_OUT) continue;
      long pos = HistoryDealGetInteger(d, DEAL_POSITION_ID);
      bool kita = (ulong)HistoryDealGetInteger(d, DEAL_MAGIC) == Magic;
      for (int j = 0; j < HistoryDealsTotal() && !kita; j++) {
         ulong e = HistoryDealGetTicket(j);
         if (HistoryDealGetInteger(e, DEAL_POSITION_ID) == pos && HistoryDealGetInteger(e, DEAL_ENTRY) == DEAL_ENTRY_IN && (ulong)HistoryDealGetInteger(e, DEAL_MAGIC) == Magic) kita = true;
      }
      if (!kita) continue;
      double p = HistoryDealGetDouble(d, DEAL_PROFIT) + HistoryDealGetDouble(d, DEAL_SWAP) + HistoryDealGetDouble(d, DEAL_COMMISSION);
      n++; tot += p; if (p > 0) win++;
   }
}
void LaporTutup(ulong tiket) {
   if (!HistorySelectByPosition(tiket)) return;
   double p = 0, in = 0, out = 0; string arah = "";
   for (int i = 0; i < HistoryDealsTotal(); i++) {
      ulong d = HistoryDealGetTicket(i);
      p += HistoryDealGetDouble(d, DEAL_PROFIT) + HistoryDealGetDouble(d, DEAL_SWAP) + HistoryDealGetDouble(d, DEAL_COMMISSION);
      if (HistoryDealGetInteger(d, DEAL_ENTRY) == DEAL_ENTRY_IN) { in = HistoryDealGetDouble(d, DEAL_PRICE); arah = HistoryDealGetInteger(d, DEAL_TYPE) == DEAL_TYPE_BUY ? "BUY" : "SELL"; }
      else out = HistoryDealGetDouble(d, DEAL_PRICE);
   }
   MqlDateTime t; TimeToStruct(TimeTradeServer(), t);
   int nm, wm, na, wa; double pm, pa;
   Rekap(StringToTime(StringFormat("%04d.%02d.01", t.year, t.mon)), TimeTradeServer() + 60, nm, wm, pm);
   Rekap(0, TimeTradeServer() + 60, na, wa, pa);
   string msg = StringFormat("%s <b>Posisi %s ditutup</b> %.2f → %.2f: <b>%s</b>\n", p > 0 ? "✅" : "🔻", arah, in, out, Uang(p));
   msg += StringFormat("Bulan ini: %d trade, %d menang · %s\n", nm, wm, Uang(pm));
   msg += StringFormat("Sejak mulai: %d trade, winrate %s · %s\n", na, na ? StringFormat("%.0f%%", 100.0 * wa / na) : "-", Uang(pa));
   msg += StringFormat("Saldo %.2f · ekuitas %.2f %s", AccountInfoDouble(ACCOUNT_BALANCE), AccountInfoDouble(ACCOUNT_EQUITY), AccountInfoString(ACCOUNT_CURRENCY));
   Lapor(StringFormat("TUTUP %s #%I64u · %s", arah, tiket, Uang(p)));
   Telegram(msg);
}

bool PosisiKita(ulong &tk) {
   for (int i = PositionsTotal() - 1; i >= 0; i--) {
      ulong t = PositionGetTicket(i);
      if (t && PositionGetString(POSITION_SYMBOL) == _Symbol && (ulong)PositionGetInteger(POSITION_MAGIC) == Magic) { tk = t; return true; }
   }
   return false;
}
int HapusOrder() {
   int n = 0;
   for (int i = OrdersTotal() - 1; i >= 0; i--) {
      ulong t = OrderGetTicket(i);
      if (t && OrderGetString(ORDER_SYMBOL) == _Symbol && (ulong)OrderGetInteger(ORDER_MAGIC) == Magic) { if (trade.OrderDelete(t)) n++; }
   }
   return n;
}
bool Level(double &up, double &dn, double &hi, double &lo, double &atr) {
   int iu = iHighest(_Symbol, TF, MODE_HIGH, DonchianMasuk, 1), id = iLowest(_Symbol, TF, MODE_LOW, DonchianMasuk, 1);
   int ih = iHighest(_Symbol, TF, MODE_HIGH, DonchianKeluar, 1), il = iLowest(_Symbol, TF, MODE_LOW, DonchianKeluar, 1);
   if (iu < 0 || id < 0 || ih < 0 || il < 0) return false;
   up = iHigh(_Symbol, TF, iu); dn = iLow(_Symbol, TF, id); hi = iHigh(_Symbol, TF, ih); lo = iLow(_Symbol, TF, il);
   double b[1]; if (CopyBuffer(hAtr, 0, 1, 1, b) != 1) return false;
   atr = b[0];
   return up > 0 && dn > 0 && atr > 0;
}

int OnInit() {
   trade.SetExpertMagicNumber(Magic);
   trade.SetDeviationInPoints(50);
   hAtr = iATR(_Symbol, TF, AtrPeriode);
   if (hAtr == INVALID_HANDLE) { Print("Gagal bikin ATR"); return INIT_FAILED; }
   EventSetTimer(10);
   ulong tk; if (PosisiKita(tk)) tiketTerakhir = tk;
   Print("ZaaXauDonchian siap di ", _Symbol, " · lot ", DoubleToString(Lot, 2), " · Donchian ", DonchianMasuk, "/", DonchianKeluar, " · SL ", AtrKali, "×ATR", AtrPeriode, " · ", EnumToString(TF));
   if (!MQLInfoInteger(MQL_TESTER))
      Telegram(StringFormat("🔌 EA nyala di %s (%s %s) · lot %.2f · saldo %.2f %s. Donchian %d/%d di %s, SL %.1f×ATR(%d).",
         _Symbol, AccountInfoString(ACCOUNT_SERVER), AccountInfoInteger(ACCOUNT_TRADE_MODE) == ACCOUNT_TRADE_MODE_REAL ? "REAL" : "DEMO",
         Lot, AccountInfoDouble(ACCOUNT_BALANCE), AccountInfoString(ACCOUNT_CURRENCY), DonchianMasuk, DonchianKeluar, EnumToString(TF), AtrKali, AtrPeriode));
   Cek();
   return INIT_SUCCEEDED;
}
void OnDeinit(const int reason) { EventKillTimer(); if (hAtr != INVALID_HANDLE) IndicatorRelease(hAtr); Comment(""); }
void OnTimer() { Cek(); }
void OnTick()  { if (MQLInfoInteger(MQL_TESTER)) Cek(); }

void Cek() {
   ulong tk = 0;
   bool ada = PosisiKita(tk);
   if (!ada && tiketTerakhir != 0) { LaporTutup(tiketTerakhir); tiketTerakhir = 0; }   // posisi kena SL / trailing

   if (ada) {
      if (HapusOrder() > 0) Print("Order seberang dibatalkan (posisi sudah jalan)");
      if (tiketTerakhir != tk) {
         tiketTerakhir = tk;
         PositionSelectByTicket(tk);
         Lapor(StringFormat("MASUK %s %.2f lot @ %.2f · SL %.2f", PositionGetInteger(POSITION_TYPE) == POSITION_TYPE_BUY ? "BUY" : "SELL", Lot, PositionGetDouble(POSITION_PRICE_OPEN), PositionGetDouble(POSITION_SL)));
         Telegram(StringFormat("🟢 <b>%s %.2f lot</b> XAU @ %.2f · SL %.2f", PositionGetInteger(POSITION_TYPE) == POSITION_TYPE_BUY ? "BUY" : "SELL", Lot, PositionGetDouble(POSITION_PRICE_OPEN), PositionGetDouble(POSITION_SL)));
      }
   }

   datetime bar0 = iTime(_Symbol, TF, 0);
   if (bar0 == 0) return;
   bool barBaru = bar0 != barTerakhir;
   double up, dn, hi, lo, atr;
   if (!Level(up, dn, hi, lo, atr)) return;

   if (ada) {
      // trailing Donchian 10: SL cuma boleh makin ngunci
      if (!barBaru) return;
      PositionSelectByTicket(tk);
      bool buy = PositionGetInteger(POSITION_TYPE) == POSITION_TYPE_BUY;
      double sl = PositionGetDouble(POSITION_SL), baru = NormalizeDouble(buy ? lo : hi, _Digits);
      double bid = SymbolInfoDouble(_Symbol, SYMBOL_BID), ask = SymbolInfoDouble(_Symbol, SYMBOL_ASK);
      bool geser = buy ? (baru > sl && baru < bid) : (sl == 0 || (baru < sl && baru > ask));
      if (geser) { if (trade.PositionModify(tk, baru, 0)) Print("Trailing SL → ", DoubleToString(baru, _Digits)); else Print("Gagal geser SL: ", trade.ResultRetcodeDescription()); }
      else if (buy ? bid <= baru : ask >= baru) { if (trade.PositionClose(tk)) Print("Tutup: harga sudah lewat Donchian ", DonchianKeluar); }
      barTerakhir = bar0;
      Comment(StringFormat("Zaa XAU Donchian · posisi %s #%I64u · floating %.2f · SL %.2f", buy ? "BUY" : "SELL", tk, PositionGetDouble(POSITION_PROFIT) + PositionGetDouble(POSITION_SWAP), PositionGetDouble(POSITION_SL)));
      return;
   }

   Comment(StringFormat("Zaa XAU Donchian · nunggu · buy stop %.2f · sell stop %.2f · ATR %.2f", up, dn, atr));
   if (!barBaru) return;   // order dipasang/digeser cuma di awal candle baru (habis posisi tutup, nunggu candle berikutnya)
   double ask = SymbolInfoDouble(_Symbol, SYMBOL_ASK), bid = SymbolInfoDouble(_Symbol, SYMBOL_BID);
   if (ask <= 0) return;
   if (MaxSpreadUSD > 0 && ask - bid > MaxSpreadUSD) { Print("Spread $", DoubleToString(ask - bid, 2), " kelebaran, tunggu"); return; }
   HapusOrder();
   up = NormalizeDouble(up, _Digits); dn = NormalizeDouble(dn, _Digits);
   double slB = NormalizeDouble(up - AtrKali * atr, _Digits), slS = NormalizeDouble(dn + AtrKali * atr, _Digits);
   bool ok = true;
   if (ask >= up)      ok = trade.Buy(Lot, _Symbol, 0, NormalizeDouble(ask - AtrKali * atr, _Digits), 0, "Zaa Donchian");
   else if (bid <= dn) ok = trade.Sell(Lot, _Symbol, 0, NormalizeDouble(bid + AtrKali * atr, _Digits), 0, "Zaa Donchian");
   else {
      ok = trade.BuyStop(Lot, up, _Symbol, slB, 0, ORDER_TIME_GTC, 0, "Zaa Donchian");
      if (ok) ok = trade.SellStop(Lot, dn, _Symbol, slS, 0, ORDER_TIME_GTC, 0, "Zaa Donchian");
      if (!ok) { Print("Gagal pasang order: ", trade.ResultRetcodeDescription()); HapusOrder(); }
   }
   if (ok) { barTerakhir = bar0; Print(StringFormat("Order: buy stop %.2f (SL %.2f) · sell stop %.2f (SL %.2f) · ATR %.2f", up, slB, dn, slS, atr)); }
}
