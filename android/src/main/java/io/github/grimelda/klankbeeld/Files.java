package io.github.grimelda.klankbeeld;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.util.Log;
import android.webkit.JavascriptInterface;
import android.webkit.MimeTypeMap;
import android.widget.Toast;
import java.io.IOException;
import java.io.OutputStream;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

/** Saves what the page makes: sound with the phone's recordings, pictures with the pictures. Called from bridge.js. */
final class Files {
    private static final class Saving {
        Uri uri;
        OutputStream out;
        String folder;
    }

    private final Activity activity;
    private final ContentResolver resolver;
    private final Map<Integer, Saving> open = new HashMap<>();
    private int last;

    Files(Activity activity) {
        this.activity = activity;
        this.resolver = activity.getContentResolver();
    }

    /** Returns a number for write and close, or 0 when the file cannot be made. */
    @JavascriptInterface
    public synchronized int open(String name, String type) {
        String extension = name.substring(name.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT);
        String mime = MimeTypeMap.getSingleton().getMimeTypeFromExtension(extension);
        if (mime == null) mime = type == null || type.isEmpty() ? "application/octet-stream" : type;

        Uri shelf;
        String folder;
        if (mime.startsWith("audio/")) {
            shelf = MediaStore.Audio.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY);
            folder = Build.VERSION.SDK_INT >= 31 ? Environment.DIRECTORY_RECORDINGS : Environment.DIRECTORY_MUSIC;
        } else if (mime.startsWith("image/")) {
            shelf = MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY);
            folder = Environment.DIRECTORY_PICTURES;
        } else {
            shelf = MediaStore.Downloads.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY);
            folder = Environment.DIRECTORY_DOWNLOADS;
        }

        Saving s = new Saving();
        s.folder = folder + "/" + activity.getString(R.string.name);
        ContentValues values = new ContentValues();
        values.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
        values.put(MediaStore.MediaColumns.MIME_TYPE, mime);
        values.put(MediaStore.MediaColumns.RELATIVE_PATH, s.folder);
        values.put(MediaStore.MediaColumns.IS_PENDING, 1);
        try {
            s.uri = resolver.insert(shelf, values);
            s.out = resolver.openOutputStream(s.uri);
        } catch (Exception e) {
            Log.e("Klankbeeld", "Cannot make " + name, e);
            if (s.uri != null) resolver.delete(s.uri, null, null);
            return 0;
        }
        open.put(++last, s);
        return last;
    }

    @JavascriptInterface
    public synchronized boolean write(int id, String base64) {
        Saving s = open.get(id);
        if (s == null) return false;
        try {
            s.out.write(Base64.decode(base64, Base64.DEFAULT));
            return true;
        } catch (IOException e) {
            Log.e("Klankbeeld", "Cannot write", e);
            return false;
        }
    }

    @JavascriptInterface
    public synchronized void close(int id, boolean complete) {
        Saving s = open.remove(id);
        if (s != null) {
            try { s.out.close(); } catch (IOException e) { complete = false; }
            if (complete) {
                ContentValues done = new ContentValues();
                done.put(MediaStore.MediaColumns.IS_PENDING, 0);
                resolver.update(s.uri, done, null, null);
            } else {
                resolver.delete(s.uri, null, null);
            }
        }
        String text = s != null && complete ? "Saved in " + s.folder : "The file could not be saved. Is the phone full?";
        activity.runOnUiThread(() -> Toast.makeText(activity, text, Toast.LENGTH_LONG).show());
    }
}
