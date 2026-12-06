package com.flopram.nativeapp

import android.content.Context
import android.net.Uri
import org.json.JSONArray
import org.json.JSONObject

internal data class NativeStatusViewer(
    val id: String,
    val username: String,
    val avatar: String?,
    val createdAt: String
)

internal data class NativeStatusLiker(
    val id: String,
    val username: String,
    val avatar: String?,
    val createdAt: String
)

/**
 * Status routes that are not part of the main [FlopramApi] surface. They use
 * the same authenticated client as chat extras so token and device headers
 * stay consistent.
 */
internal object StatusExtrasApi {
    suspend fun viewers(context: Context, statusId: String): List<NativeStatusViewer> {
        val array = ChatExtrasApi.getArrayJson(
            context,
            "statuses/" + Uri.encode(statusId) + "/views"
        )
        return parseViewers(array)
    }

    suspend fun likers(context: Context, statusId: String): List<NativeStatusLiker> {
        val array = ChatExtrasApi.getArrayJson(
            context,
            "statuses/" + Uri.encode(statusId) + "/likes"
        )
        return buildList {
            for (index in 0 until array.length()) {
                val item = array.optJSONObject(index) ?: continue
                val user = item.optJSONObject("user") ?: JSONObject()
                val id = user.optString("id")
                if (id.isBlank()) continue
                add(
                    NativeStatusLiker(
                        id = id,
                        username = user.optString("username").ifBlank { "Flopram user" },
                        avatar = user.optString("avatar").takeIf { it.isNotBlank() && it != "null" },
                        createdAt = item.optString("createdAt")
                    )
                )
            }
        }
    }

    suspend fun groupStatuses(context: Context, chatId: String): JSONArray =
        ChatExtrasApi.getArrayJson(
            context,
            "group-statuses/chat/" + Uri.encode(chatId)
        )

    suspend fun deleteGroupStatus(context: Context, statusId: String) {
        ChatExtrasApi.deleteJson(
            context,
            "group-statuses/" + Uri.encode(statusId)
        )
    }

    private fun parseViewers(array: JSONArray): List<NativeStatusViewer> = buildList {
        for (index in 0 until array.length()) {
            val item = array.optJSONObject(index) ?: continue
            val user = item.optJSONObject("user") ?: JSONObject()
            val id = item.optString("id")
            if (id.isBlank()) continue
            add(
                NativeStatusViewer(
                    id = id,
                    username = user.optString("username").ifBlank { "Flopram user" },
                    avatar = user.optString("avatar").takeIf { it.isNotBlank() && it != "null" },
                    createdAt = item.optString("createdAt")
                )
            )
        }
    }
}
