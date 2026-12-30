package com.adarshkulkarni.memoryassistant;

import android.content.Context;
import android.os.Bundle;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import java.util.Locale;

/** Reads text aloud with the phone's own voice. */
class Speaker implements TextToSpeech.OnInitListener {
    private enum State {
        STARTING,
        READY,
        BROKEN
    }

    private final TextToSpeech tts;
    private State state = State.STARTING;
    /** Asked for before the voice was ready. */
    private String[] early;
    private float earlyRate;
    private int count;
    /** The sentence being read, or null when quiet. */
    private String current;

    Speaker(Context context) {
        tts = new TextToSpeech(context, this);
        tts.setOnUtteranceProgressListener(
                new UtteranceProgressListener() {
                    @Override
                    public void onStart(String id) {}

                    @Override
                    public void onDone(String id) {
                        finished(id);
                    }

                    @Override
                    public void onError(String id) {
                        finished(id);
                    }

                    @Override
                    public void onStop(String id, boolean interrupted) {
                        finished(id);
                    }
                });
    }

    private synchronized void finished(String id) {
        if (id != null && id.equals(current)) current = null;
    }

    @Override
    public synchronized void onInit(int status) {
        state = status == TextToSpeech.SUCCESS ? State.READY : State.BROKEN;
        String[] e = early;
        early = null;
        if (e != null && state == State.READY) speak(e[0], e[1], earlyRate);
    }

    synchronized void speak(String text, String lang, float rate) {
        if (state == State.STARTING) {
            early = new String[] {text, lang};
            earlyRate = rate;
            return;
        }
        if (state == State.BROKEN) return;
        // Best match first; a phone without the language still reads in its own voice.
        Locale wanted = Locale.forLanguageTag(lang);
        if (tts.setLanguage(wanted) < TextToSpeech.LANG_AVAILABLE
                && tts.setLanguage(new Locale(wanted.getLanguage())) < TextToSpeech.LANG_AVAILABLE)
            tts.setLanguage(Locale.getDefault());
        tts.setSpeechRate(rate);
        current = "s" + ++count;
        int max = TextToSpeech.getMaxSpeechInputLength() - 1;
        String safe = text.length() > max ? text.substring(0, max) : text;
        if (tts.speak(safe, TextToSpeech.QUEUE_FLUSH, new Bundle(), current) != TextToSpeech.SUCCESS)
            current = null;
    }

    synchronized void stop() {
        early = null;
        current = null;
        if (state == State.READY) tts.stop();
    }

    synchronized boolean isSpeaking() {
        return early != null || current != null;
    }

    synchronized boolean canSpeak() {
        return state != State.BROKEN;
    }

    synchronized void shutdown() {
        stop();
        tts.shutdown();
    }
}
