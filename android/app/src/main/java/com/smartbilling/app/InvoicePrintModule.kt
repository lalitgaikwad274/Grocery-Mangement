package com.smartbilling.app

import android.content.Context
import android.print.PdfPrintHelper
import android.print.PrintAttributes
import android.print.PrintManager
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.UiThreadUtil
import java.io.File

class InvoicePrintModule(reactContext: ReactApplicationContext) : ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = "InvoicePrintModule"

    @ReactMethod
    fun printHtml(html: String, jobName: String, promise: Promise) {
        UiThreadUtil.runOnUiThread {
            try {
                val activity = reactApplicationContext.currentActivity
                if (activity == null) {
                    promise.reject("NO_ACTIVITY", "Current activity is null")
                    return@runOnUiThread
                }

                val webView = WebView(activity)
                webView.settings.javaScriptEnabled = false
                var settled = false

                fun cleanupWebView() {
                    UiThreadUtil.runOnUiThread {
                        try {
                            webView.stopLoading()
                            webView.destroy()
                        } catch (_: Exception) {}
                    }
                }

                webView.webViewClient = object : WebViewClient() {
                    override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean = false

                    override fun onReceivedError(
                        view: WebView?,
                        request: WebResourceRequest?,
                        error: WebResourceError?
                    ) {
                        if (!settled && request?.isForMainFrame == true) {
                            settled = true
                            cleanupWebView()
                            promise.reject("PRINT_ERROR", error?.description?.toString() ?: "Failed to load invoice HTML")
                        }
                    }

                    override fun onPageFinished(view: WebView?, url: String?) {
                        if (settled) return
                        settled = true
                        try {
                            val printManager = activity.getSystemService(Context.PRINT_SERVICE) as? PrintManager
                            if (printManager != null) {
                                val printAdapter = webView.createPrintDocumentAdapter(jobName)
                                val printAttributes = PrintAttributes.Builder()
                                    .setMediaSize(PrintAttributes.MediaSize.ISO_A4)
                                    .setMinMargins(PrintAttributes.Margins.NO_MARGINS)
                                    .build()
                                printManager.print(jobName, printAdapter, printAttributes)
                                promise.resolve(true)
                            } else {
                                cleanupWebView()
                                promise.reject("PRINT_ERROR", "Android Print service is unavailable on this device")
                            }
                        } catch (err: Exception) {
                            cleanupWebView()
                            promise.reject("PRINT_ERROR", err.message)
                        }
                    }
                }
                webView.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null)
            } catch (e: Exception) {
                promise.reject("PRINT_ERROR", e.message)
            }
        }
    }

    @ReactMethod
    fun generatePdfFromHtml(html: String, fileName: String, promise: Promise) {
        UiThreadUtil.runOnUiThread {
            var activeWebView: WebView? = null
            try {
                val webContext = reactApplicationContext.currentActivity ?: reactApplicationContext
                val webView = WebView(webContext)
                activeWebView = webView
                webView.settings.javaScriptEnabled = false
                webView.settings.useWideViewPort = true
                webView.settings.loadWithOverviewMode = true

                val safeBaseName = fileName.replace(Regex("[^a-zA-Z0-9._-]"), "_").ifBlank { "Invoice" }
                val finalFileName = if (safeBaseName.lowercase().endsWith(".pdf")) safeBaseName else "$safeBaseName.pdf"
                val outputFile = File(reactApplicationContext.cacheDir, finalFileName)

                var settled = false

                fun cleanupWebView() {
                    UiThreadUtil.runOnUiThread {
                        try {
                            activeWebView?.stopLoading()
                            activeWebView?.destroy()
                        } catch (_: Exception) {}
                        activeWebView = null
                    }
                }

                webView.webViewClient = object : WebViewClient() {
                    override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean = false

                    override fun onReceivedError(
                        view: WebView?,
                        request: WebResourceRequest?,
                        error: WebResourceError?
                    ) {
                        if (!settled && request?.isForMainFrame == true) {
                            settled = true
                            cleanupWebView()
                            promise.reject("PDF_ERROR", error?.description?.toString() ?: "Failed to load invoice HTML")
                        }
                    }

                    override fun onPageFinished(view: WebView?, url: String?) {
                        if (settled) return
                        settled = true
                        try {
                            val printAdapter = webView.createPrintDocumentAdapter(finalFileName.removeSuffix(".pdf"))
                            val printAttributes = PrintAttributes.Builder()
                                .setMediaSize(PrintAttributes.MediaSize.ISO_A4)
                                .setResolution(PrintAttributes.Resolution("pdf", "pdf", 300, 300))
                                .setMinMargins(PrintAttributes.Margins.NO_MARGINS)
                                .setColorMode(PrintAttributes.COLOR_MODE_COLOR)
                                .build()

                            PdfPrintHelper.writePdf(
                                printAdapter = printAdapter,
                                attributes = printAttributes,
                                outputFile = outputFile,
                                onSuccess = { path ->
                                    cleanupWebView()
                                    promise.resolve(path)
                                },
                                onError = { msg ->
                                    cleanupWebView()
                                    promise.reject("PDF_ERROR", msg)
                                }
                            )
                        } catch (err: Exception) {
                            cleanupWebView()
                            promise.reject("PDF_ERROR", err.message ?: "Failed to generate PDF")
                        }
                    }
                }

                webView.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null)
            } catch (e: Exception) {
                try {
                    activeWebView?.destroy()
                } catch (_: Exception) {}
                promise.reject("PDF_ERROR", e.message ?: "Failed to initialize PDF generator")
            }
        }
    }
}
