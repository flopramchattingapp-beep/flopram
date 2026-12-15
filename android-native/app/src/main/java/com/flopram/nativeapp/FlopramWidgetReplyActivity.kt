package com.flopram.nativeapp

import android.app.Activity
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.drawable.ColorDrawable
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.view.Gravity
import android.view.WindowManager
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.util.concurrent.TimeUnit

/**
 * Compact reply surface launched from a personal chat widget.
 * It sends through the same authenticated messages endpoint as notification
 * inline replies and does not launch the full chat UI.
 */
class FlopramWidgetReplyActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val chatId = intent.getStringExtra(FlopramNotifications.EXTRA_CHAT_ID).orEmpty()
        val chatTitle = intent.getStringExtra(FlopramNotifications.EXTRA_CHAT_TITLE).orEmpty()
        if (chatId.isBlank()) {
            finish()
            return
        }

        window.setBackgroundDrawable(ColorDrawable(Color.TRANSPARENT))
        window.addFlags(WindowManager.LayoutParams.FLAG_DIM_BEHIND)
        window.attributes = window.attributes.apply {
            dimAmount = 0.48f
            gravity = Gravity.BOTTOM
        }
        window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE)

        fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(22), dp(20), dp(22), dp(18))
            background = GradientDrawable().apply {
                cornerRadius = dp(26).toFloat()
                setColor(Color.rgb(11, 17, 32))
                setStroke(dp(1), Color.rgb(49, 65, 91))
            }
        }
        root.addView(TextView(this).apply {
            text = "Reply to $chatTitle"
            setTextColor(Color.WHITE)
            textSize = 18f
            setTypeface(typeface, android.graphics.Typeface.BOLD)
        })
        root.addView(TextView(this).apply {
            text = "Quick reply · Flopram"
            setTextColor(Color.rgb(166, 181, 204))
            textSize = 12f
            setPadding(0, dp(4), 0, dp(12))
        })

        val input = EditText(this).apply {
            hint = "Write a message…"
            setTextColor(Color.WHITE)
            setHintTextColor(Color.rgb(139, 154, 179))
            textSize = 16f
            minLines = 2
            maxLines = 4
            inputType = android.text.InputType.TYPE_CLASS_TEXT or
                android.text.InputType.TYPE_TEXT_FLAG_MULTI_LINE or
                android.text.InputType.TYPE_TEXT_FLAG_CAP_SENTENCES
            gravity = Gravity.TOP or Gravity.START
            setPadding(dp(14), dp(12), dp(14), dp(12))
            background = GradientDrawable().apply {
                cornerRadius = dp(16).toFloat()
                setColor(Color.rgb(20, 30, 50))
                setStroke(dp(1), Color.rgb(58, 76, 108))
            }
        }
        root.addView(input, LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT
        ))

        val actions = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.END or Gravity.CENTER_VERTICAL
            setPadding(0, dp(14), 0, 0)
        }
        val cancel = Button(this).apply {
            text = "Cancel"
            isAllCaps = false
            setTextColor(Color.rgb(205, 215, 232))
            background = GradientDrawable().apply {
                cornerRadius = dp(24).toFloat()
                setColor(Color.rgb(25, 36, 57))
            }
            setOnClickListener { finish() }
        }
        val send = Button(this).apply {
            text = "Send"
            isAllCaps = false
            setTextColor(Color.WHITE)
            background = GradientDrawable().apply {
                cornerRadius = dp(24).toFloat()
                setColor(Color.rgb(47, 123, 255))
            }
            setOnClickListener {
                val message = input.text?.toString()?.trim().orEmpty()
                if (message.isBlank()) {
                    input.error = "Write a message first."
                    return@setOnClickListener
                }
                isEnabled = false
                text = "Sending…"
                Thread {
                    val result = sendMessage(chatId, message)
                    runOnUiThread {
                        if (result == null) {
                            Toast.makeText(this@FlopramWidgetReplyActivity, "Message sent.", Toast.LENGTH_SHORT).show()
                            finish()
                        } else {
                            isEnabled = true
                            text = "Send"
                            Toast.makeText(this@FlopramWidgetReplyActivity, result, Toast.LENGTH_LONG).show()
                        }
                    }
                }.start()
            }
        }
        actions.addView(cancel, LinearLayout.LayoutParams(0, dp(46), 1f).apply { marginEnd = dp(8) })
        actions.addView(send, LinearLayout.LayoutParams(0, dp(46), 1f).apply { marginStart = dp(8) })
        root.addView(actions)
        setContentView(root)
        window.setLayout(WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.WRAP_CONTENT)
        window.setGravity(Gravity.BOTTOM)
        input.requestFocus()
    }

    private fun sendMessage(chatId: String, text: String): String? {
        val token = secureSessionPreferences(this).getString("access_token", null)
            ?.takeIf { it.isNotBlank() } ?: return "Please sign in again to send this reply."
        return runCatching {
            val body = JSONObject().put("text", text).put("type", "text")
                .toString().toRequestBody("application/json".toMediaType())
            val request = Request.Builder()
                .url(BuildConfig.API_BASE_URL + "messages/" + android.net.Uri.encode(chatId))
                .header("Authorization", "Bearer $token")
                .header("X-Device-Type", "mobile")
                .post(body)
                .build()
            NativeNetwork.clientBuilder()
                .connectTimeout(8, TimeUnit.SECONDS)
                .readTimeout(8, TimeUnit.SECONDS)
                .build()
                .newCall(request).execute().use { response ->
                    if (response.isSuccessful) null
                    else {
                        val raw = response.body?.string().orEmpty()
                        runCatching { JSONObject(raw).optString("error") }.getOrNull()
                            ?.takeIf { it.isNotBlank() } ?: "Couldn't send this reply. Open the chat to retry."
                    }
                }
        }.getOrElse { "Couldn't send this reply. Check your connection and try again." }
    }
}
