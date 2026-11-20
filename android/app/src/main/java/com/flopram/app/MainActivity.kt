package com.flopram.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import com.flopram.app.ui.theme.FlopramTheme

class MainActivity : ComponentActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            FlopramTheme {
                // Phase 1 shell: navigation host lands in a follow-up commit.
                // Phase 2 wires this screen to the live Flopram REST + Socket.IO API.
            }
        }
    }
}
