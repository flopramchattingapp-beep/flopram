package com.flopram.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.runtime.remember
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.rememberNavController
import com.flopram.app.data.FlopramApiClient
import com.flopram.app.navigation.FlopramNavHost
import com.flopram.app.ui.theme.FlopramTheme

class MainActivity : ComponentActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        val api = remember { FlopramApiClient(applicationContext) }
        setContent {
            FlopramTheme {
                val navController = rememberNavController()
                FlopramNavHost(navController = navController, api = api)
            }
        }
    }
}
