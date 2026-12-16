//+------------------------------------------------------------------+
//| ZaaXauGabung.mq5 — 2 strategi emas dalam 1 EA (XAUUSD)            |
//|                                                                  |
//| A. DONCHIAN 45/10 di M30 (Turtle sistem 2, video tradebydata)    |
//|    Nggak ada posisi → BUY STOP di high 45 candle, SELL STOP di    |
//|    low 45 candle (digeser tiap candle baru). SL awal 2,5×ATR(20),|
//|    trailing di low/high 10 candle. Boleh nginep.                  |
//| B. ASIA (video "selalu buy emas di sesi Asia", WGC 2026)         |
//|    BUY tiap Senin–Jumat jam 16:00 New York (1 jam sebelum pasar   |
//|    tutup = 03:00 WIB musim panas AS / 04:00 WIB musim dingin),   |
//|    tutup jam 14:00 WIB hari trading berikutnya (Jumat → Senin).   |
//|    Nggak ada SL (sesuai backtest; bisa dikasih SL darurat).       |
//|                                                                  |
//| Dua strategi punya magic sendiri → posisi & laporan terpisah.     |
//| Backtest gabungan 2015–13 Nov 2026, spread $0,30, lot 0,01 dari   |
//| $59,82 (untung jadi modal): akhir $5.480 (terendah $50). Mulai    |
//| 2025: akhir $3.851, tapi sempat tinggal $5,7 (4 Apr 2025) karena  |
//| emas jatuh & dua-duanya rugi bareng. Lot 0,02 dari 2025 = habis.  |
//|                                                                  |
//| Pasang: 1 chart XAUUSD (Exness: XAUUSDm), timeframe bebas.        |
//| Jam pakai jam GMT PC (TimeGMT) → jam PC harus benar. MT5 harus    |
//| nyala terus (Asia nggak punya SL, tutupnya dari EA).              |
//| JANGAN pasang bareng ZaaXauDonchian di akun yang sama (dobel).    |
//| Pengaman (9 Des 2026, default OFF sejak 16 Des atas minta Owner): |
//| Donchian jeda kalau rugi SL > MaxRugiPersen                       |
//| saldo; Asia lewat kalau saldo < AsiaMinSaldo; Donchian OFF / EA   |
//| berhenti → order pending di server dihapus.                       |
//+------------------------------------------------------------------+
#property copyright "Zaa Office"
#property version   "1.00"
#property strict
#include <Trade/Trade.mqh>

input group "Umum"
input double          Lot            = 0.01;
input double          MaxSpreadUSD   = 0.80;   // jangan masuk kalau spread > $ ini (0 = abaikan)
input bool            NotifHP        = true;
input bool            LaporTelegram  = true;
input string          FileTelegram   = "zaa_tg.txt"; // Common\Files: baris 1 token bot, baris 2 chat id
input double          KursUSDIDR     = 18400;
input double          MaxRugiPersen  = 0;      // Donchian: nggak pasang order kalau rugi kena SL > X% saldo (0 = abaikan)
input group "A. Donchian"
input bool            PakaiDonchian  = true;
input ENUM_TIMEFRAMES TF             = PERIOD_M30;
input int             DonchianMasuk  = 45;
input int             DonchianKeluar = 10;
input int             AtrPeriode     = 20;
input double          AtrKali        = 2.5;
input ulong           MagicDonchian  = 20261214;  // sama dengan ZaaXauDonchian
input group "B. Asia"
input bool            PakaiAsia      = true;
input int             AsiaMasukNY    = 16;     // jam masuk, waktu New York (16 = 1 jam sebelum tutup harian)
input int             AsiaJendelaMnt = 30;     // MT5 baru nyala telat → masih boleh masuk sampai X menit
input int             AsiaTutupUTC   = 7;      // jam tutup UTC (7 = 14:00 WIB)
input double          AsiaSLDarurat  = 0;      // SL darurat $ di bawah harga masuk (0 = nggak pakai, sesuai backtest)
input double          AsiaMinSaldo   = 0;      // Asia: nggak BUY kalau saldo < $ ini (Asia tanpa SL; 0 = abaikan)
input ulong           MagicAsia      = 20261215;
// Telegram butuh izin: Tools → Options → Expert Advisors → "Allow WebRequest" + https://api.telegram.org

CTrade tD, tA;
int hAtr = INVALID_HANDLE;
datetime barTerakhir = 0;
ulong tiketD = 0, tiketA = 0;

string KunciAsia() { return "ZaaXA_" + _Symbol + "_" + (string)MagicAsia; }
void Lapor(string pesan) {
   Print(pesan);
   if (NotifHP && !MQLInfoInteger(MQL_TESTER)) SendNotification("Zaa XAU: " + pesan);
}

