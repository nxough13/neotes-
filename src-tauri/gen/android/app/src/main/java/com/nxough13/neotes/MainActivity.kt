package com.nxough13.neotes

import android.content.Intent
import android.os.Bundle
import androidx.activity.enableEdgeToEdge
import org.json.JSONObject

class MainActivity : TauriActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
    fromWidget(intent)
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    fromWidget(intent)
  }

  /** "+" on the widget opens Neotes on "make a neote": the app picks this up when it shows. */
  private fun fromWidget(intent: Intent?) {
    if (intent?.getBooleanExtra(NeotesWidget.EXTRA_NEW, false) != true) return
    intent.removeExtra(NeotesWidget.EXTRA_NEW)
    NeotesWidget.addAction(this, JSONObject().put("type", "new"))
  }

  /** Leaving Neotes redraws the widget with what changed while it was open. */
  override fun onPause() {
    super.onPause()
    NeotesWidget.refresh(this)
  }
}
