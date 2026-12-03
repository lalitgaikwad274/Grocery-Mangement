package com.smartbilling.app

import android.animation.Animator
import android.animation.AnimatorListenerAdapter
import android.graphics.Color
import android.widget.ImageView
import com.airbnb.lottie.LottieAnimationView
import com.facebook.react.bridge.Arguments
import com.facebook.react.common.MapBuilder
import com.facebook.react.uimanager.SimpleViewManager
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.events.RCTEventEmitter

class LottieSplashViewManager : SimpleViewManager<LottieAnimationView>() {

    override fun getName(): String = "LottieSplashView"

    override fun createViewInstance(reactContext: ThemedReactContext): LottieAnimationView {
        val view = LottieAnimationView(reactContext)
        view.setBackgroundColor(Color.WHITE)
        view.scaleType = ImageView.ScaleType.FIT_CENTER
        view.setAnimation(R.raw.munimji_splash)
        view.repeatCount = 0

        view.addAnimatorListener(object : AnimatorListenerAdapter() {
            override fun onAnimationEnd(animation: Animator) {
                @Suppress("DEPRECATION")
                reactContext
                    .getJSModule(RCTEventEmitter::class.java)
                    .receiveEvent(view.id, "onAnimationFinish", Arguments.createMap())
            }
        })

        view.playAnimation()
        return view
    }

    override fun getExportedCustomDirectEventTypeConstants(): MutableMap<String, Any> {
        return MapBuilder.of(
            "onAnimationFinish",
            MapBuilder.of("registrationName", "onAnimationFinish")
        )
    }
}
