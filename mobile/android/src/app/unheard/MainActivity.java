package app.unheard;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import android.view.WindowManager;
import android.webkit.*;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.Map;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/** Shows the app's own bundled pages. Pages come only from inside the APK. */
public class MainActivity extends Activity {
  private static final String HOST = "app.unheard.local", HOME = "https://" + HOST + "/index.html";
  private static final Map<String, String> TYPES = Map.of("html", "text/html", "js", "text/javascript", "css", "text/css", "svg", "image/svg+xml");
  private WebView web;
  private PermissionRequest waiting;

  @Override protected void onCreate(Bundle state) {
    super.onCreate(state);
    WebView.setWebContentsDebuggingEnabled((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0);
    web = new WebView(this);
    web.setBackgroundColor(0xff431945);
    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setMediaPlaybackRequiresUserGesture(false);
    s.setAllowFileAccess(false); s.setAllowContentAccess(false);
    web.addJavascriptInterface(new Bridge(), "UnheardNative");
    web.setWebViewClient(new WebViewClient() {
      @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
        Uri u = r.getUrl();
        if (!HOST.equals(u.getHost())) return null;
        String name = u.getLastPathSegment() == null ? "index.html" : u.getLastPathSegment();
        String type = TYPES.get(name.substring(name.lastIndexOf('.') + 1));
        try { if (type != null) return new WebResourceResponse(type, "utf-8", getAssets().open(name)); } catch (IOException e) { /* not found, below */ }
        return new WebResourceResponse("text/plain", "utf-8", 404, "Not found", null, new ByteArrayInputStream(new byte[0]));
      }
      @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return openOutside(r.getUrl()); }
    });
    web.setWebChromeClient(new WebChromeClient() {
      @Override public void onPermissionRequest(PermissionRequest r) {
        boolean audio = false;
        for (String x : r.getResources()) audio |= PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(x);
        if (!audio || !HOST.equals(r.getOrigin().getHost())) { r.deny(); return; }
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) { allow(r); return; }
        waiting = r; requestPermissions(new String[] {Manifest.permission.RECORD_AUDIO}, 1);
      }
    });
    setContentView(web);
    if (state == null || web.restoreState(state) == null) web.loadUrl(HOME);
  }

  private void allow(PermissionRequest r) { r.grant(new String[] {PermissionRequest.RESOURCE_AUDIO_CAPTURE}); }

  /** Guideline links open in the phone's browser, never inside the app. */
  private boolean openOutside(Uri u) {
    if (HOST.equals(u.getHost())) return false;
    if ("https".equals(u.getScheme())) try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (android.content.ActivityNotFoundException e) { /* no browser */ }
    return true;
  }

  @Override public void onRequestPermissionsResult(int code, String[] names, int[] results) {
    if (waiting == null) return;
    if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) allow(waiting); else waiting.deny();
    waiting = null;
  }
  @Override protected void onSaveInstanceState(Bundle out) { super.onSaveInstanceState(out); web.saveState(out); }
  @Override public void onBackPressed() { if (web.canGoBack()) web.goBack(); else super.onBackPressed(); }
  @Override protected void onDestroy() { web.destroy(); super.onDestroy(); }

  /** The only things the page can ask the phone to do. */
  private class Bridge {
    private final SharedPreferences prefs = getSharedPreferences("unheard", MODE_PRIVATE);

    private SecretKey secret() throws Exception {
      KeyStore ks = KeyStore.getInstance("AndroidKeyStore"); ks.load(null);
      if (ks.containsAlias("ai")) return (SecretKey) ks.getKey("ai", null);
      KeyGenerator g = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
      g.init(new KeyGenParameterSpec.Builder("ai", KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
      return g.generateKey();
    }
    @JavascriptInterface public String getKey() {
      String saved = prefs.getString("key", null);
      if (saved == null) return "";
      try {
        String[] p = saved.split(":"); Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.DECRYPT_MODE, secret(), new GCMParameterSpec(128, Base64.decode(p[0], Base64.NO_WRAP)));
        return new String(c.doFinal(Base64.decode(p[1], Base64.NO_WRAP)), StandardCharsets.UTF_8);
      } catch (Exception e) { prefs.edit().remove("key").commit(); return ""; }
    }
    @JavascriptInterface public void setKey(String key) throws Exception {
      if (key == null || key.isEmpty()) { prefs.edit().remove("key").commit(); return; }
      Cipher c = Cipher.getInstance("AES/GCM/NoPadding"); c.init(Cipher.ENCRYPT_MODE, secret());
      byte[] sealed = c.doFinal(key.getBytes(StandardCharsets.UTF_8));
      prefs.edit().putString("key", Base64.encodeToString(c.getIV(), Base64.NO_WRAP) + ":" + Base64.encodeToString(sealed, Base64.NO_WRAP)).commit();
    }
    @JavascriptInterface public void print() {
      runOnUiThread(() -> ((PrintManager) getSystemService(PRINT_SERVICE)).print("Swara brief", web.createPrintDocumentAdapter("Swara brief"), new PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4).build()));
    }
    @JavascriptInterface public void keepOn(boolean on) {
      runOnUiThread(() -> { if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); });
    }
  }
}
