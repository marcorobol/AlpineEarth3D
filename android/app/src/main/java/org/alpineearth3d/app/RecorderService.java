package org.alpineearth3d.app;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import androidx.core.app.ServiceCompat;
import androidx.core.content.ContextCompat;
import java.io.BufferedReader;
import java.io.File;
import java.io.FileReader;
import java.io.FileWriter;
import java.io.IOException;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

/**
 * Registrazione della traccia a schermo spento: servizio in primo piano con il GPS di Android (LocationManager, senza
 * Google Play Services). I punti vanno in un file, una riga per punto; con la diretta accesa quelli nuovi si inviano
 * ogni minuto, e senza segnale aspettano.
 */
public class RecorderService extends Service implements LocationListener {

    static final String START = "start";
    static final String STOP = "stop";
    /** Invia subito (appena creata la diretta). */
    static final String SEND = "send";
    static final String PAUSE = "pause";
    static final String RESUME = "resume";
    /** In diretta un punto ogni tanto basta (il file li tiene tutti): consuma meno batteria, rete e quote del server. */
    private static final long LIVE_EVERY_MS = 15_000;
    static final String PREFS = "recorder";
    static final String TRACK = "traccia.csv";
    private static final String CHANNEL = "registrazione";
    private static final int BATCH = 500;

    private ScheduledExecutorService uploader;
    private PowerManager.WakeLock wakeLock;

