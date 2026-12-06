//+------------------------------------------------------------------+
//| ZaaMonitor.mq5 — pencatat akun buat tab Trading → EA MT5 di web   |
//|                                                                  |
//| Nggak buka/tutup posisi apa pun. Tiap 60 detik nulis              |
//| Common\Files\zaa_ea_live.json: saldo, ekuitas, posisi kebuka,     |
//| riwayat deal 120 hari, chart mana pasang EA apa, tombol Algo.     |
//| File itu dikirim ke VPS tiap 5 menit oleh ea-sync.mjs (Task        |
//| Scheduler laptop "Zaa EA Sync") → web zaa office.                  |
//|                                                                  |
//| Pasang di SATU chart mana aja (mis. chart EURUSDm yang kosong     |
//| atau chart baru). Satu chart cuma bisa satu EA, jadi jangan di    |
//| chart yang udah ada EA trading.                                  |
//+------------------------------------------------------------------+
#property copyright "Zaa Office"
#property version   "1.00"
#property strict

input int    HariRiwayat = 120;                 // riwayat deal berapa hari ke belakang
input int    MaxDeal     = 600;                 // maksimal deal yang ditulis (terbaru)
input string NamaFile    = "zaa_ea_live.json";  // di Common\Files

string Esc(string s) { StringReplace(s, "\\", "\\\\"); StringReplace(s, "\"", "\\\""); return s; }
string D(double v, int dg = 2) { return DoubleToString(v, dg); }

int OnInit() { EventSetTimer(60); Tulis(); Print("ZaaMonitor jalan: nulis Common\\Files\\", NamaFile, " tiap 60 detik"); return INIT_SUCCEEDED; }
void OnDeinit(const int r) { EventKillTimer(); }
void OnTimer() { Tulis(); }
void OnTick() {}

