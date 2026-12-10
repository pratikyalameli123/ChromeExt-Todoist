/* ==========================================================================
   FILE: sync.js
   Optional Supabase Cloud Sync (Works Identically in MV3 Extension & Web App)
   ========================================================================== */

import { Storage, storageAdapter } from "./storage.js";

const SUPABASE_URL = "https://guqxxjtljodtbvmegizg.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_hqE8CojYTDw_0vquuoV3vg_BSuCeBU2";
const APP_KEYS = globalThis.__MINIMALIST_TODO_KEYS__ || {};
const TABLE_NAME = "user_todos";
const SESSION_KEY = APP_KEYS.SYNC_SESSION || "minimalist_todo_sync_session_v1";
const META_KEY = APP_KEYS.SYNC_META || "minimalist_todo_sync_meta_v1";
const FOCUS_SYNC_COOLDOWN_MS = 30000;

function computePayloadHash(serialized) {
    let hash = 2166136261;
    for (let i = 0; i < serialized.length; i++) {
        hash ^= serialized.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
    }
    return `${(hash >>> 0).toString(16)}:${serialized.length}`;
}

function hasUserContent(data) {
    if (!data || typeof data !== "object") return false;
    const tasks = data.tasks && typeof data.tasks === "object" ? Object.keys(data.tasks) : [];
    const hasTasks = tasks.some((k) => Array.isArray(data.tasks[k]) && data.tasks[k].length > 0);
    const hasPlans = Array.isArray(data.plans) && data.plans.length > 0;
    const notes = data.settings && data.settings.dailyNotes ? Object.keys(data.settings.dailyNotes) : [];
    const hasTests = Array.isArray(data.testSeries) && data.testSeries.some((s) => s && Array.isArray(s.subjects) && s.subjects.length > 0);
    return hasTasks || hasPlans || notes.length > 0 || hasTests;
}

