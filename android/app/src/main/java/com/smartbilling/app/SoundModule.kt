package com.smartbilling.app

import android.media.AudioManager
import android.media.ToneGenerator
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

class SoundModule(reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    @Volatile
    private var toneGenerator: ToneGenerator? = null

    override fun getName(): String = "SoundModule"

    @Synchronized
    private fun getOrCreateToneGenerator(): ToneGenerator? {
        if (toneGenerator == null) {
            toneGenerator = try {
                ToneGenerator(AudioManager.STREAM_MUSIC, 90)
            } catch (_: Exception) {
                null
            }
        }
        return toneGenerator
    }

    @ReactMethod
    fun playBeep() {
        try {
            getOrCreateToneGenerator()?.startTone(ToneGenerator.TONE_PROP_BEEP, 120)
        } catch (_: Exception) {
            // Ignore audio hardware failures on headless/unsupported devices
        }
    }

    @Synchronized
    override fun invalidate() {
        try {
            toneGenerator?.release()
        } catch (_: Exception) {
        } finally {
            toneGenerator = null
        }
        super.invalidate()
    }
}

