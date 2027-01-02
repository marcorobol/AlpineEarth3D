package org.alpineearth3d.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.net.Uri;
import android.os.PowerManager;
import android.provider.Settings;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.BatteryManager;
import android.os.Build;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.File;
import java.io.IOException;

/** Comandi della registrazione per la pagina web (src/native/recorder.ts). */
@CapacitorPlugin(
    name = "Recorder",
    permissions = {
        @Permission(alias = "location", strings = { Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION }),
        @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS })
    }
)
public class RecorderPlugin extends Plugin {

    private SharedPreferences prefs() {
        return getContext().getSharedPreferences(RecorderService.PREFS, Context.MODE_PRIVATE);
    }

    /** Carica della batteria in percentuale, -1 se il telefono non la dice. */
    private int battery() {
        int level = getContext().getSystemService(BatteryManager.class).getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY);
        return level >= 0 && level <= 100 ? level : -1;
    }

    @PluginMethod
    public void start(PluginCall call) {
        boolean notify = Build.VERSION.SDK_INT >= 33 && getPermissionState("notifications") != PermissionState.GRANTED;
        if (getPermissionState("location") != PermissionState.GRANTED || notify) {
            requestPermissionForAliases(Build.VERSION.SDK_INT >= 33 ? new String[] { "location", "notifications" } : new String[] { "location" }, call, "granted");
            return;
        }
        begin(call);
    }

    /** Senza notifiche si registra lo stesso; senza posizione precisa no. */
    @PermissionCallback
    private void granted(PluginCall call) {
        if (getPermissionState("location") != PermissionState.GRANTED) {
            call.reject("Serve il permesso di posizione precisa.");
            return;
        }
        begin(call);
    }

    private void begin(PluginCall call) {
        if (!prefs().getBoolean("recording", false)) {
            File track = new File(getContext().getFilesDir(), RecorderService.TRACK);
            // L'uscita precedente resta in un file a parte.
            if (track.exists() && !track.renameTo(new File(getContext().getFilesDir(), "precedente.csv"))) track.delete();
            // Ogni uscita parte senza diretta.
            prefs().edit().putInt("sent", 0).putLong("lastSent", 0).putString("url", "").putString("key", "").putBoolean("paused", false).putBoolean("break", false).putInt("batteryStart", battery()).putInt("restarts", 0).apply();
        }
        ContextCompat.startForegroundService(getContext(), new Intent(getContext(), RecorderService.class).setAction(RecorderService.START));
        call.resolve();
    }

    /** Accende (o spegne, con url vuoto) l'invio in diretta, dall'inizio dell'uscita. */
    @PluginMethod
    public void live(PluginCall call) {
        prefs().edit().putString("url", call.getString("url", "")).putString("key", call.getString("key", "")).putInt("sent", 0).putLong("lastSent", 0).apply();
        if (prefs().getBoolean("recording", false)) getContext().startService(new Intent(getContext(), RecorderService.class).setAction(RecorderService.SEND));
        call.resolve();
    }

    /** Chiede ad Android di non limitare l'app per risparmiare batteria (finestra di sistema). */
    @PluginMethod
    @SuppressLint("BatteryLife")
    public void unrestrict(PluginCall call) {
        getActivity().startActivity(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getContext().getPackageName())));
        call.resolve();
    }

    @PluginMethod
    public void pause(PluginCall call) {
        command(RecorderService.PAUSE);
        call.resolve();
    }

    @PluginMethod
    public void resume(PluginCall call) {
        command(RecorderService.RESUME);
        call.resolve();
    }

    private void command(String action) {
        if (prefs().getBoolean("recording", false)) getContext().startService(new Intent(getContext(), RecorderService.class).setAction(action));
    }

    @PluginMethod
    public void stop(PluginCall call) {
        getContext().startService(new Intent(getContext(), RecorderService.class).setAction(RecorderService.STOP));
        call.resolve();
    }

    /** Se si registra, quanti punti sono stati inviati e i punti dell'uscita in corso (o dell'ultima). */
    @PluginMethod
    public void status(PluginCall call) {
        try {
            JSArray points = new JSArray("[" + String.join(",", RecorderService.read(new File(getContext().getFilesDir(), RecorderService.TRACK), 0, 100_000)) + "]");
            JSObject out = new JSObject();
            out.put("recording", prefs().getBoolean("recording", false));
            out.put("paused", prefs().getBoolean("paused", false));
            out.put("sent", prefs().getInt("sent", 0));
            out.put("restarts", prefs().getInt("restarts", 0));
            out.put("unrestricted", getContext().getSystemService(PowerManager.class).isIgnoringBatteryOptimizations(getContext().getPackageName()));
            out.put("battery", battery());
            out.put("batteryStart", prefs().getInt("batteryStart", -1));
            out.put("points", points);
            call.resolve(out);
        } catch (IOException | org.json.JSONException e) {
            call.reject("Traccia non leggibile.", e);
        }
    }
}
