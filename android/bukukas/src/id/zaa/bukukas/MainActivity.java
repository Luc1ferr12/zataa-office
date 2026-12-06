package id.zaa.bukukas;

// Buku Kas: WebView layar penuh ke docs/uang/ (GitHub Pages). Isi app = web, jadi update tampilan nggak perlu install ulang.
// Data keuangan nggak disimpan di APK; kunci tetap di localStorage WebView (sama kayak di browser).
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

public class MainActivity extends Activity {
    static final String HOME = "https://luc1ferr12.github.io/zataa-office/uang/";
    static final String HOST = "luc1ferr12.github.io";
    static final int PICK = 7;

    WebView web;
    ValueCallback<Uri[]> pending;

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        web = new WebView(this);
        boolean night = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
        web.setBackgroundColor(night ? Color.parseColor("#141311") : Color.parseColor("#f2ede3"));
        setContentView(web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setUserAgentString(s.getUserAgentString() + " BukuKasApp/1");
        s.setMediaPlaybackRequiresUserGesture(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true);

        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest req) {
                Uri u = req.getUrl();
                if (HOST.equals(u.getHost()) && u.getPath() != null && u.getPath().startsWith("/zataa-office/")) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (ActivityNotFoundException e) { /* abaikan */ }
                return true;
            }

            @Override
            public void onReceivedError(WebView v, WebResourceRequest req, WebResourceError err) {
                if (!req.isForMainFrame()) return;
                String bg = night ? "#141311" : "#f2ede3", fg = night ? "#ece6d9" : "#1d1c1a";
                v.loadDataWithBaseURL(null,
                    "<html><head><meta name='viewport' content='width=device-width,initial-scale=1'></head>"
                    + "<body style='margin:0;height:100vh;display:grid;place-items:center;background:" + bg + ";color:" + fg + ";font-family:sans-serif;text-align:center'>"
                    + "<div><p style='font-size:17px;margin:0 0 6px'>Nggak ada koneksi</p><p style='opacity:.6;font-size:14px;margin:0 0 18px'>Cek internet HP, lalu coba lagi.</p>"
                    + "<a href='" + HOME + "' style='color:" + bg + ";background:" + fg + ";padding:12px 22px;border-radius:8px;text-decoration:none'>Coba lagi</a></div></body></html>",
                    "text/html", "utf-8", null);
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            // tombol kamera di chat Nabila (foto struk / mutasi)
            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (pending != null) pending.onReceiveValue(null);
                pending = cb;
                Intent pick = new Intent(Intent.ACTION_GET_CONTENT);
                pick.addCategory(Intent.CATEGORY_OPENABLE);
                pick.setType("image/*");
                try {
                    startActivityForResult(Intent.createChooser(pick, "Foto struk / mutasi"), PICK);
                } catch (ActivityNotFoundException e) {
                    pending = null;
                    return false;
                }
                return true;
            }
        });

        if (saved != null) web.restoreState(saved);
        else web.loadUrl(HOME);
    }

    @Override
    protected void onActivityResult(int req, int res, Intent data) {
        if (req != PICK || pending == null) { super.onActivityResult(req, res, data); return; }
        pending.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(res, data));
        pending = null;
    }

    // tombol back HP: tutup lembar isian / balik ke "Hari ini" dulu (window.__appBack di app.js), baru keluar
    @Override
    public void onBackPressed() {
        web.evaluateJavascript("(window.__appBack && window.__appBack()) ? 1 : 0", (r) -> {
            if ("1".equals(r)) return;
            if (web.canGoBack()) web.goBack();
            else moveTaskToBack(true);
        });
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    @Override
    protected void onResume() { super.onResume(); web.onResume(); }

    @Override
    protected void onPause() { web.onPause(); super.onPause(); }
}
