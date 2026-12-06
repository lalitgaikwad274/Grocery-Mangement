package com.smartbilling.app

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.media.ExifInterface
import android.net.Uri
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.io.File
import java.io.FileOutputStream
import java.util.concurrent.Executors
import kotlin.math.min

class ProductImageModule(reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    private val executor = Executors.newSingleThreadExecutor()

    override fun getName(): String = "ProductImageModule"

    @ReactMethod
    fun processProductImage(sourceUri: String, destPath: String, targetSize: Int, promise: Promise) {
        executor.execute {
            var decoded: Bitmap? = null
            var rotated: Bitmap? = null
            var cropped: Bitmap? = null
            var scaled: Bitmap? = null
            var flattened: Bitmap? = null

            try {
                val safeSize = if (targetSize > 0) targetSize else 192
                val uri = if (sourceUri.startsWith("content://") || sourceUri.startsWith("file://")) {
                    Uri.parse(sourceUri)
                } else {
                    Uri.fromFile(File(sourceUri))
                }

                val resolver = reactApplicationContext.contentResolver

                // 1. Read EXIF orientation safely
                val orientation = resolver.openInputStream(uri)?.use { stream ->
                    try {
                        ExifInterface(stream).getAttributeInt(
                            ExifInterface.TAG_ORIENTATION,
                            ExifInterface.ORIENTATION_NORMAL
                        )
                    } catch (_: Exception) {
                        ExifInterface.ORIENTATION_NORMAL
                    }
                } ?: ExifInterface.ORIENTATION_NORMAL

                // 2. Decode bounds first to prevent OOM on high-res photos
                val boundsOpts = BitmapFactory.Options().apply {
                    inJustDecodeBounds = true
                }
                resolver.openInputStream(uri)?.use { stream ->
                    BitmapFactory.decodeStream(stream, null, boundsOpts)
                }

                if (boundsOpts.outWidth <= 0 || boundsOpts.outHeight <= 0) {
                    promise.reject("IMAGE_ERROR", "Unable to decode source image dimensions")
                    return@execute
                }

                var sampleSize = 1
                val minDim = min(boundsOpts.outWidth, boundsOpts.outHeight)
                while (minDim / (sampleSize * 2) >= safeSize * 2) {
                    sampleSize *= 2
                }

                val decodeOpts = BitmapFactory.Options().apply {
                    inSampleSize = sampleSize
                }
                decoded = resolver.openInputStream(uri)?.use { stream ->
                    BitmapFactory.decodeStream(stream, null, decodeOpts)
                }

                if (decoded == null) {
                    promise.reject("IMAGE_ERROR", "Failed to decode source image")
                    return@execute
                }

                // 3. Apply EXIF orientation
                val matrix = Matrix()
                when (orientation) {
                    ExifInterface.ORIENTATION_ROTATE_90 -> matrix.postRotate(90f)
                    ExifInterface.ORIENTATION_ROTATE_180 -> matrix.postRotate(180f)
                    ExifInterface.ORIENTATION_ROTATE_270 -> matrix.postRotate(270f)
                    ExifInterface.ORIENTATION_FLIP_HORIZONTAL -> matrix.postScale(-1f, 1f)
                    ExifInterface.ORIENTATION_FLIP_VERTICAL -> matrix.postScale(1f, -1f)
                    ExifInterface.ORIENTATION_TRANSPOSE -> {
                        matrix.postRotate(90f)
                        matrix.postScale(-1f, 1f)
                    }
                    ExifInterface.ORIENTATION_TRANSVERSE -> {
                        matrix.postRotate(270f)
                        matrix.postScale(-1f, 1f)
                    }
                }

                rotated = if (!matrix.isIdentity) {
                    Bitmap.createBitmap(decoded, 0, 0, decoded.width, decoded.height, matrix, true)
                } else {
                    decoded
                }

                // 4. Center-crop to 1:1 square
                val squareSide = min(rotated.width, rotated.height)
                val offsetX = (rotated.width - squareSide) / 2
                val offsetY = (rotated.height - squareSide) / 2
                cropped = Bitmap.createBitmap(rotated, offsetX, offsetY, squareSide, squareSide)

                // 5. Resize to targetSize x targetSize (1:1)
                scaled = if (cropped.width != safeSize || cropped.height != safeSize) {
                    Bitmap.createScaledBitmap(cropped, safeSize, safeSize, true)
                } else {
                    cropped
                }

                // 6. Flatten on white background so transparent PNGs convert cleanly to JPEG
                flattened = Bitmap.createBitmap(safeSize, safeSize, Bitmap.Config.ARGB_8888)
                val canvas = Canvas(flattened)
                canvas.drawColor(Color.WHITE)
                canvas.drawBitmap(scaled, 0f, 0f, null)

                val outFile = File(destPath)
                outFile.parentFile?.mkdirs()
                FileOutputStream(outFile).use { fos ->
                    flattened.compress(Bitmap.CompressFormat.JPEG, 85, fos)
                    fos.flush()
                }

                promise.resolve(outFile.absolutePath)
            } catch (e: Exception) {
                promise.reject("IMAGE_ERROR", e.message ?: "Failed to process product image", e)
            } finally {
                if (flattened != null && !flattened.isRecycled) flattened.recycle()
                if (scaled != null && scaled !== cropped && !scaled.isRecycled) scaled.recycle()
                if (cropped != null && cropped !== rotated && !cropped.isRecycled) cropped.recycle()
                if (rotated != null && rotated !== decoded && !rotated.isRecycled) rotated.recycle()
                if (decoded != null && !decoded.isRecycled) decoded.recycle()
            }
        }
    }
}

