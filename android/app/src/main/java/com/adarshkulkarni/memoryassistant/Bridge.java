package com.adarshkulkarni.memoryassistant;

import android.util.Base64;
import android.webkit.JavascriptInterface;

/** What our screens may ask the phone to do (see client/src/native.ts). */
class Bridge {
    private final MainActivity app;
    private final Speaker speaker;

    Bridge(MainActivity app, Speaker speaker) {
        this.app = app;
        this.speaker = speaker;
    }

    @JavascriptInterface
    public void speak(String text, String lang, float rate) {
        speaker.speak(text, lang, rate);
    }

    @JavascriptInterface
    public void stopSpeaking() {
        speaker.stop();
    }

    @JavascriptInterface
    public boolean isSpeaking() {
        return speaker.isSpeaking();
    }

    @JavascriptInterface
    public boolean canSpeak() {
        return speaker.canSpeak();
    }

    @JavascriptInterface
    public void saveFile(final String name, final String mimeType, String base64) {
        final byte[] bytes = Base64.decode(base64, Base64.DEFAULT);
        app.runOnUiThread(
                new Runnable() {
                    @Override
                    public void run() {
                        app.saveFile(name, mimeType, bytes);
                    }
                });
    }
}
