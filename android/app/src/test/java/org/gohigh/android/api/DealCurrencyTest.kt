package org.gohigh.android.api

import org.gohigh.android.support.fixture
import org.gohigh.android.util.amount
import org.gohigh.android.util.shortAmount
import org.gohigh.android.util.totalCurrency
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class DealCurrencyTest {
    private fun renderedAmounts(fixtureName: String): Pair<String, String> {
        val response = ApiJson.decodeFromString(DealsResponse.serializer(), fixture(fixtureName))
        // Widget quick actions carry a serialized Deal to the activity.
        val encoded = ApiJson.encodeToString(Deal.serializer(), response.top.first())
        val deal = ApiJson.decodeFromString(Deal.serializer(), encoded)
        return deal.amount() to deal.shortAmount()
    }

    @Test fun usdSurvivesApiAndQuickActionSerialization() {
        assertEquals("10.500 $" to "10k $", renderedAmounts("deals-usd.json"))
    }

    @Test fun oldEuroFixtureKeepsGermanFormatting() {
        assertEquals("10.500 €" to "10k €", renderedAmounts("deals.json"))
    }

    @Test fun stageTotalsRequireOneKnownCurrency() {
        val eur = Stage("s1", count = 1, valueCents = 123_400, currency = "EUR")
        val usd = Stage("s2", count = 1, valueCents = 200_000, currency = "USD")
        assertEquals("EUR", Pipeline("p", stages = listOf(eur)).totalCurrency())
        assertEquals("1,2k €", eur.shortAmount())
        assertEquals("2k $", usd.shortAmount())
        assertEquals("USD", Pipeline("p", stages = listOf(usd, Stage("empty", currency = "EUR"))).totalCurrency())
        assertNull(Pipeline("p", stages = listOf(eur, usd)).totalCurrency())
        assertNull(Pipeline("p", stages = listOf(eur, Stage("mixed", count = 2))).totalCurrency())
        assertNull(Stage("unknown", count = 2).shortAmount())
        val mixed = ApiJson.decodeFromString(Stage.serializer(), """{"id":"mixed","count":2,"value_cents":0,"currency":null}""")
        assertNull(mixed.shortAmount())
        val oldServer = ApiJson.decodeFromString(Stage.serializer(), """{"id":"old","count":1,"value_cents":123400}""")
        assertNull(oldServer.shortAmount())
    }
}