// ---------------------------------------------------------------- jam New York (DST AS)
int MingguKe(int y, int m, int n) {          // tanggal hari Minggu ke-n
   MqlDateTime t; t.year = y; t.mon = m; t.day = 1; t.hour = 0; t.min = 0; t.sec = 0;
   TimeToStruct(StructToTime(t), t);
   return 1 + (7 - t.day_of_week) % 7 + (n - 1) * 7;
}
bool MusimPanasAS(datetime gmt) {
   MqlDateTime t; TimeToStruct(gmt, t);
   datetime a = StringToTime(StringFormat("%04d.03.%02d 07:00", t.year, MingguKe(t.year, 3, 2)));
   datetime b = StringToTime(StringFormat("%04d.11.%02d 06:00", t.year, MingguKe(t.year, 11, 1)));
   return gmt >= a && gmt < b;
}
datetime JamNY(datetime gmt) { return gmt - (MusimPanasAS(gmt) ? 4 : 5) * 3600; }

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
   string body = "chat_id=" + chat + "&parse_mode=HTML&disable_web_page_preview=true&text=" + UrlEnc("<b>Selena</b> (EA XAU Gabung): " + html);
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
// rekap posisi satu magic yang ditutup di [dari, sampai); tutup manual (magic 0) tetap dihitung lewat deal IN-nya
void Rekap(ulong magic, datetime dari, datetime sampai, int &n, int &win, double &tot) {
   n = 0; win = 0; tot = 0;
   if (!HistorySelect(dari, sampai)) return;
   for (int i = 0; i < HistoryDealsTotal(); i++) {
      ulong d = HistoryDealGetTicket(i);
      if (HistoryDealGetString(d, DEAL_SYMBOL) != _Symbol || HistoryDealGetInteger(d, DEAL_ENTRY) != DEAL_ENTRY_OUT) continue;
      long pos = HistoryDealGetInteger(d, DEAL_POSITION_ID);
      bool kita = (ulong)HistoryDealGetInteger(d, DEAL_MAGIC) == magic;
      for (int j = 0; j < HistoryDealsTotal() && !kita; j++) {
         ulong e = HistoryDealGetTicket(j);
         if (HistoryDealGetInteger(e, DEAL_POSITION_ID) == pos && HistoryDealGetInteger(e, DEAL_ENTRY) == DEAL_ENTRY_IN && (ulong)HistoryDealGetInteger(e, DEAL_MAGIC) == magic) kita = true;
      }
      if (!kita) continue;
      double p = HistoryDealGetDouble(d, DEAL_PROFIT) + HistoryDealGetDouble(d, DEAL_SWAP) + HistoryDealGetDouble(d, DEAL_COMMISSION);
      n++; tot += p; if (p > 0) win++;
   }
}
void LaporTutup(ulong tiket, ulong magic, string nama) {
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
   Rekap(magic, StringToTime(StringFormat("%04d.%02d.01", t.year, t.mon)), TimeTradeServer() + 60, nm, wm, pm);
   Rekap(magic, 0, TimeTradeServer() + 60, na, wa, pa);
   string msg = StringFormat("%s <b>[%s] %s ditutup</b> %.2f → %.2f: <b>%s</b>\n", p > 0 ? "✅" : "🔻", nama, arah, in, out, Uang(p));
   msg += StringFormat("%s bulan ini: %d trade, %d menang · %s\n", nama, nm, wm, Uang(pm));
   msg += StringFormat("%s sejak mulai: %d trade, winrate %s · %s\n", nama, na, na ? StringFormat("%.0f%%", 100.0 * wa / na) : "-", Uang(pa));
   msg += StringFormat("Saldo %.2f · ekuitas %.2f %s", AccountInfoDouble(ACCOUNT_BALANCE), AccountInfoDouble(ACCOUNT_EQUITY), AccountInfoString(ACCOUNT_CURRENCY));
   Lapor(StringFormat("[%s] TUTUP %s #%I64u · %s", nama, arah, tiket, Uang(p)));
   Telegram(msg);
}

