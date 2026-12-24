package com.nxough13.neotes

import android.app.Activity
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Intent
import android.os.Build
import app.tauri.annotation.Command
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin

/** Lets the app ask whether the home screen widget is placed, and ask the launcher to add it. */
@TauriPlugin
class WidgetPlugin(private val activity: Activity) : Plugin(activity) {
  private val manager get() = AppWidgetManager.getInstance(activity)
  private val provider get() = ComponentName(activity, NeotesWidget::class.java)

  @Command
  fun status(invoke: Invoke) {
    val result = JSObject()
    result.put("placed", manager.getAppWidgetIds(provider).isNotEmpty())
    result.put("canAdd", Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && manager.isRequestPinAppWidgetSupported)
    invoke.resolve(result)
  }

  /** Shows the launcher's own "Add to home screen" popup. False when the launcher cannot. */
  @Command
  fun add(invoke: Invoke) {
    val result = JSObject()
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O || !manager.isRequestPinAppWidgetSupported) {
      result.put("asked", false)
      return invoke.resolve(result)
    }
    // Draws the new widget straight away, with what the app saved last.
    val done = PendingIntent.getBroadcast(activity, 3,
      Intent(activity, NeotesWidget::class.java).setAction(AppWidgetManager.ACTION_APPWIDGET_UPDATE),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_MUTABLE)
    result.put("asked", manager.requestPinAppWidget(provider, null, done))
    invoke.resolve(result)
  }
}