void Tulis() {
   long geser = (long)(TimeTradeServer() - TimeGMT());       // jam server − UTC (detik)
   string j = "{";
   j += StringFormat("\"at\":%I64d,\"server_offset\":%I64d,", (long)TimeGMT(), geser);
   j += StringFormat("\"login\":%I64d,\"server\":\"%s\",\"real\":%s,\"currency\":\"%s\",", AccountInfoInteger(ACCOUNT_LOGIN), Esc(AccountInfoString(ACCOUNT_SERVER)),
                     AccountInfoInteger(ACCOUNT_TRADE_MODE) == ACCOUNT_TRADE_MODE_REAL ? "true" : "false", AccountInfoString(ACCOUNT_CURRENCY));
   j += StringFormat("\"balance\":%s,\"equity\":%s,\"margin\":%s,\"margin_level\":%s,\"leverage\":%I64d,", D(AccountInfoDouble(ACCOUNT_BALANCE)), D(AccountInfoDouble(ACCOUNT_EQUITY)),
                     D(AccountInfoDouble(ACCOUNT_MARGIN)), D(AccountInfoDouble(ACCOUNT_MARGIN_LEVEL), 1), AccountInfoInteger(ACCOUNT_LEVERAGE));
   j += StringFormat("\"algo\":%s,", TerminalInfoInteger(TERMINAL_TRADE_ALLOWED) ? "true" : "false");

   // chart yang kebuka + EA yang nempel
   j += "\"charts\":[";
   bool first = true;
   for (long c = ChartFirst(); c >= 0; c = ChartNext(c)) {
      string ea = ChartGetString(c, CHART_EXPERT_NAME);
      if (!first) j += ","; first = false;
      j += StringFormat("{\"symbol\":\"%s\",\"tf\":\"%s\",\"ea\":\"%s\"}", Esc(ChartSymbol(c)), StringSubstr(EnumToString(ChartPeriod(c)), 7), Esc(ea));
   }
   j += "],";

   // posisi kebuka
   j += "\"positions\":[";
   first = true;
   for (int i = 0; i < PositionsTotal(); i++) {
      ulong t = PositionGetTicket(i); if (!t) continue;
      if (!first) j += ","; first = false;
      string sym = PositionGetString(POSITION_SYMBOL); int dg = (int)SymbolInfoInteger(sym, SYMBOL_DIGITS);
      j += StringFormat("{\"ticket\":%I64u,\"symbol\":\"%s\",\"magic\":%I64d,\"type\":\"%s\",\"lot\":%s,\"open\":%s,\"price\":%s,\"sl\":%s,\"tp\":%s,\"t\":%I64d,\"profit\":%s}",
         t, Esc(sym), PositionGetInteger(POSITION_MAGIC), PositionGetInteger(POSITION_TYPE) == POSITION_TYPE_BUY ? "BUY" : "SELL", D(PositionGetDouble(POSITION_VOLUME)),
         D(PositionGetDouble(POSITION_PRICE_OPEN), dg), D(PositionGetDouble(POSITION_PRICE_CURRENT), dg), D(PositionGetDouble(POSITION_SL), dg), D(PositionGetDouble(POSITION_TP), dg),
         (long)PositionGetInteger(POSITION_TIME) - geser, D(PositionGetDouble(POSITION_PROFIT) + PositionGetDouble(POSITION_SWAP)));
   }
   j += "],";

   // riwayat: deal keluar (posisi ditutup) + setoran/tarikan. Magic posisi diambil dari deal masuk (tutup manual = magic 0)
   j += "\"deals\":[";
   datetime dari = TimeTradeServer() - HariRiwayat * 86400;
   if (HistorySelect(dari, TimeTradeServer() + 3600)) {
      int n = HistoryDealsTotal(), mulai = 0, hit = 0;
      for (int i = n - 1; i >= 0 && hit < MaxDeal; i--) { ulong d = HistoryDealGetTicket(i); long ty = HistoryDealGetInteger(d, DEAL_TYPE);
         if (HistoryDealGetInteger(d, DEAL_ENTRY) == DEAL_ENTRY_OUT || ty == DEAL_TYPE_BALANCE) { hit++; mulai = i; } }
      first = true;
      for (int i = mulai; i < n; i++) {
         ulong d = HistoryDealGetTicket(i);
         long ty = HistoryDealGetInteger(d, DEAL_TYPE);
         double uang = HistoryDealGetDouble(d, DEAL_PROFIT) + HistoryDealGetDouble(d, DEAL_SWAP) + HistoryDealGetDouble(d, DEAL_COMMISSION);
         long t = (long)HistoryDealGetInteger(d, DEAL_TIME) - geser;
         if (ty == DEAL_TYPE_BALANCE) {
            if (!first) j += ","; first = false;
            j += StringFormat("{\"t\":%I64d,\"kind\":\"balance\",\"profit\":%s}", t, D(uang));
            continue;
         }
         if (HistoryDealGetInteger(d, DEAL_ENTRY) != DEAL_ENTRY_OUT) continue;
         long pos = HistoryDealGetInteger(d, DEAL_POSITION_ID), magic = HistoryDealGetInteger(d, DEAL_MAGIC);
         double masuk = 0; long tIn = 0;
         for (int k = i - 1; k >= 0; k--) {
            ulong e = HistoryDealGetTicket(k);
            if (HistoryDealGetInteger(e, DEAL_POSITION_ID) == pos && HistoryDealGetInteger(e, DEAL_ENTRY) == DEAL_ENTRY_IN) {
               magic = HistoryDealGetInteger(e, DEAL_MAGIC); masuk = HistoryDealGetDouble(e, DEAL_PRICE); tIn = (long)HistoryDealGetInteger(e, DEAL_TIME) - geser; break;
            }
         }
         string sym = HistoryDealGetString(d, DEAL_SYMBOL); int dg = (int)SymbolInfoInteger(sym, SYMBOL_DIGITS);
         if (!first) j += ","; first = false;
         // deal keluar BUY = nutup posisi SELL, dan sebaliknya
         j += StringFormat("{\"t\":%I64d,\"t_in\":%I64d,\"kind\":\"trade\",\"symbol\":\"%s\",\"magic\":%I64d,\"type\":\"%s\",\"lot\":%s,\"open\":%s,\"close\":%s,\"profit\":%s}",
            t, tIn, Esc(sym), magic, ty == DEAL_TYPE_BUY ? "SELL" : "BUY", D(HistoryDealGetDouble(d, DEAL_VOLUME)), D(masuk, dg), D(HistoryDealGetDouble(d, DEAL_PRICE), dg), D(uang));
      }
   }
   j += "]}";

   int f = FileOpen(NamaFile, FILE_WRITE | FILE_TXT | FILE_COMMON | FILE_ANSI);
   if (f == INVALID_HANDLE) { Print("ZaaMonitor: gagal nulis ", NamaFile, " (err ", GetLastError(), ")"); return; }
   FileWriteString(f, j); FileClose(f);
}