bool Posisi(ulong magic, ulong &tk) {
   for (int i = PositionsTotal() - 1; i >= 0; i--) {
      ulong t = PositionGetTicket(i);
      if (t && PositionGetString(POSITION_SYMBOL) == _Symbol && (ulong)PositionGetInteger(POSITION_MAGIC) == magic) { tk = t; return true; }
   }
   return false;
}
double RugiUSD(double jarak) {               // rugi $ kalau harga gerak sejauh `jarak` dengan lot EA
   double ts = SymbolInfoDouble(_Symbol, SYMBOL_TRADE_TICK_SIZE), tv = SymbolInfoDouble(_Symbol, SYMBOL_TRADE_TICK_VALUE_LOSS);
   if (tv <= 0) tv = SymbolInfoDouble(_Symbol, SYMBOL_TRADE_TICK_VALUE);
   return ts > 0 ? jarak / ts * tv * Lot : 0;
}
int HapusOrderDonchian() {
   int n = 0;
   for (int i = OrdersTotal() - 1; i >= 0; i--) {
      ulong t = OrderGetTicket(i);
      if (t && OrderGetString(ORDER_SYMBOL) == _Symbol && (ulong)OrderGetInteger(ORDER_MAGIC) == MagicDonchian) { if (tD.OrderDelete(t)) n++; }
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
   tD.SetExpertMagicNumber(MagicDonchian); tD.SetDeviationInPoints(50);
   tA.SetExpertMagicNumber(MagicAsia);     tA.SetDeviationInPoints(50);
   if (PakaiDonchian) {
      hAtr = iATR(_Symbol, TF, AtrPeriode);
      if (hAtr == INVALID_HANDLE) { Print("Gagal bikin ATR"); return INIT_FAILED; }
   }
   EventSetTimer(10);
   ulong tk; if (Posisi(MagicDonchian, tk)) tiketD = tk; if (Posisi(MagicAsia, tk)) tiketA = tk;
   string info = StringFormat("lot %.2f · Donchian %s · Asia %s (BUY %02d:00 New York → %02d:00 UTC)", Lot, PakaiDonchian ? "ON" : "OFF", PakaiAsia ? "ON" : "OFF", AsiaMasukNY, AsiaTutupUTC);
   Print("ZaaXauGabung siap di ", _Symbol, " · ", info);
   if (!MQLInfoInteger(MQL_TESTER))
      Telegram(StringFormat("🔌 EA nyala di %s (%s %s) · saldo %.2f %s · %s.", _Symbol, AccountInfoString(ACCOUNT_SERVER),
         AccountInfoInteger(ACCOUNT_TRADE_MODE) == ACCOUNT_TRADE_MODE_REAL ? "REAL" : "DEMO", AccountInfoDouble(ACCOUNT_BALANCE), AccountInfoString(ACCOUNT_CURRENCY), info));
   Cek();
   return INIT_SUCCEEDED;
}
void OnDeinit(const int reason) {
   // MT5/laptop ditutup → order buy/sell stop jangan ditinggal di server (kepicu tanpa ada yang ngurus)
   if (!MQLInfoInteger(MQL_TESTER) && HapusOrderDonchian() > 0) Print("[Donchian] EA berhenti (alasan ", reason, ") → order pending dihapus, dipasang lagi begitu EA nyala");
   EventKillTimer(); if (hAtr != INVALID_HANDLE) IndicatorRelease(hAtr); Comment(""); }
void OnTimer() { Cek(); }
void OnTick()  { if (MQLInfoInteger(MQL_TESTER)) Cek(); }

void Cek() {
   string sD = "Donchian OFF";
   if (PakaiDonchian) sD = CekDonchian();
   else if (HapusOrderDonchian() > 0) Print("[Donchian] OFF → order buy/sell stop yang nyangkut dihapus");   // biar nggak kepicu sendiri di server
   string sA = CekAsia();
   Comment("Zaa XAU Gabung\n" + sD + "\n" + sA);
}

// ---------------------------------------------------------------- B. Asia
// waktu tutup = jam AsiaTutupUTC pertama di hari kerja (Sen–Jum) sesudah posisi dibuka
datetime BatasTutupAsia(datetime bukaGmt) {
   MqlDateTime t; TimeToStruct(bukaGmt, t);
   datetime d = StringToTime(StringFormat("%04d.%02d.%02d %02d:00", t.year, t.mon, t.day, AsiaTutupUTC));
   if (d <= bukaGmt) d += 86400;
   for (int k = 0; k < 4; k++) { TimeToStruct(d, t); if (t.day_of_week >= 1 && t.day_of_week <= 5) break; d += 86400; }
   return d;
}
string CekAsia() {
   ulong tk = 0;
   bool ada = Posisi(MagicAsia, tk);
   if (!ada && tiketA != 0) { LaporTutup(tiketA, MagicAsia, "Asia"); tiketA = 0; }
   datetime gmt = TimeGMT();
   if (ada) {
      PositionSelectByTicket(tk);
      // jam buka posisi dalam GMT = jam server buka − (jam server − GMT sekarang)
      datetime bukaGmt = (datetime)PositionGetInteger(POSITION_TIME) - (TimeTradeServer() - gmt);
      datetime batas = BatasTutupAsia(bukaGmt);
      if (tiketA != tk) {
         tiketA = tk;
         Lapor(StringFormat("[Asia] MASUK BUY %.2f lot @ %.2f", PositionGetDouble(POSITION_VOLUME), PositionGetDouble(POSITION_PRICE_OPEN)));
         Telegram(StringFormat("🌙 <b>[Asia] BUY %.2f lot</b> XAU @ %.2f · tutup %s WIB", PositionGetDouble(POSITION_VOLUME), PositionGetDouble(POSITION_PRICE_OPEN), TimeToString(batas + 7 * 3600, TIME_DATE | TIME_MINUTES)));
      }
      if (gmt >= batas) {
         if (tA.PositionClose(tk)) Print("[Asia] tutup jam ", AsiaTutupUTC, ":00 UTC");
         else Print("[Asia] gagal tutup: ", tA.ResultRetcodeDescription(), " (dicoba lagi 10 detik)");
      }
      return StringFormat("Asia: BUY #%I64u · floating %.2f · tutup %s WIB", tk, PositionGetDouble(POSITION_PROFIT) + PositionGetDouble(POSITION_SWAP), TimeToString(batas + 7 * 3600, TIME_DATE | TIME_MINUTES));
   }
   if (!PakaiAsia) return "Asia OFF";
   datetime ny = JamNY(gmt);
   MqlDateTime n; TimeToStruct(ny, n);
   int mnt = n.hour * 60 + n.min, mulai = AsiaMasukNY * 60;
   string tgl = StringFormat("%04d%02d%02d", n.year, n.mon, n.day);
   bool sudah = GlobalVariableCheck(KunciAsia()) && (long)GlobalVariableGet(KunciAsia()) == StringToInteger(tgl);
   if (n.day_of_week >= 1 && n.day_of_week <= 5 && mnt >= mulai && mnt < mulai + AsiaJendelaMnt && !sudah) {
      double ask = SymbolInfoDouble(_Symbol, SYMBOL_ASK), bid = SymbolInfoDouble(_Symbol, SYMBOL_BID);
      if (ask <= 0) return "Asia: nunggu harga";
      if (MaxSpreadUSD > 0 && ask - bid > MaxSpreadUSD) { Print("[Asia] spread $", DoubleToString(ask - bid, 2), " kelebaran, tunggu"); return "Asia: spread kelebaran"; }
      double saldo = AccountInfoDouble(ACCOUNT_BALANCE);
      if (AsiaMinSaldo > 0 && saldo < AsiaMinSaldo) {
         GlobalVariableSet(KunciAsia(), (double)StringToInteger(tgl));   // lewati hari ini, lapor sekali
         Lapor(StringFormat("[Asia] lewat: saldo $%.2f < minimal $%.0f (Asia nggak pakai SL)", saldo, AsiaMinSaldo));
         return "Asia: lewat (saldo kurang)";
      }
      double sl = AsiaSLDarurat > 0 ? NormalizeDouble(ask - AsiaSLDarurat, _Digits) : 0;
      if (tA.Buy(Lot, _Symbol, 0, sl, 0, "Zaa Asia")) GlobalVariableSet(KunciAsia(), (double)StringToInteger(tgl));
      else Print("[Asia] gagal BUY: ", tA.ResultRetcodeDescription());
   }
   return StringFormat("Asia: nunggu %02d:00 New York (sekarang %02d:%02d NY)", AsiaMasukNY, n.hour, n.min);
}

// ---------------------------------------------------------------- A. Donchian
string CekDonchian() {
   ulong tk = 0;
   bool ada = Posisi(MagicDonchian, tk);
   if (!ada && tiketD != 0) { LaporTutup(tiketD, MagicDonchian, "Donchian"); tiketD = 0; }
   if (ada) {
      if (HapusOrderDonchian() > 0) Print("[Donchian] order seberang dibatalkan (posisi sudah jalan)");
      if (tiketD != tk) {
         tiketD = tk;
         PositionSelectByTicket(tk);
         string arah = PositionGetInteger(POSITION_TYPE) == POSITION_TYPE_BUY ? "BUY" : "SELL";
         Lapor(StringFormat("[Donchian] MASUK %s %.2f lot @ %.2f · SL %.2f", arah, Lot, PositionGetDouble(POSITION_PRICE_OPEN), PositionGetDouble(POSITION_SL)));
         Telegram(StringFormat("🟢 <b>[Donchian] %s %.2f lot</b> XAU @ %.2f · SL %.2f", arah, Lot, PositionGetDouble(POSITION_PRICE_OPEN), PositionGetDouble(POSITION_SL)));
      }
   }
   datetime bar0 = iTime(_Symbol, TF, 0);
   if (bar0 == 0) return "Donchian: nunggu data";
   bool barBaru = bar0 != barTerakhir;
   double up, dn, hi, lo, atr;
   if (!Level(up, dn, hi, lo, atr)) return "Donchian: nunggu data";

   if (ada) {
      PositionSelectByTicket(tk);
      bool buy = PositionGetInteger(POSITION_TYPE) == POSITION_TYPE_BUY;
      string s = StringFormat("Donchian: %s #%I64u · floating %.2f · SL %.2f", buy ? "BUY" : "SELL", tk, PositionGetDouble(POSITION_PROFIT) + PositionGetDouble(POSITION_SWAP), PositionGetDouble(POSITION_SL));
      if (!barBaru) return s;
      // trailing Donchian 10: SL cuma boleh makin ngunci
      double sl = PositionGetDouble(POSITION_SL), baru = NormalizeDouble(buy ? lo : hi, _Digits);
      double bid = SymbolInfoDouble(_Symbol, SYMBOL_BID), ask = SymbolInfoDouble(_Symbol, SYMBOL_ASK);
      bool geser = buy ? (baru > sl && baru < bid) : (sl == 0 || (baru < sl && baru > ask));
      if (geser) { if (tD.PositionModify(tk, baru, 0)) Print("[Donchian] trailing SL → ", DoubleToString(baru, _Digits)); else Print("[Donchian] gagal geser SL: ", tD.ResultRetcodeDescription()); }
      else if (buy ? bid <= baru : ask >= baru) { if (tD.PositionClose(tk)) Print("[Donchian] tutup: harga sudah lewat Donchian ", DonchianKeluar); }
      barTerakhir = bar0;
      return s;
   }

   string s = StringFormat("Donchian: nunggu · buy stop %.2f · sell stop %.2f · ATR %.2f", up, dn, atr);
   if (!barBaru) return s;   // order dipasang/digeser cuma di awal candle baru
   double ask = SymbolInfoDouble(_Symbol, SYMBOL_ASK), bid = SymbolInfoDouble(_Symbol, SYMBOL_BID);
   if (ask <= 0) return s;
   if (MaxSpreadUSD > 0 && ask - bid > MaxSpreadUSD) { Print("[Donchian] spread $", DoubleToString(ask - bid, 2), " kelebaran, tunggu"); return s; }
   HapusOrderDonchian();
   double rugi = RugiUSD(AtrKali * atr), saldo = AccountInfoDouble(ACCOUNT_BALANCE);
   if (MaxRugiPersen > 0 && rugi > saldo * MaxRugiPersen / 100) {
      barTerakhir = bar0;
      Print(StringFormat("[Donchian] jeda: kena SL = rugi $%.2f > %.0f%% saldo $%.2f → nggak pasang order", rugi, MaxRugiPersen, saldo));
      return StringFormat("Donchian: JEDA (SL $%.2f > %.0f%% saldo $%.2f)", rugi, MaxRugiPersen, saldo);
   }
   up = NormalizeDouble(up, _Digits); dn = NormalizeDouble(dn, _Digits);
   double slB = NormalizeDouble(up - AtrKali * atr, _Digits), slS = NormalizeDouble(dn + AtrKali * atr, _Digits);
   bool ok = true;
   if (ask >= up)      ok = tD.Buy(Lot, _Symbol, 0, NormalizeDouble(ask - AtrKali * atr, _Digits), 0, "Zaa Donchian");
   else if (bid <= dn) ok = tD.Sell(Lot, _Symbol, 0, NormalizeDouble(bid + AtrKali * atr, _Digits), 0, "Zaa Donchian");
   else {
      ok = tD.BuyStop(Lot, up, _Symbol, slB, 0, ORDER_TIME_GTC, 0, "Zaa Donchian");
      if (ok) ok = tD.SellStop(Lot, dn, _Symbol, slS, 0, ORDER_TIME_GTC, 0, "Zaa Donchian");
      if (!ok) { Print("[Donchian] gagal pasang order: ", tD.ResultRetcodeDescription()); HapusOrderDonchian(); }
   }
   if (ok) { barTerakhir = bar0; Print(StringFormat("[Donchian] order: buy stop %.2f (SL %.2f) · sell stop %.2f (SL %.2f) · ATR %.2f", up, slB, dn, slS, atr)); }
   return s;
}