export function createSyncModule(hooks = {}) {
    let session = null;
    let meta = { localUpdatedAt: 0, lastSyncedAt: "", pendingPush: false, lastPushedHash: "" };
    let refreshPromise = null;
    let syncPromise = null;
    let initLoadPromise = null;
    let pushTimer = null;
    let lastFocusSyncAt = 0;
    let statusMessage = "";
    let unbindExternalListener = null;

    function notifyStateChange() {
        if (typeof hooks.onStatusChange === "function") {
            hooks.onStatusChange(getStatus());
        }
    }

    function applyMetaPayload(savedMeta) {
        if (!savedMeta || typeof savedMeta !== "object") {
            meta = { localUpdatedAt: 0, lastSyncedAt: "", pendingPush: false, lastPushedHash: "" };
            return;
        }
        meta = {
            localUpdatedAt: Number(savedMeta.localUpdatedAt) || 0,
            lastSyncedAt: typeof savedMeta.lastSyncedAt === "string" ? savedMeta.lastSyncedAt : "",
            pendingPush: Boolean(savedMeta.pendingPush),
            lastPushedHash: typeof savedMeta.lastPushedHash === "string" ? savedMeta.lastPushedHash : ""
        };
    }

    function bindExternalSessionAndMetaSync() {
        if (unbindExternalListener || typeof storageAdapter.onKeysChanged !== "function") return;
        unbindExternalListener = storageAdapter.onKeysChanged([SESSION_KEY, META_KEY], async (changedKeys) => {
            const [savedSession, savedMeta] = await Promise.all([
                changedKeys.includes(SESSION_KEY) ? storageAdapter.get(SESSION_KEY) : Promise.resolve(undefined),
                changedKeys.includes(META_KEY) ? storageAdapter.get(META_KEY) : Promise.resolve(undefined)
            ]);
            if (changedKeys.includes(SESSION_KEY)) {
                const wasSignedIn = Boolean(session && session.user);
                session = savedSession && typeof savedSession === "object" ? savedSession : null;
                if (wasSignedIn && !session) {
                    clearTimeout(pushTimer);
                    pushTimer = null;
                    statusMessage = "Signed out";
                } else if (!wasSignedIn && session && session.user) {
                    statusMessage = "";
                }
            }
            if (changedKeys.includes(META_KEY) && !meta.pendingPush) {
                applyMetaPayload(savedMeta);
            }
            notifyStateChange();
        });
    }

    async function loadMetaAndSession() {
        if (initLoadPromise) return initLoadPromise;
        initLoadPromise = (async () => {
            const [savedSession, savedMeta] = await Promise.all([
                storageAdapter.get(SESSION_KEY),
                storageAdapter.get(META_KEY)
            ]);
            if (!session) {
                session = savedSession && typeof savedSession === "object" ? savedSession : null;
            }
            if (savedMeta && typeof savedMeta === "object" && !meta.pendingPush) {
                applyMetaPayload(savedMeta);
            }
            bindExternalSessionAndMetaSync();
        })();
        return initLoadPromise;
    }

    async function persistSession(nextSession) {
        session = nextSession;
        if (nextSession) {
            await storageAdapter.set(SESSION_KEY, nextSession);
        } else {
            await storageAdapter.remove(SESSION_KEY);
        }
    }

    async function persistMeta(patch) {
        meta = { ...meta, ...patch };
        await storageAdapter.set(META_KEY, meta);
    }

    function normalizeSessionPayload(raw) {
        if (!raw || !raw.access_token || !raw.refresh_token || !raw.user || !raw.user.id) {
            throw new Error("Unexpected authentication response from Supabase.");
        }
        const expiresIn = Number(raw.expires_in) || 3600;
        return {
            access_token: raw.access_token,
            refresh_token: raw.refresh_token,
            expires_at: Math.floor(Date.now() / 1000) + expiresIn,
            user: {
                id: raw.user.id,
                email: raw.user.email || ""
            }
        };
    }

    async function refreshSession() {
        if (!session || !session.refresh_token) return null;
        if (refreshPromise) return refreshPromise;

        refreshPromise = (async () => {
            try {
                const resp = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`, {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        apikey: SUPABASE_ANON_KEY
                    },
                    body: JSON.stringify({ refresh_token: session.refresh_token })
                });
                if (!resp.ok) {
                    if (resp.status === 400 || resp.status === 401) {
                        await persistSession(null);
                        statusMessage = "Session expired — please sign in again.";
                        notifyStateChange();
                    }
                    return null;
                }
                const payload = await resp.json();
                const normalized = normalizeSessionPayload(payload);
                await persistSession(normalized);
                return normalized.access_token;
            } catch (_) {
                return null;
            } finally {
                refreshPromise = null;
            }
        })();

        return refreshPromise;
    }

    async function getValidAccessToken() {
        if (!session || !session.access_token) return null;
        const nowSec = Math.floor(Date.now() / 1000);
        if (session.expires_at && session.expires_at - nowSec > 60) {
            return session.access_token;
        }
        return refreshSession();
    }

    async function fetchRemoteRow(token, userId) {
        const url = `${SUPABASE_URL}/rest/v1/${TABLE_NAME}?user_id=eq.${encodeURIComponent(userId)}&select=data,updated_at`;
        const resp = await fetch(url, {
            method: "GET",
            headers: {
                apikey: SUPABASE_ANON_KEY,
                Authorization: `Bearer ${token}`
            }
        });
        if (!resp.ok) {
            const errText = await resp.text().catch(() => "");
            throw new Error(errText || `Sync read failed (${resp.status}).`);
        }
        const rows = await resp.json();
        return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
    }

    async function upsertRemoteRow(token, userId, data, isoTimestamp, preferKeepalive = false) {
        const url = `${SUPABASE_URL}/rest/v1/${TABLE_NAME}?on_conflict=user_id`;
        const bodyStr = JSON.stringify({
            user_id: userId,
            data,
            updated_at: isoTimestamp
        });
        const useKeepalive = (preferKeepalive || (typeof document !== "undefined" && document.visibilityState === "hidden"))
            && bodyStr.length < 60000;
        const resp = await fetch(url, {
            method: "POST",
            keepalive: useKeepalive,
            headers: {
                "Content-Type": "application/json",
                apikey: SUPABASE_ANON_KEY,
                Authorization: `Bearer ${token}`,
                Prefer: "resolution=merge-duplicates,return=representation"
            },
            body: bodyStr
        });
        if (!resp.ok) {
            const errText = await resp.text().catch(() => "");
            throw new Error(errText || `Sync write failed (${resp.status}).`);
        }
        const rows = await resp.json();
        return Array.isArray(rows) && rows.length > 0 ? rows[0] : { updated_at: isoTimestamp };
    }

    async function syncNow({ forcePush = false, keepalive = false } = {}) {
        await loadMetaAndSession();
        if (!session || !session.user) return { ok: false, action: "signed_out" };
        if (typeof navigator !== "undefined" && navigator.onLine === false) {
            statusMessage = "Offline — changes saved locally.";
            notifyStateChange();
            return { ok: false, action: "offline" };
        }
        if (syncPromise) return syncPromise;

        syncPromise = (async () => {
            statusMessage = "Syncing...";
            notifyStateChange();

            try {
                let token = await getValidAccessToken();
                if (!token) {
                    return { ok: false, action: "unauthenticated" };
                }

                const userId = session.user.id;
                let remoteRow;
                try {
                    remoteRow = await fetchRemoteRow(token, userId);
                } catch (err) {
                    if (String(err.message).includes("401")) {
                        token = await refreshSession();
                        if (!token) return { ok: false, action: "unauthenticated" };
                        remoteRow = await fetchRemoteRow(token, userId);
                    } else {
                        throw err;
                    }
                }

                const localData = typeof hooks.getLocalData === "function" ? hooks.getLocalData() : null;
                const localSerialized = Storage.getLastSerialized() || JSON.stringify(localData || {});
                const localHash = computePayloadHash(localSerialized);
                const remoteMs = remoteRow && remoteRow.updated_at ? Date.parse(remoteRow.updated_at) : 0;
                const lastSyncedMs = meta.lastSyncedAt ? Date.parse(meta.lastSyncedAt) : 0;
                const localMs = meta.localUpdatedAt || 0;

                // 1. Remote is empty -> push local snapshot
                if (!remoteRow) {
                    const iso = new Date(localMs || Date.now()).toISOString();
                    const saved = await upsertRemoteRow(token, userId, localData, iso, keepalive);
                    await persistMeta({
                        localUpdatedAt: Date.parse(saved.updated_at) || Date.now(),
                        lastSyncedAt: saved.updated_at || iso,
                        pendingPush: false,
                        lastPushedHash: localHash
                    });
                    statusMessage = "Synced just now";
                    notifyStateChange();
                    return { ok: true, action: "pushed" };
                }

                const shouldPush = forcePush
                    || (meta.pendingPush && (remoteMs <= lastSyncedMs || localMs >= remoteMs));

                if (shouldPush) {
                    if (!forcePush && meta.lastPushedHash && meta.lastPushedHash === localHash) {
                        await persistMeta({ pendingPush: false });
                        statusMessage = "Up to date";
                        notifyStateChange();
                        return { ok: true, action: "noop" };
                    }
                    const iso = new Date(Math.max(localMs || Date.now(), remoteMs + 1)).toISOString();
                    const saved = await upsertRemoteRow(token, userId, localData, iso, keepalive);
                    await persistMeta({
                        localUpdatedAt: Date.parse(saved.updated_at) || Date.now(),
                        lastSyncedAt: saved.updated_at || iso,
                        pendingPush: false,
                        lastPushedHash: localHash
                    });
                    statusMessage = "Synced just now";
                    notifyStateChange();
                    return { ok: true, action: "pushed" };
                }

                // 2. Remote is newer (or local has never synced & is empty) -> pull remote
                const localIsFresh = lastSyncedMs === 0 && !meta.pendingPush && !hasUserContent(localData);
                if (remoteMs > lastSyncedMs || localIsFresh) {
                    if (typeof hooks.applyRemoteData === "function" && remoteRow.data) {
                        await hooks.applyRemoteData(remoteRow.data);
                    }
                    const syncedSerialized = Storage.getLastSerialized() || JSON.stringify(remoteRow.data || {});
                    await persistMeta({
                        localUpdatedAt: remoteMs || Date.now(),
                        lastSyncedAt: remoteRow.updated_at,
                        pendingPush: false,
                        lastPushedHash: computePayloadHash(syncedSerialized)
                    });
                    statusMessage = "Updated from cloud";
                    notifyStateChange();
                    return { ok: true, action: "pulled" };
                }

                statusMessage = "Up to date";
                notifyStateChange();
                return { ok: true, action: "noop" };
            } catch (err) {
                statusMessage = err && err.message ? err.message : "Sync failed";
                notifyStateChange();
                return { ok: false, action: "error", error: statusMessage };
            } finally {
                syncPromise = null;
            }
        })();

        return syncPromise;
    }

    async function signIn(email, password) {
        const cleanEmail = typeof email === "string" ? email.trim() : "";
        if (!cleanEmail || !password) {
            throw new Error("Enter both email and password.");
        }

        const resp = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                apikey: SUPABASE_ANON_KEY
            },
            body: JSON.stringify({ email: cleanEmail, password })
        });

        const payload = await resp.json().catch(() => ({}));
        if (!resp.ok) {
            throw new Error(payload.error_description || payload.msg || "Invalid email or password.");
        }

        const normalized = normalizeSessionPayload(payload);
        await persistSession(normalized);
        statusMessage = "Signed in — syncing...";
        notifyStateChange();
        return syncNow();
    }

    async function signOut() {
        clearTimeout(pushTimer);
        pushTimer = null;
        const currentToken = session && session.access_token;
        await persistSession(null);
        await persistMeta({ lastSyncedAt: "", pendingPush: false });
        statusMessage = "Signed out";
        notifyStateChange();

        if (currentToken) {
            fetch(`${SUPABASE_URL}/auth/v1/logout`, {
                method: "POST",
                headers: {
                    apikey: SUPABASE_ANON_KEY,
                    Authorization: `Bearer ${currentToken}`
                }
            }).catch(() => {});
        }
    }

    function markLocalDirty() {
        const now = Date.now();
        persistMeta({ localUpdatedAt: now, pendingPush: true });
        if (!session || !session.user) return;
        clearTimeout(pushTimer);
        pushTimer = setTimeout(() => {
            pushTimer = null;
            syncNow();
        }, 1200);
    }

    function flushPushNow() {
        if (!session || !session.user) return;
        if (!meta.pendingPush && !pushTimer) return;
        clearTimeout(pushTimer);
        pushTimer = null;
        return syncNow({ keepalive: true });
    }

    async function init() {
        await loadMetaAndSession();
        notifyStateChange();
        if (session && session.user) {
            return syncNow();
        }
        return { ok: true, action: "signed_out" };
    }

    function syncOnFocus() {
        if (!session || !session.user) return;
        const now = Date.now();
        if (now - lastFocusSyncAt < FOCUS_SYNC_COOLDOWN_MS) return;
        lastFocusSyncAt = now;
        syncNow();
    }

    function getStatus() {
        return {
            signedIn: Boolean(session && session.user),
            email: session && session.user ? session.user.email : "",
            lastSyncedAt: meta.lastSyncedAt,
            pendingPush: meta.pendingPush,
            message: statusMessage
        };
    }

    return {
        init,
        signIn,
        signOut,
        syncNow,
        syncOnFocus,
        markLocalDirty,
        flushPushNow,
        getStatus
    };
}
