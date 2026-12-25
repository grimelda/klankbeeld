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

/**
 * Sells Pro through Google Play. The page finds this as AndroidShop, see js/edition.js.
 * In the Play Console, Pro is a one-time product with the id "pro".
 */
final class Shop {
    private static final String PRO = "pro";

    private final Activity activity;
    private final WebView web;
    private final BillingClient client;
    private final SharedPreferences memory; // so that Pro also works without a connection
    private volatile ProductDetails product;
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

    @JavascriptInterface
    public boolean isPro() { return memory.getBoolean(PRO, false); }

    /** The price as Google shows it in this country, or nothing while it is unknown. */
    @JavascriptInterface
    public String price() {
        ProductDetails p = product;
        return p == null || p.getOneTimePurchaseOfferDetails() == null ? "" : p.getOneTimePurchaseOfferDetails().getFormattedPrice();
    }

    @JavascriptInterface
    public void buy() {
        activity.runOnUiThread(() -> {
            ProductDetails p = product;
            if (p == null) { say(R.string.no_shop); refresh(); return; }
            client.launchBillingFlow(activity, BillingFlowParams.newBuilder()
                .setProductDetailsParamsList(List.of(ProductDetailsParams.newBuilder().setProductDetails(p).build())).build());
        });
    }

    /** Asks Google what was bought, also on another phone, and what Pro costs. */
    void refresh() {
        if (!client.isReady()) return;
        client.queryPurchasesAsync(QueryPurchasesParams.newBuilder().setProductType(ProductType.INAPP).build(),
            (result, purchases) -> { if (result.getResponseCode() == BillingResponseCode.OK) take(purchases, true); });
        if (product != null) return;
        client.queryProductDetailsAsync(QueryProductDetailsParams.newBuilder().setProductList(List.of(
            QueryProductDetailsParams.Product.newBuilder().setProductId(PRO).setProductType(ProductType.INAPP).build())).build(),
            (result, found) -> { if (!found.getProductDetailsList().isEmpty()) product = found.getProductDetailsList().get(0); });
    }

    void close() {
        closed = true;
        client.endConnection();
    }

    /** all: these are all purchases there are, so without Pro among them it was refunded. */
    private void take(List<Purchase> purchases, boolean all) {
        boolean pro = !all && isPro();
        for (Purchase p : purchases) {
            if (!p.getProducts().contains(PRO)) continue;
            if (p.getPurchaseState() == Purchase.PurchaseState.PENDING) { if (!all) say(R.string.pending); continue; }
            if (p.getPurchaseState() != Purchase.PurchaseState.PURCHASED) continue;
            pro = true;
            // Google gives the money back when a purchase is not confirmed within three days.
            if (!p.isAcknowledged()) client.acknowledgePurchase(AcknowledgePurchaseParams.newBuilder().setPurchaseToken(p.getPurchaseToken()).build(), (result) -> { });
        }
        if (pro == isPro()) return;
        memory.edit().putBoolean(PRO, pro).apply();
        activity.runOnUiThread(() -> { if (!closed) web.evaluateJavascript("window.dispatchEvent(new Event('shop'))", null); });
    }

    private void say(int text) {
        activity.runOnUiThread(() -> { if (!closed) Toast.makeText(activity, text, Toast.LENGTH_LONG).show(); });
    }
}
