package com.flopram.nativeapp

import okhttp3.Dns
import okhttp3.OkHttpClient
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.dnsoverhttps.DnsOverHttps
import java.net.InetAddress
import java.util.concurrent.TimeUnit

/**
 * Resolve backend hosts through Cloudflare DNS-over-HTTPS first, then fall
 * back to Android's configured resolver. This avoids turning a transient or
 * carrier-specific DNS failure into a false "host unreachable" app state.
 */
internal fun createFlopramHttpClient(
    connectTimeoutSeconds: Long = 20,
    readTimeoutSeconds: Long = 20
): OkHttpClient {
    val bootstrapClient = OkHttpClient.Builder().build()
    val doh = DnsOverHttps.Builder()
        .client(bootstrapClient)
        .url("https://cloudflare-dns.com/dns-query".toHttpUrl())
        .bootstrapDnsHosts(
            listOf(
                InetAddress.getByName("1.1.1.1"),
                InetAddress.getByName("1.0.0.1")
            )
        )
        .build()
    val resilientDns = object : Dns {
        override fun lookup(hostname: String): List<InetAddress> {
            return try {
                doh.lookup(hostname)
            } catch (_: Exception) {
                Dns.SYSTEM.lookup(hostname)
            }
        }
    }
    return OkHttpClient.Builder()
        .dns(resilientDns)
        .connectTimeout(connectTimeoutSeconds, TimeUnit.SECONDS)
        .readTimeout(readTimeoutSeconds, TimeUnit.SECONDS)
        .build()
}
