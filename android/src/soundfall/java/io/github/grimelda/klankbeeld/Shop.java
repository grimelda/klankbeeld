package io.github.grimelda.klankbeeld;

import android.app.Activity;
import android.content.Context;
import android.content.SharedPreferences;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.widget.Toast;
import com.android.billingclient.api.AcknowledgePurchaseParams;
import com.android.billingclient.api.BillingClient;
import com.android.billingclient.api.BillingClient.BillingResponseCode;
import com.android.billingclient.api.BillingClient.ProductType;
import com.android.billingclient.api.BillingClientStateListener;
import com.android.billingclient.api.BillingFlowParams;
import com.android.billingclient.api.BillingFlowParams.ProductDetailsParams;
import com.android.billingclient.api.BillingResult;
import com.android.billingclient.api.PendingPurchasesParams;
import com.android.billingclient.api.ProductDetails;
import com.android.billingclient.api.Purchase;
import com.android.billingclient.api.QueryProductDetailsParams;
import com.android.billingclient.api.QueryPurchasesParams;
import java.util.List;
import java.util.Map;
import java.util.TreeSet;
import java.util.concurrent.ConcurrentHashMap;
import java.util.stream.Collectors;

/**
 * Sells the Pro looks through Google Play. The page finds this as AndroidShop, see js/edition.js.
 * In the Play Console each look is a one-time product: "look_brass", "look_tube" and "look_pearl".
 */
final class Shop {
    private static final List<String> LOOKS = List.of("brass", "tube", "pearl"); // the ids of js/settings.js
    private static final String PRODUCT = "look_";
    private static final String OWNED = "looks";

    private final Activity activity;
    private final WebView web;
    private final BillingClient client;
    private final SharedPreferences memory; // so that the looks also work without a connection
    private final Map<String, ProductDetails> products = new ConcurrentHashMap<>();
    private boolean closed;

    Shop(Activity activity, WebView web) {
        this.activity = activity;
        this.web = web;
        memory = activity.getSharedPreferences("shop", Context.MODE_PRIVATE);
        client = BillingClient.newBuilder(activity)
            .setListener((result, purchases) -> { if (result.getResponseCode() == BillingResponseCode.OK && purchases != null) take(purchases, false); else if (result.getResponseCode() == BillingResponseCode.ITEM_ALREADY_OWNED) refresh(); })
            .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
            .enableAutoServiceReconnection()
            .build();
        web.addJavascriptInterface(this, "AndroidShop");
        client.startConnection(new BillingClientStateListener() {
            @Override
            public void onBillingSetupFinished(BillingResult result) { if (result.getResponseCode() == BillingResponseCode.OK) refresh(); }

            @Override
            public void onBillingServiceDisconnected() { }
        });
    }

    /** The looks that were bought, with commas between them. */
    @JavascriptInterface
    public String owned() { return memory.getString(OWNED, ""); }

    /** The price as Google shows it in this country, or nothing while it is unknown. */
    @JavascriptInterface
    public String price(String look) {
        ProductDetails p = products.get(PRODUCT + look);
        return p == null || p.getOneTimePurchaseOfferDetails() == null ? "" : p.getOneTimePurchaseOfferDetails().getFormattedPrice();
    }

    @JavascriptInterface
    public void buy(String look) {
        activity.runOnUiThread(() -> {
            ProductDetails p = products.get(PRODUCT + look);
            if (p == null) { say(R.string.no_shop); refresh(); return; }
            client.launchBillingFlow(activity, BillingFlowParams.newBuilder()
                .setProductDetailsParamsList(List.of(ProductDetailsParams.newBuilder().setProductDetails(p).build())).build());
        });
    }

    /** Asks Google what was bought, also on another phone, and what the looks cost. */
    void refresh() {
        if (!client.isReady()) return;
        client.queryPurchasesAsync(QueryPurchasesParams.newBuilder().setProductType(ProductType.INAPP).build(),
            (result, purchases) -> { if (result.getResponseCode() == BillingResponseCode.OK) take(purchases, true); });
        if (products.size() == LOOKS.size()) return;
        client.queryProductDetailsAsync(QueryProductDetailsParams.newBuilder().setProductList(LOOKS.stream().map((look) ->
            QueryProductDetailsParams.Product.newBuilder().setProductId(PRODUCT + look).setProductType(ProductType.INAPP).build()).collect(Collectors.toList())).build(),
            (result, found) -> { for (ProductDetails p : found.getProductDetailsList()) products.put(p.getProductId(), p); });
    }

    void close() {
        closed = true;
        client.endConnection();
    }

    /** all: these are all purchases there are, so a look that is not among them was refunded. */
    private synchronized void take(List<Purchase> purchases, boolean all) {
        TreeSet<String> looks = new TreeSet<>();
        if (!all) for (String look : owned().split(",")) if (!look.isEmpty()) looks.add(look);
        for (Purchase p : purchases) {
            if (p.getPurchaseState() == Purchase.PurchaseState.PENDING) { if (!all) say(R.string.pending); continue; }
            if (p.getPurchaseState() != Purchase.PurchaseState.PURCHASED) continue;
            for (String look : LOOKS) if (p.getProducts().contains(PRODUCT + look)) looks.add(look);
            // Google gives the money back when a purchase is not confirmed within three days.
            if (!p.isAcknowledged()) client.acknowledgePurchase(AcknowledgePurchaseParams.newBuilder().setPurchaseToken(p.getPurchaseToken()).build(), (result) -> { });
        }
        String now = String.join(",", looks);
        if (now.equals(owned())) return;
        memory.edit().putString(OWNED, now).apply();
        activity.runOnUiThread(() -> { if (!closed) web.evaluateJavascript("window.dispatchEvent(new Event('shop'))", null); });
    }

    private void say(int text) {
        activity.runOnUiThread(() -> { if (!closed) Toast.makeText(activity, text, Toast.LENGTH_LONG).show(); });
    }
}
