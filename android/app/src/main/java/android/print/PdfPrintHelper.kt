package android.print

import android.os.Bundle
import android.os.CancellationSignal
import android.os.ParcelFileDescriptor
import java.io.File

/**
 * Helper in package android.print so it can subclass LayoutResultCallback and WriteResultCallback,
 * whose constructors are package-private in the Android SDK.
 */
object PdfPrintHelper {
  fun writePdf(
      printAdapter: PrintDocumentAdapter,
      attributes: PrintAttributes,
      outputFile: File,
      onSuccess: (String) -> Unit,
      onError: (String) -> Unit
  ) {
    printAdapter.onLayout(
        null,
        attributes,
        CancellationSignal(),
        object : PrintDocumentAdapter.LayoutResultCallback() {
          override fun onLayoutFinished(info: PrintDocumentInfo?, changed: Boolean) {
            try {
              outputFile.parentFile?.mkdirs()
              if (outputFile.exists()) {
                outputFile.delete()
              }
              outputFile.createNewFile()

              val pfd = ParcelFileDescriptor.open(
                  outputFile,
                  ParcelFileDescriptor.MODE_CREATE or
                      ParcelFileDescriptor.MODE_TRUNCATE or
                      ParcelFileDescriptor.MODE_WRITE_ONLY
              )

              printAdapter.onWrite(
                  arrayOf(PageRange.ALL_PAGES),
                  pfd,
                  CancellationSignal(),
                  object : PrintDocumentAdapter.WriteResultCallback() {
                    override fun onWriteFinished(pages: Array<out PageRange>?) {
                      super.onWriteFinished(pages)
                      try {
                        pfd.close()
                      } catch (_: Exception) {}
                      if (outputFile.exists() && outputFile.length() > 0L) {
                        onSuccess(outputFile.absolutePath)
                      } else {
                        onError("Generated PDF file is empty")
                      }
                    }

                    override fun onWriteFailed(error: CharSequence?) {
                      try {
                        pfd.close()
                      } catch (_: Exception) {}
                      onError(error?.toString() ?: "PDF write failed")
                    }

                    override fun onWriteCancelled() {
                      try {
                        pfd.close()
                      } catch (_: Exception) {}
                      onError("PDF write cancelled")
                    }
                  }
              )
            } catch (e: Exception) {
              onError(e.message ?: "Failed to create output PDF")
            }
          }

          override fun onLayoutFailed(error: CharSequence?) {
            onError(error?.toString() ?: "PDF layout failed")
          }

          override fun onLayoutCancelled() {
            onError("PDF layout cancelled")
          }
        },
        Bundle()
    )
  }
}
