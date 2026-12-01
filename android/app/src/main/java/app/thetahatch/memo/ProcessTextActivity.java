package app.thetahatch.memo;

import android.app.Activity;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.os.Bundle;
import android.widget.Toast;
import org.json.JSONObject;

// The text-selection menu of any app (コピー・共有… → "メモハッチにメモ" / "メモして貼る"):
// ACTION_PROCESS_TEXT. The selected text becomes a new note at once; "貼る" also pins it (it shows
// in Theta Home Hatch's MemoHatch tab) and puts a sticky on Home's home screen (Home 1.28.0+,
// app.thetahatch.action.STICK), or else asks the launcher for a one-note widget.
// The selection in the other app is left as it is (no result is returned).
public class ProcessTextActivity extends Activity {
  @Override
  protected void onCreate(Bundle b) {
    super.onCreate(b);
    boolean stick = getIntent().getComponent() != null && getIntent().getComponent().getClassName().endsWith("Stick");
    try {
      CharSequence cs = getIntent().getCharSequenceExtra(Intent.EXTRA_PROCESS_TEXT);
      String text = cs == null ? "" : cs.toString().trim();
      if (text.isEmpty()) {
        Toast.makeText(this, "選んだ文字がありませんでした", Toast.LENGTH_SHORT).show();
        finish();
        return;
      }
      Store s = Store.get(this);
      JSONObject n = Store.empty();
      n.put("body", text);
      if (stick) n.put("pinned", true).put("color", "yellow");
      String from = caller();
      if (!from.isEmpty()) n.put("title", from + " から");
      s.put(n);
      Widgets.update(this);
      MainActivity.post("changed", n.getString("id"));
      SyncJob.soon(this);
      if (stick && SeriesProvider.stickOnHome(this, n)) {
        // Home says "ホームに付箋を貼りました" itself.
      } else if (stick) {
        AppWidgetManager m = AppWidgetManager.getInstance(this);
        String id = n.getString("id");
        if (m.isRequestPinAppWidgetSupported()) {
          PendingIntent placed = PendingIntent.getBroadcast(this, id.hashCode(), new Intent(this, Widgets.Pinned.class).putExtra(Widgets.EXTRA_OPEN, id),
              PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_MUTABLE);
          m.requestPinAppWidget(new ComponentName(this, Widgets.NoteWidget.class), null, placed);
          Toast.makeText(this, "メモしました。ホーム画面に置く場所を選んでください", Toast.LENGTH_LONG).show();
        } else Toast.makeText(this, "メモしてピン留めしました（このホーム画面には自動で置けません）", Toast.LENGTH_LONG).show();
      } else Toast.makeText(this, "Theta Memo にメモしました", Toast.LENGTH_SHORT).show();
    } catch (Exception e) {
      Toast.makeText(this, "メモできませんでした：" + e.getMessage(), Toast.LENGTH_LONG).show();
    }
    finish();
  }

  // The app the text came from ("Gmail から"), when Android tells us.
  String caller() {
    try {
      String pkg = getReferrer() != null ? getReferrer().getHost() : null;
      if (pkg == null || pkg.equals(getPackageName())) return "";
      ApplicationInfo ai = getPackageManager().getApplicationInfo(pkg, 0);
      return String.valueOf(getPackageManager().getApplicationLabel(ai));
    } catch (Exception e) {
      return "";
    }
  }
}