    private SharedPreferences prefs() {
        return getSharedPreferences(PREFS, MODE_PRIVATE);
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && STOP.equals(intent.getAction())) {
            finish();
            return START_NOT_STICKY;
        }
        // Riavviato dal sistema: si conta, per capire se il telefono la interrompe.
        if (intent == null && prefs().getBoolean("recording", false)) prefs().edit().putInt("restarts", prefs().getInt("restarts", 0) + 1).apply();
        // Riavviato dal sistema (intent nullo): si riprende solo se si stava registrando.
        if (intent == null && !prefs().getBoolean("recording", false)) {
            stopSelf();
            return START_NOT_STICKY;
        }
        if (uploader != null) {
            String action = intent == null ? null : intent.getAction();
            if (SEND.equals(action)) uploader.execute(this::upload);
            if (PAUSE.equals(action)) pause();
            if (RESUME.equals(action)) resume();
            return START_STICKY;
        }
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
            stopSelf();
            return START_NOT_STICKY;
        }
        NotificationManager notifications = getSystemService(NotificationManager.class);
        notifications.createNotificationChannel(new NotificationChannel(CHANNEL, "Registrazione", NotificationManager.IMPORTANCE_LOW));
        PendingIntent open = PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
        Notification notification = new Notification.Builder(this, CHANNEL)
            .setContentTitle("Registro la traccia")
            .setContentText("Tocca per aprire Alpine Earth 3D")
            .setSmallIcon(R.drawable.ic_stat_mountain)
            .setContentIntent(open)
            .setOngoing(true)
            .build();
        int type = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q ? ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION : 0;
        ServiceCompat.startForeground(this, 1, notification, type);
        prefs().edit().putBoolean("recording", true).apply();
        wakeLock = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "alpineearth:registrazione");
        wakeLock.acquire(24 * 3_600_000L);
        if (!prefs().getBoolean("paused", false)) listen();
        uploader = Executors.newSingleThreadScheduledExecutor();
        uploader.scheduleWithFixedDelay(this::upload, 10, 30, TimeUnit.SECONDS);
        return START_STICKY;
    }

    /** Un punto ogni 5 secondi e almeno 5 metri. Il permesso è controllato all'avvio del servizio. */
    @SuppressWarnings("MissingPermission")
    private void listen() {
        getSystemService(LocationManager.class).requestLocationUpdates(LocationManager.GPS_PROVIDER, 5_000L, 5f, this);
    }

    private void pause() {
        prefs().edit().putBoolean("paused", true).apply();
        getSystemService(LocationManager.class).removeUpdates(this);
    }

    private void resume() {
        // Il primo punto dopo la pausa comincia un tratto nuovo.
        prefs().edit().putBoolean("paused", false).putBoolean("break", true).apply();
        listen();
    }

    @Override
    public void onLocationChanged(Location location) {
        if (location.hasAccuracy() && location.getAccuracy() > 50) return;
        double altitude = location.hasAltitude() ? location.getAltitude() : Double.NaN;
        // Quota sul livello del mare quando il telefono la sa dare, altrimenti quella del GPS (alcune decine di metri più alta).
        if (Build.VERSION.SDK_INT >= 34 && location.hasMslAltitude()) altitude = location.getMslAltitudeMeters();
        String alt = Double.isNaN(altitude) ? "" : String.valueOf(Math.round(altitude));
        try (FileWriter out = new FileWriter(new File(getFilesDir(), TRACK), true)) {
            String mark = prefs().getBoolean("break", false) ? ",1" : "";
            out.write(String.format(Locale.ROOT, "%d,%.6f,%.6f,%s%s%n", location.getTime(), location.getLatitude(), location.getLongitude(), alt, mark));
            if (!mark.isEmpty()) prefs().edit().putBoolean("break", false).apply();
        } catch (IOException e) {
            android.util.Log.w("Recorder", "punto non scritto", e);
        }
    }

    @Override
    public void onProviderDisabled(String provider) {}

    @Override
    public void onProviderEnabled(String provider) {}

    /** Le righe del file come elementi JSON [t, lat, lon, quota]. */
    static List<String> read(File file, int skip, int max) throws IOException {
        List<String> out = new ArrayList<>();
        if (!file.exists()) return out;
        try (BufferedReader in = new BufferedReader(new FileReader(file))) {
            String line;
            int n = 0;
            while ((line = in.readLine()) != null && out.size() < max) {
                String[] p = line.split(",", -1);
                if (n++ < skip || p.length < 4) continue;
                out.add("[" + p[0] + "," + p[1] + "," + p[2] + "," + (p[3].isEmpty() ? "null" : p[3]) + (p.length > 4 ? ",1" : "") + "]");
            }
        }
        return out;
    }

    private void upload() {
        String url = prefs().getString("url", "");
        String key = prefs().getString("key", "");
        if (url.isEmpty() || key.isEmpty()) return;
        try {
            while (true) {
                int sent = prefs().getInt("sent", 0);
                List<String> lines = read(new File(getFilesDir(), TRACK), sent, BATCH);
                if (lines.isEmpty()) return;
                long last = prefs().getLong("lastSent", 0);
                List<String> points = new ArrayList<>();
                for (String point : lines) {
                    long time = Long.parseLong(point.substring(1, point.indexOf(',')));
                    if (time - last < LIVE_EVERY_MS) continue;
                    points.add(point);
                    last = time;
                }
                if (!points.isEmpty()) {
                    HttpURLConnection connection = (HttpURLConnection) new URL(url).openConnection();
                    connection.setRequestMethod("POST");
                    connection.setRequestProperty("Authorization", "Bearer " + key);
                    connection.setRequestProperty("Content-Type", "application/json");
                    connection.setConnectTimeout(20_000);
                    connection.setReadTimeout(20_000);
                    connection.setDoOutput(true);
                    try (OutputStream out = connection.getOutputStream()) {
                        out.write(("[" + String.join(",", points) + "]").getBytes(StandardCharsets.UTF_8));
                    }
                    int status = connection.getResponseCode();
                    connection.disconnect();
                    // Diretta scaduta o interrotta: si smette di inviare.
                    if (status == 404 || status == 401) prefs().edit().putString("url", "").apply();
                    if (status != 200) return;
                }
                prefs().edit().putInt("sent", sent + lines.size()).putLong("lastSent", last).apply();
                if (lines.size() < BATCH) return;
            }
        } catch (IOException e) {
            // Senza segnale: si riprova al prossimo giro.
        }
    }

    private void finish() {
        prefs().edit().putBoolean("recording", false).putBoolean("paused", false).putBoolean("break", false).apply();
        getSystemService(LocationManager.class).removeUpdates(this);
        if (uploader != null) {
            // Gli ultimi punti, poi basta.
            uploader.execute(this::upload);
            uploader.shutdown();
            uploader = null;
        }
        if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE);
        stopSelf();
    }
}
