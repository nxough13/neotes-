package com.nxough13.neotes

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.DashPathEffect
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Typeface
import android.text.SpannableString
import android.text.Spanned
import android.text.style.ForegroundColorSpan
import android.text.style.StrikethroughSpan
import android.view.View
import android.widget.RemoteViews
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/**
 * The Neotes home screen widget: the notebook page, with Today, Words, Classes and To do tabs.
 *
 * The app writes what it shows into widget.json in its data folder (see src/lib/androidWidget.ts
 * and src-tauri/src/mobile.rs). Ticks and "+" are written to widget-actions.json, which the app
 * reads and applies the next time it is open. Passwords neotes never reach widget.json.
 */
class NeotesWidget : AppWidgetProvider() {

  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
    for (id in ids) manager.updateAppWidget(id, draw(context))
  }

  override fun onReceive(context: Context, intent: Intent) {
    super.onReceive(context, intent)
    when (intent.action) {
      ACTION_TAB -> {
        prefs(context).edit().putString(TAB, intent.getStringExtra(TAB) ?: "today").apply()
        refresh(context)
      }
      ACTION_TICK -> {
        tick(context, intent.getStringExtra(LIST) ?: return, intent.getIntExtra(ROW, -1))
        refresh(context)
      }
    }
  }

  companion object {
    private const val ACTION_TAB = "com.nxough13.neotes.widget.TAB"
    private const val ACTION_TICK = "com.nxough13.neotes.widget.TICK"
    private const val TAB = "tab"
    private const val LIST = "list"
    private const val ROW = "row"
    private const val ROWS = 6
    const val EXTRA_NEW = "neotes_new"

    private val tabs = listOf("today", "words", "classes", "todo")
    private val tabIds = mapOf(
      "today" to R.id.tab_today, "words" to R.id.tab_words,
      "classes" to R.id.tab_classes, "todo" to R.id.tab_todo,
    )
    private val tabBackgrounds = mapOf(
      "today" to R.drawable.widget_tab_today, "words" to R.drawable.widget_tab_words,
      "classes" to R.drawable.widget_tab_classes, "todo" to R.drawable.widget_tab_todo,
    )
    private val rowIds = intArrayOf(R.id.row0, R.id.row1, R.id.row2, R.id.row3, R.id.row4, R.id.row5)
    private val ruleIds = intArrayOf(R.id.rule0, R.id.rule1, R.id.rule2, R.id.rule3, R.id.rule4, R.id.rule5)
    private val checkIds = intArrayOf(R.id.check0, R.id.check1, R.id.check2, R.id.check3, R.id.check4, R.id.check5)
    private val boxIds = intArrayOf(R.id.box0, R.id.box1, R.id.box2, R.id.box3, R.id.box4, R.id.box5)
    private val textIds = intArrayOf(R.id.text0, R.id.text1, R.id.text2, R.id.text3, R.id.text4, R.id.text5)
    private val pillIds = intArrayOf(R.id.pill0, R.id.pill1, R.id.pill2, R.id.pill3, R.id.pill4, R.id.pill5)
    private val sideIds = intArrayOf(R.id.side0, R.id.side1, R.id.side2, R.id.side3, R.id.side4, R.id.side5)

    private fun prefs(context: Context) = context.getSharedPreferences("neotes-widget", Context.MODE_PRIVATE)
    private fun dataFile(context: Context) = File(context.dataDir, "widget.json")
    private fun actionsFile(context: Context) = File(context.dataDir, "widget-actions.json")

    private fun read(context: Context): JSONObject? =
      try { JSONObject(dataFile(context).readText()) } catch (_: Exception) { null }

    /** Redraws every Neotes widget. Called by the app when it goes to the background. */
    fun refresh(context: Context) {
      val manager = AppWidgetManager.getInstance(context)
      val ids = manager.getAppWidgetIds(ComponentName(context, NeotesWidget::class.java))
      for (id in ids) manager.updateAppWidget(id, draw(context))
    }

    /** Asks the app for a new neote. Called by MainActivity when "+" opened it. */
    fun addAction(context: Context, action: JSONObject) {
      val file = actionsFile(context)
      val list = try { JSONArray(file.readText()) } catch (_: Exception) { JSONArray() }
      list.put(action)
      file.writeText(list.toString())
    }

    private fun tick(context: Context, list: String, index: Int) {
      val data = read(context) ?: return
      val part = data.optJSONObject(list) ?: return
      val rows = part.optJSONArray("rows") ?: return
      val row = rows.optJSONObject(index) ?: return
      val key = row.optString("key")
      if (key.isEmpty()) return
      val checked = !row.optBoolean("checked")
      row.put("checked", checked)
      // The same to-do may be on both lists.
      for (other in listOf("today", "todo")) {
        val more = data.optJSONObject(other)?.optJSONArray("rows") ?: continue
        for (i in 0 until more.length()) {
          val one = more.optJSONObject(i) ?: continue
          if (one.optString("key") == key) one.put("checked", checked)
        }
      }
      val today = data.optJSONObject("today")
      today?.put("left", (today.optInt("left") + if (checked) -1 else 1).coerceAtLeast(0))
      val todo = data.optJSONObject("todo")
      todo?.put("open", (todo.optInt("open") + if (checked) -1 else 1).coerceAtLeast(0))
      dataFile(context).writeText(data.toString())
      addAction(context, JSONObject().put("type", "tick").put("key", key)
        .put("text", row.optString("text")).put("checked", checked))
    }

    private fun broadcast(context: Context, code: Int, intent: Intent): PendingIntent {
      intent.setClass(context, NeotesWidget::class.java)
      return PendingIntent.getBroadcast(context, code, intent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    }

    private fun openApp(context: Context, code: Int, new: Boolean): PendingIntent {
      val intent = Intent(context, MainActivity::class.java)
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
      if (new) intent.putExtra(EXTRA_NEW, true)
      return PendingIntent.getActivity(context, code, intent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    }

    private fun draw(context: Context): RemoteViews {
      val views = RemoteViews(context.packageName, R.layout.neotes_widget)
      val tab = prefs(context).getString(TAB, "today").let { if (it in tabs) it!! else "today" }
      val data = read(context)

      val mark = SpannableString("neotes.")
      mark.setSpan(ForegroundColorSpan(Color.parseColor("#FF6B4A")), 6, 7, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
      views.setTextViewText(R.id.wordmark, mark)
      views.setOnClickPendingIntent(R.id.plus, openApp(context, 2, true))
      views.setOnClickPendingIntent(R.id.page, openApp(context, 1, false))
      tabs.forEachIndexed { index, name ->
        val id = tabIds.getValue(name)
        views.setInt(id, "setBackgroundResource",
          if (name == tab) tabBackgrounds.getValue(name) else R.drawable.widget_tab_off)
        views.setOnClickPendingIntent(id, broadcast(context, 10 + index, Intent(ACTION_TAB).putExtra(TAB, name)))
      }

      for (part in intArrayOf(R.id.rows, R.id.word, R.id.week, R.id.empty))
        views.setViewVisibility(part, View.GONE)
      views.setTextViewText(R.id.title_side, "")

      if (data == null) {
        views.setTextViewText(R.id.title, "Neotes")
        empty(views, "Open Neotes once to fill this in.")
        return views
      }
      when (tab) {
        "today" -> {
          val today = data.getJSONObject("today")
          views.setTextViewText(R.id.title, today.optString("title"))
          val rows = today.optJSONArray("rows") ?: JSONArray()
          if (rows.length() > 0) views.setTextViewText(R.id.title_side, "${today.optInt("left")} LEFT")
          rowsOf(context, views, "today", rows, today.optInt("more"), "Nothing planned today.")
        }
        "todo" -> {
          val todo = data.getJSONObject("todo")
          views.setTextViewText(R.id.title, "To do")
          val open = todo.optInt("open")
          if (open > 0) views.setTextViewText(R.id.title_side, "$open OPEN")
          rowsOf(context, views, "todo", todo.optJSONArray("rows") ?: JSONArray(), todo.optInt("more"), "All done. Nothing open.")
        }
        "words" -> {
          val word = data.optJSONObject("word")
          if (word == null) {
            views.setTextViewText(R.id.title, "Word of the day")
            empty(views, "Save words in a Words neote.")
          } else {
            views.setTextViewText(R.id.title, word.optString("term"))
            views.setTextViewText(R.id.title_side, word.optString("part"))
            views.setViewVisibility(R.id.word, View.VISIBLE)
            views.setTextViewText(R.id.word_meaning, word.optString("meaning"))
            val example = word.optString("example")
            views.setTextViewText(R.id.word_example, if (example.isEmpty()) "" else "“$example”")
          }
        }
        else -> {
          val week = data.optJSONObject("week")
          views.setTextViewText(R.id.title, "This week")
          if (week == null) empty(views, "Add classes in a Schedule neote.")
          else {
            views.setTextViewText(R.id.title_side, week.optString("range"))
            views.setViewVisibility(R.id.week, View.VISIBLE)
            views.setImageViewBitmap(R.id.week_grid, timetable(week))
            views.setTextViewText(R.id.week_line, week.optString("line"))
          }
        }
      }
      return views
    }

    private fun empty(views: RemoteViews, text: String) {
      views.setViewVisibility(R.id.empty, View.VISIBLE)
      views.setTextViewText(R.id.empty, text)
    }

    private fun rowsOf(context: Context, views: RemoteViews, list: String, rows: JSONArray, more: Int, none: String) {
      if (rows.length() == 0) return empty(views, none)
      views.setViewVisibility(R.id.rows, View.VISIBLE)
      // A "+N more" line takes the last row when there are more than fit.
      for (i in 0 until ROWS) {
        val row = rows.optJSONObject(i)
        val moreRow = row == null && more > 0 && i == rows.length()
        views.setViewVisibility(rowIds[i], View.VISIBLE)
        views.setViewVisibility(ruleIds[i], View.VISIBLE)
        views.setViewVisibility(pillIds[i], View.GONE)
        if (row == null) {
          views.setViewVisibility(boxIds[i], View.INVISIBLE)
          views.setTextViewText(textIds[i], if (moreRow) "+$more more in Neotes" else "")
          views.setTextColor(textIds[i], Color.parseColor("#6A5F3A"))
          views.setTextViewText(sideIds[i], "")
          views.setOnClickPendingIntent(checkIds[i], openApp(context, 1, false))
          continue
        }
        val checked = row.optBoolean("checked")
        val isClass = row.optBoolean("isClass")
        val text = SpannableString(row.optString("text"))
        if (checked) text.setSpan(StrikethroughSpan(), 0, text.length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
        views.setTextViewText(textIds[i], text)
        views.setTextColor(textIds[i], Color.parseColor(if (checked) "#9A9080" else "#111111"))
        views.setTextViewText(sideIds[i], row.optString("side"))
        if (isClass) {
          views.setViewVisibility(boxIds[i], View.INVISIBLE)
          views.setViewVisibility(pillIds[i], View.VISIBLE)
          views.setOnClickPendingIntent(checkIds[i], openApp(context, 1, false))
        } else {
          views.setViewVisibility(boxIds[i], View.VISIBLE)
          views.setImageViewResource(boxIds[i], if (checked) R.drawable.widget_check_on else R.drawable.widget_check_off)
          val code = (if (list == "today") 100 else 200) + i
          views.setOnClickPendingIntent(checkIds[i],
            broadcast(context, code, Intent(ACTION_TICK).putExtra(LIST, list).putExtra(ROW, i)))
        }
      }
    }

    /** The week as a tiny timetable, drawn as a picture: Android widgets cannot place boxes freely. */
    private fun timetable(week: JSONObject): Bitmap {
      val width = 760
      val height = 330
      val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
      val canvas = Canvas(bitmap)
      val days = week.getJSONArray("days")
      val from = week.optInt("from", 8)
      val until = week.optInt("until", 18)
      val left = 56f
      val top = 66f
      val gap = 6f
      val column = (width - left - gap * days.length()) / days.length()
      val perHour = (height - top - 4f) / (until - from)
      val ink = Color.parseColor("#111111")
      val faint = Color.parseColor("#6A5F3A")
      val text = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD); textAlign = Paint.Align.CENTER
      }
      val fill = Paint(Paint.ANTI_ALIAS_FLAG)
      val stroke = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; color = ink }
      val dash = Paint().apply {
        color = Color.parseColor("#E3D9B8"); strokeWidth = 2f; pathEffect = DashPathEffect(floatArrayOf(6f, 6f), 0f)
      }

      // Hours down the side, every two hours.
      text.textAlign = Paint.Align.LEFT; text.textSize = 22f; text.color = faint
      text.typeface = Typeface.DEFAULT
      var hour = from
      while (hour < until) {
        val y = top + (hour - from) * perHour
        canvas.drawLine(left, y, width.toFloat(), y, dash)
        val label = "${if (hour % 12 == 0) 12 else hour % 12}${if (hour < 12) "a" else "p"}"
        canvas.drawText(label, 6f, y + 20f, text)
        hour += 2
      }
      text.textAlign = Paint.Align.CENTER

      for (i in 0 until days.length()) {
        val day = days.getJSONObject(i)
        val x = left + i * (column + gap)
        if (day.optBoolean("today")) {
          fill.color = Color.parseColor("#FFB86B")
          val head = RectF(x, 2f, x + column, top - 8f)
          canvas.drawRoundRect(head, 12f, 12f, fill)
          stroke.strokeWidth = 3f
          canvas.drawRoundRect(head, 12f, 12f, stroke)
          fill.color = Color.argb(46, 255, 184, 107)
          canvas.drawRect(x, top, x + column, height.toFloat(), fill)
        }
        text.typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
        text.textSize = 22f; text.color = ink
        canvas.drawText(day.optString("letter"), x + column / 2, 26f, text)
        canvas.drawText(day.optInt("date").toString(), x + column / 2, 52f, text)

        val blocks = day.optJSONArray("blocks") ?: JSONArray()
        if (blocks.length() == 0 && day.optBoolean("today")) {
          text.typeface = Typeface.create(Typeface.DEFAULT, Typeface.ITALIC); text.color = faint; text.textSize = 20f
          canvas.drawText("free", x + column / 2, top + (height - top) / 2, text)
        }
        for (b in 0 until blocks.length()) {
          val block = blocks.getJSONObject(b)
          val y1 = top + (block.optInt("start") / 60f - from) * perHour
          val y2 = (top + (block.optInt("end") / 60f - from) * perHour).coerceAtLeast(y1 + 24f)
          val box = RectF(x + 2f, y1, x + column - 2f, y2)
          fill.color = try { Color.parseColor(block.optString("color")) } catch (_: Exception) { Color.parseColor("#FFB86B") }
          if (block.optBoolean("cancelled")) fill.alpha = 110
          canvas.drawRoundRect(box, 8f, 8f, fill)
          fill.alpha = 255
          stroke.strokeWidth = 2f
          canvas.drawRoundRect(box, 8f, 8f, stroke)
          text.typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD); text.color = ink; text.textSize = 19f
          text.textAlign = Paint.Align.LEFT
          canvas.save()
          canvas.clipRect(box)
          canvas.drawText(block.optString("name"), box.left + 6f, box.top + 21f, text)
          canvas.restore()
          text.textAlign = Paint.Align.CENTER
        }
      }
      return bitmap
    }
  }
}
