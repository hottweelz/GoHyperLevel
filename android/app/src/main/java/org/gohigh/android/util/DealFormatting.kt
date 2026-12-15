package org.gohigh.android.util

import org.gohigh.android.api.Deal
import org.gohigh.android.api.Pipeline
import org.gohigh.android.api.Stage

fun Deal.amount() = Fmt.money(valueCents, currency)
fun Deal.shortAmount() = Fmt.moneyShort(valueCents, currency)

/** A missing or mixed currency makes the aggregate unsafe to display. */
fun Pipeline.totalCurrency(): String? {
    val active = stages.filter { it.count > 0 }
    val relevant = active.ifEmpty { stages }
    if (relevant.isEmpty() || relevant.any { it.currency.isNullOrBlank() }) return null
    return relevant.mapNotNull { it.currency }.distinct().singleOrNull()
}

fun Stage.shortAmount(): String? = currency?.takeIf { it.isNotBlank() }?.let { Fmt.moneyShort(valueCents, it) }
