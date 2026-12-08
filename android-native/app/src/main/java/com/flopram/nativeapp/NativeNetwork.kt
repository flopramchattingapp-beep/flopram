package com.flopram.nativeapp

import okhttp3.Dns
import okhttp3.OkHttpClient
import okhttp3.dnsoverhttps.DnsOverHttps
import okhttp3.HttpUrl.Companion.toHttpUrl
import java.net.InetAddress

/**
 * Uses Google DNS-over-HTTPS only inside Flopram's OkHttp/Socket.IO clients.
 * This does not create a VPN, change Android's network routing, or alter DNS
 * for other apps. It helps native API and realtime requests on networks whose
 * default DNS resolver incorrectly returns NXDOMAIN for valid hosts.
 */
internal object NativeNetwork {
    val dns: Dns by lazy {
        val bootstrapClient = OkHttpClient.Builder().build()
        DnsOverHttps.Builder()
            .client(bootstrapClient)
            .url("https://dns.google/dns-query".toHttpUrl())
            .bootstrapDnsHosts(
                InetAddress.getByName("8.8.8.8"),
                InetAddress.getByName("8.8.4.4")
            )
            .includeIPv6(false)
            .build()
    }

    fun clientBuilder(): OkHttpClient.Builder =
        OkHttpClient.Builder().dns(dns)
}
