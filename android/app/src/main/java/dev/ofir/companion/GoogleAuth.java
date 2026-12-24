package dev.ofir.companion;

import android.accounts.Account;
import android.content.Context;
import com.google.android.gms.auth.api.identity.*;
import com.google.android.gms.common.api.Scope;
import com.google.android.gms.tasks.Tasks;
import java.io.IOException;
import java.util.Collections;
import java.util.concurrent.*;

/** Google's own sign-in library. It keeps the sign-in; Krys only ever holds a token for the hour. */
final class GoogleAuth implements Sync.Tokens {
    private final Context c;
    GoogleAuth(Context c) { this.c = c; }

    static AuthorizationRequest request(String account) {
        AuthorizationRequest.Builder b = AuthorizationRequest.builder().setRequestedScopes(Collections.singletonList(new Scope("https://www.googleapis.com/auth/drive.appdata")));
        if (account != null) b.setAccount(new Account(account, "com.google"));
        return b.build();
    }
    public String get(String account) throws IOException {
        try {
            AuthorizationResult r = Tasks.await(Identity.getAuthorizationClient(c).authorize(request(account)), 25, TimeUnit.SECONDS);
            if (r.hasResolution() || r.getAccessToken() == null) throw new IOException("Google wants you to sign in again. Disconnect and continue with Google.");
            return r.getAccessToken();
        } catch (ExecutionException e) { throw new IOException("Google said no: " + e.getCause().getMessage()); }
        catch (TimeoutException e) { throw new IOException("I can't reach Google right now."); }
        catch (InterruptedException e) { throw new java.io.InterruptedIOException(); }
    }
    public void drop(String token) { try { Tasks.await(Identity.getAuthorizationClient(c).clearToken(ClearTokenRequest.builder().setToken(token).build()), 10, TimeUnit.SECONDS); } catch (Exception e) { /* asked again with the next one */ } }
}
