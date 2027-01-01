package com.miumiu.gateskipper;
import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.LinearLayout;
import android.widget.EditText;
import android.widget.Button;
import java.io.BufferedReader;
import java.io.InputStreamReader;
public class MainActivity extends Activity {
    private WebView web; private EditText bar; private String script;
    @Override protected void onCreate(Bundle s) {
        super.onCreate(s);
        script = readAsset();
        LinearLayout root = new LinearLayout(this); root.setOrientation(LinearLayout.VERTICAL);
        LinearLayout top = new LinearLayout(this);
        bar = new EditText(this); bar.setHint("粘贴假门链接"); bar.setSingleLine(true);
        Button go = new Button(this); go.setText("直达");
        top.addView(bar, new LinearLayout.LayoutParams(0, -2, 1)); top.addView(go);
        web = new WebView(this);
        WebSettings ws = web.getSettings();
        ws.setJavaScriptEnabled(true); ws.setDomStorageEnabled(true); ws.setLoadWithOverviewMode(true); ws.setUseWideViewPort(true);
        web.setWebChromeClient(new WebChromeClient());
        web.setWebViewClient(new WebViewClient() {
            @Override public void onPageFinished(WebView v, String url) {
                bar.setText(url);
                if (script != null) v.evaluateJavascript(script, null);
            }
        });
        go.setOnClickListener(v -> load(bar.getText().toString().trim()));
        root.addView(top); root.addView(web, new LinearLayout.LayoutParams(-1, 0, 1));
        setContentView(root);
        handle(getIntent());
    }
    @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); handle(i); }
    private void handle(Intent i) {
        Uri d = i == null ? null : i.getData();
        if (d != null) load(d.toString());
        else if (web.getUrl() == null) web.loadDataWithBaseURL(null,
          "<body style='background:#0a0a0f;color:#fff;font-family:sans-serif;padding:32px'><h2>缪缪假门直达 🐾</h2><p>把这个 App 设为默认浏览器，X 里关掉应用内浏览器，以后点假门链接自动跳过直达本体。也可以在上面粘贴链接点直达。</p></body>",
          "text/html", "utf-8", null);
    }
    private void load(String u) {
        if (u.isEmpty()) return;
        if (!u.startsWith("http")) u = "https://" + u;
        bar.setText(u); web.loadUrl(u);
    }
    private String readAsset() {
        try {
            BufferedReader r = new BufferedReader(new InputStreamReader(getAssets().open("content.js"), "UTF-8"));
            StringBuilder b = new StringBuilder(); String l;
            while ((l = r.readLine()) != null) b.append(l).append('\n');
            return b.toString();
        } catch (Exception e) { return null; }
    }
    @Override public void onBackPressed() { if (web.canGoBack()) web.goBack(); else super.onBackPressed(); }
}
