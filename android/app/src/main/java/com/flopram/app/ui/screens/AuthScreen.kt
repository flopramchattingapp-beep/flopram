package com.flopram.app.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Alignment
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.navigation.NavController
import androidx.navigation.NavGraph.Companion.findStartDestination
import com.flopram.app.data.FlopramApiClient

@Composable
fun AuthScreen(
    navController: NavController,
    api: FlopramApiClient,
) {
    var mode by remember { mutableStateOf("login") }
    var identifier by remember { mutableStateOf("") }
    var email by remember { mutableStateOf("") }
    var username by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    fun submit() {
        val trimmedPassword = password.trim()
        if (trimmedPassword.isEmpty()) {
            error = "Password is required."
            return
        }
        if (mode == "login") {
            if (identifier.trim().isEmpty()) {
                error = "Email or username is required."
                return
            }
        } else {
            if (username.trim().isEmpty() || email.trim().isEmpty()) {
                error = "Username and email are required."
                return
            }
        }
        busy = true
        error = null
        val result = if (mode == "login") {
            api.login(identifier.trim(), trimmedPassword)
        } else {
            api.register(username.trim(), email.trim(), trimmedPassword)
        }
        busy = false
        result.fold(
            onSuccess = { _ ->
                navController.navigate("chats") {
                    popUpTo(navController.graph.findStartDestination().id) { inclusive = true }
                    launchSingleTop = true
                }
            },
            onFailure = { failure -> error = failure.message ?: "Authentication failed." },
        )
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(24.dp),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(
            text = "Flopram",
            modifier = Modifier.padding(bottom = 24.dp),
        )
        OutlinedTextField(
            value = identifier,
            onValueChange = { identifier = it },
            label = { Text(text = if (mode == "login") "Email / username" else "Username") },
            singleLine = true,
            modifier = Modifier.fillMaxWidth(),
        )
        Spacer(modifier = Modifier.height(12.dp))
        if (mode == "register") {
            OutlinedTextField(
                value = email,
                onValueChange = { email = it },
                label = { Text(text = "Email") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
            Spacer(modifier = Modifier.height(12.dp))
        }
        OutlinedTextField(
            value = password,
            onValueChange = { password = it },
            label = { Text(text = "Password") },
            singleLine = true,
            visualTransformation = PasswordVisualTransformation(),
            modifier = Modifier.fillMaxWidth(),
        )
        Spacer(modifier = Modifier.height(16.dp))
        Button(
            onClick = { submit() },
            enabled = !busy,
            modifier = Modifier.fillMaxWidth(),
        ) {
            if (busy) {
                CircularProgressIndicator(modifier = Modifier.height(20.dp), strokeWidth = 2.dp, color = Color.White)
            } else {
                Text(text = if (mode == "login") "Sign in" else "Create account")
            }
        }
        Spacer(modifier = Modifier.height(8.dp))
        TextButton(onClick = { mode = if (mode == "login") "register" else "login" }) {
            Text(
                text = if (mode == "login") "Need an account? Create one" else "Have an account? Sign in",
            )
        }
        if (error != null) {
            Spacer(modifier = Modifier.height(8.dp))
            Text(text = error ?: "", color = MaterialTheme.colorScheme.error)
        }
    }
}
