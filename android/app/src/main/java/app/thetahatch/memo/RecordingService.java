package app.thetahatch.memo;

import android.app.*;
import android.content.*;
import android.content.pm.ServiceInfo;
import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.MediaRecorder;
import android.os.*;
import java.io.*;
import org.json.*;

// Voice memo: records in the foreground (keeps going with the screen off and when the app is
// left), keeps the sound as .m4a in the note and then writes it out as text (Transcriber).
// Captured as 16 kHz mono PCM so the phone's own speech recognizer can read the same recording.
//
// Nothing recorded is lost: the PCM goes to files/rec/ (not the cache) with a small .json beside it
// (which note, when). If the app is ended while recording or while saving, the next start picks
// the recording up again (recover): it is saved into its note and written out as text.
public class RecordingService extends Service {
  public static final String STOP = "app.thetahatch.memo.STOP_RECORDING";
  static final int RATE = 16000;
  public static volatile String activeNote = "";
  public static volatile long startTime = 0;
  public static volatile int level = 0; // 0..100, for the meter on screen
  public static volatile boolean saving = false;
  static volatile boolean running;
  Thread worker;
  File pcm;
  String name;

  public static void start(Context c, String noteId) {
    Intent i = new Intent(c, RecordingService.class).putExtra("note", noteId);
    if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i);
    else c.startService(i);
  }

  public static void stop(Context c) {
    // Saying "saving" at once: the screen must not keep counting after 停止 was pressed.
    if (running) MainActivity.post("recording", stateJson("", 0, true));
    Intent i = new Intent(c, RecordingService.class).setAction(STOP);
    if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i);
    else c.startService(i);
  }

  static JSONObject stateJson(String note, long start, boolean saving) {
    try {
      return new JSONObject().put("note", note).put("start", start).put("saving", saving);
    } catch (JSONException e) {
      return new JSONObject();
    }
  }

  static File dir(Context c) {
    File d = new File(c.getFilesDir(), "rec");
    d.mkdirs();
    return d;
  }

  static Notification notice(Context c, String text, boolean stoppable, String note) {
    NotificationManager nm = c.getSystemService(NotificationManager.class);
    nm.createNotificationChannel(new NotificationChannel("rec", "録音", NotificationManager.IMPORTANCE_LOW));
    Intent open = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
    if (note != null && !note.isEmpty()) open.putExtra(Widgets.EXTRA_OPEN, note);
    Notification.Builder b =
        new Notification.Builder(c, "rec")
            .setSmallIcon(R.drawable.ic_stat)
            .setContentTitle("Theta Memo Hatch")
            .setContentText(text)
            .setOngoing(true)
            .setContentIntent(PendingIntent.getActivity(c, 50, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));
    if (stoppable) {
      b.setUsesChronometer(true).setWhen(startTime);
      b.addAction(new Notification.Action.Builder(null, "■ 停止して保存",
          PendingIntent.getService(c, 51, new Intent(c, RecordingService.class).setAction(STOP), PendingIntent.FLAG_IMMUTABLE)).build());
    }
    return b.build();
  }

  void foreground(Notification n) {
    if (Build.VERSION.SDK_INT >= 29) startForeground(7, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE);
    else startForeground(7, n);
  }

  @Override
  public int onStartCommand(Intent intent, int flags, int startId) {
    if (intent != null && STOP.equals(intent.getAction())) {
      foreground(notice(this, running ? "録音を保存中…" : "Theta Memo Hatch", false, activeNote));
      finish();
      return START_NOT_STICKY;
    }
    if (running || saving) return START_NOT_STICKY;
    String note = intent == null ? "" : intent.getStringExtra("note");
    startTime = System.currentTimeMillis();
    foreground(notice(this, "録音中", true, note));
    try {
      begin(note == null ? "" : note);
    } catch (Exception e) {
      MainActivity.post("error", "録音を開始できません：" + e.getMessage());
      MainActivity.post("recording", stateJson("", 0, false));
      stopForeground(true);
      stopSelf();
    }
    return START_NOT_STICKY;
  }

  void begin(String note) throws Exception {
    if (checkSelfPermission(android.Manifest.permission.RECORD_AUDIO) != android.content.pm.PackageManager.PERMISSION_GRANTED)
      throw new IOException("マイクの使用が許可されていません");
    int min = AudioRecord.getMinBufferSize(RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT);
    AudioRecord rec = new AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, RATE, AudioFormat.CHANNEL_IN_MONO,
        AudioFormat.ENCODING_PCM_16BIT, Math.max(min * 4, 64000));
    if (rec.getState() != AudioRecord.STATE_INITIALIZED) throw new IOException("マイクを使えません");
    name = Store.newName(".m4a");
    pcm = new File(dir(this), name + ".pcm");
    // Which note and when, for picking the recording up again if the app is ended.
    try (Writer w = new OutputStreamWriter(new FileOutputStream(new File(dir(this), name + ".json")), "UTF-8")) {
      w.write(new JSONObject().put("note", note).put("name", name).put("start", startTime).toString());
    }
    activeNote = note;
    running = true;
    rec.startRecording();
    worker =
        new Thread(
            () -> {
              byte[] buf = new byte[3200];
              long since = 0;
              try (FileOutputStream fo = new FileOutputStream(pcm); OutputStream out = new BufferedOutputStream(fo, 64 * 1024)) {
                while (running) {
                  int n = rec.read(buf, 0, buf.length);
                  if (n <= 0) continue;
                  out.write(buf, 0, n);
                  // On disk every few seconds, so an ended app loses at most a moment.
                  if ((since += n) >= RATE * 2 * 5) {
                    out.flush();
                    since = 0;
                  }
                  int peak = 0;
                  for (int i = 0; i + 1 < n; i += 2) peak = Math.max(peak, Math.abs((short) ((buf[i] & 0xff) | (buf[i + 1] << 8))));
                  level = Math.min(100, peak * 100 / 20000);
                }
              } catch (Exception e) {
                MainActivity.post("error", "録音を保存できません：" + e.getMessage());
              } finally {
                try {
                  rec.stop();
                } catch (Exception ignored) {
                }
                rec.release();
              }
            });
    worker.start();
    MainActivity.post("recording", stateJson(note, startTime, false));
  }

  void finish() {
    if (!running) {
      if (!saving) {
        stopForeground(true);
        stopSelf();
      }
      return;
    }
    running = false;
    saving = true;
    final String note = activeNote, file = name;
    final long dur = System.currentTimeMillis() - startTime;
    activeNote = "";
    startTime = 0;
    level = 0;
    MainActivity.post("recording", stateJson("", 0, true));
    new Thread(
            () -> {
              try {
                worker.join(5000);
              } catch (InterruptedException ignored) {
              }
              save(this, note, file, dur, false, () -> {
                saving = false;
                MainActivity.post("recording", stateJson("", 0, false));
                stopForeground(true);
                stopSelf();
              });
            })
        .start();
  }

  // PCM → .m4a in the note → text. Also used for a recording found after the app was ended.
  // Runs off the main thread; done runs on the main thread when everything is finished.
  static void save(Context c, String note, String file, long dur, boolean inNote, Runnable done) {
    File raw = new File(dir(c), file + ".pcm"), meta = new File(dir(c), file + ".json");
    try {
      Store s = Store.get(c);
      File m4a = s.mediaFile(file);
      if (!m4a.isFile() || m4a.length() == 0) AudioCodec.encodeM4a(raw, RATE, 1, m4a);
      String target = inNote ? note : Memo.recorded(c, note, file, dur > 0 ? dur : raw.length() * 1000L / (RATE * 2L));
      // The sound is in the note now; from here only the text is left to do.
      try (Writer w = new OutputStreamWriter(new FileOutputStream(meta), "UTF-8")) {
        w.write(new JSONObject().put("note", target).put("name", file).put("saved", true).toString());
      }
      new Handler(Looper.getMainLooper()).post(() -> Transcriber.run(c, target, file, raw, RATE, 1, () -> {
        raw.delete();
        meta.delete();
        done.run();
      }));
    } catch (Exception e) {
      MainActivity.post("error", "録音を保存できません：" + e.getMessage() + "（次にアプリを開いたときにもう一度試します）");
      new Handler(Looper.getMainLooper()).post(done);
    }
  }

  // Recordings left behind by an ended app (or an old version's cache): save them now.
  public static void recover(Context c) {
    if (running || saving) return;
    File[] metas = dir(c).listFiles((d, n) -> n.endsWith(".json"));
    if (metas == null) return;
    for (File m : metas) {
      try {
        JSONObject j = new JSONObject(Store.readText(m));
        String file = j.getString("name");
        File raw = new File(dir(c), file + ".pcm");
        if (!raw.isFile() || raw.length() < RATE) {
          raw.delete();
          m.delete();
          continue;
        }
        saving = true;
        MainActivity.post("toast", j.optBoolean("saved") ? "前の録音を文字にしています" : "途中で止まった録音を保存しています");
        final boolean[] wait = {true};
        save(c, j.optString("note"), file, 0, j.optBoolean("saved"), () -> {
          saving = false;
          synchronized (wait) {
            wait[0] = false;
            wait.notifyAll();
          }
        });
        synchronized (wait) {
          while (wait[0]) wait.wait(600_000);
        }
      } catch (Exception e) {
        saving = false;
      }
    }
  }

  @Override
  public IBinder onBind(Intent intent) {
    return null;
  }
}
