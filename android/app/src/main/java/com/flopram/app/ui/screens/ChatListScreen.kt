package com.flopram.app.ui.screens

import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.Text
import androidx.compose.ui.Modifier
import androidx.navigation.NavController

@Composable
fun ChatListScreen(navController: NavController) {
    // Phase 2: wire to GET /api/chats and the chat list UI.
    Text(text = "Chats", modifier = Modifier.fillMaxSize())
}
