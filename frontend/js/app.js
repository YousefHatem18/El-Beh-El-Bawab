import { apiFetch, connectRealtime, getToken, setToken } from "./api.js";
import { ROLE_LABELS, cleanUiText, esc, iconSvg, showToast } from "./ui.js";
import { renderLanding } from "./views/landing.js";
import { renderAuth } from "./views/auth.js";
import { renderResidentDashboard } from "./views/residentDashboard.js";
import { renderProviderDashboard } from "./views/providerDashboard.js";
import { renderRequestCreate } from "./views/requestCreate.js";
import { renderRequestDetail } from "./views/requestDetail.js";
import { renderChat } from "./views/chat.js";
import { renderWallet } from "./views/wallet.js";
import { renderBuildingHub } from "./views/building.js";
import { renderProviderProfile } from "./views/providerProfile.js";
import { renderAdminDashboard } from "./views/admin.js";
import { renderProfile } from "./views/profile.js";

const state = {
  user: null,
  buildings: [],
  categories: [],
  activeBuildingId: null,
  unreadNotifications: 0,
  notifications: [],
  route: "landing",
  ws: null,
};

const appRoot = document.getElementById("app-root");

async function loadBootstrapData() {
  state.categories = await apiFetch("/requests/categories").catch(() => []);
  if (getToken()) {
    try {
      await refreshUser();
      if (state.route === "landing" || state.route.startsWith("auth")) {
        state.route = "dashboard";
      }
      initRealtime();
    } catch {
      setToken("");
      state.user = null;
      state.route = "landing";
    }
  }
}

async function refreshUser() {
  state.user = await apiFetch("/auth/me");
  state.buildings = await apiFetch("/buildings/my");
  if (!state.activeBuildingId || !state.buildings.some((b) => b.id === state.activeBuildingId)) {
    state.activeBuildingId = state.buildings[0]?.id || state.user.primary_building_id || null;
  }
  await refreshNotifications();
}

async function refreshNotifications() {
  if (!state.user) return;
  try {
    const res = await apiFetch("/notifications?limit=12");
    state.unreadNotifications = res.unread_count || 0;
    state.notifications = res.items || [];
    const badge = document.getElementById("nav-notif-badge");
    if (badge) {
      badge.textContent = state.unreadNotifications;
      badge.classList.toggle("hidden", state.unreadNotifications === 0);
    }
  } catch {
    // ignore
  }
}

function initRealtime() {
  if (state.ws) {
    try { state.ws.close(); } catch {}
  }
  state.ws = connectRealtime((payload) => {
    if (payload.event === "notification") {
      showToast(cleanUiText(payload.data?.title || "إشعار جديد"), cleanUiText(payload.data?.body || ""), "info");
      refreshNotifications();
    } else if (payload.event === "chat_message") {
      showToast("رسالة جديدة", payload.message?.content || "", "info");
      if (state.route === "chat") renderCurrentRoute();
    } else if (payload.event === "offer_received" || payload.event === "request_status") {
      refreshNotifications();
      if (state.route === "dashboard" || state.route.startsWith("request:")) {
        renderCurrentRoute();
      }
    }
  });
}

function navigate(route) {
  state.route = route;
  window.scrollTo({ top: 0, behavior: "smooth" });
  renderCurrentRoute();
}

function logout() {
  setToken("");
  state.user = null;
  state.buildings = [];
  state.activeBuildingId = null;
  if (state.ws) {
    try { state.ws.close(); } catch {}
  }
  navigate("landing");
}

function getNavItems() {
  if (!state.user) return [];
  const r = state.user.role;
  const items = [{ id: "dashboard", label: "الرئيسية", icon: "home" }];
  if (r === "resident") {
    items.push({ id: "create-request:ai", label: "المساعد الذكي", icon: "assistant" });
    items.push({ id: "create-request:form", label: "طلب جديد", icon: "plus" });
  }
  items.push({ id: "chat", label: "المحادثات", icon: "chat" });
  items.push({ id: "wallet", label: "المحفظة", icon: "wallet" });
  items.push({ id: "building", label: "العمارة", icon: "building" });
  if (r === "building_admin" || r === "super_admin") {
    items.push({ id: "admin", label: "الإدارة", icon: "admin" });
  }
  items.push({ id: "profile", label: "حسابي", icon: "user" });
  return items;
}

function renderShell(renderContentFn) {
  const navItems = getNavItems();
  const activeNav = state.route.split(":")[0];

  appRoot.innerHTML = `
    <div class="min-h-screen flex flex-col bg-cream-100 pb-16 md:pb-0">
      <!-- Top Burgundy Header -->
      <header class="burgundy-grad text-white shadow-lg sticky top-0 z-30">
        <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex items-center justify-between gap-3">
          <div class="flex items-center gap-3">
            <button data-nav="dashboard" class="flex items-center gap-2.5 text-right">
              <img src="/assets/logo.svg" alt="البيه البواب" class="w-10 h-10 rounded-xl shadow-sm border border-gold-400/50" />
              <div>
                <div class="font-black text-base sm:text-lg leading-none">البيه البواب</div>
                <div class="text-[10px] text-gold-300 font-bold">${esc(ROLE_LABELS[state.user.role] || state.user.role)}</div>
              </div>
            </button>

            ${
              state.buildings.length
                ? `<select id="active-bld-select" class="hidden sm:block bg-black/25 border border-white/20 text-white text-xs font-bold rounded-xl px-3 py-1.5 focus:outline-none">
                    ${state.buildings.map((b) => `<option class="text-stone-900" value="${b.id}" ${b.id === state.activeBuildingId ? "selected" : ""}>${esc(b.name)} (${esc(b.invite_code)})</option>`).join("")}
                  </select>`
                : ""
            }
          </div>

          <div class="flex items-center gap-2 sm:gap-3">
            <!-- Notifications Bell -->
            <div class="relative">
              <button id="notif-bell-btn" type="button" class="relative p-2 rounded-xl bg-white/10 hover:bg-white/20 transition">
                ${iconSvg("bell", "w-5 h-5")}
                <span id="nav-notif-badge" class="${state.unreadNotifications ? "" : "hidden"} absolute -top-1 -left-1 min-w-5 h-5 px-1 rounded-full bg-gold-500 text-burgundy-900 text-[10px] font-black flex items-center justify-center">${state.unreadNotifications}</span>
              </button>
              <div id="notif-popover" class="hidden absolute left-0 mt-2 w-80 bg-white text-stone-900 rounded-2xl shadow-2xl border border-cream-300 p-3 z-40 space-y-2">
                <div class="flex items-center justify-between border-b border-cream-200 pb-2 text-xs">
                  <strong class="text-burgundy-900">التنبيهات</strong>
                  <button id="mark-all-read-btn" class="text-burgundy-700 font-bold hover:underline">تحديد الكل كمقروء</button>
                </div>
                <div id="notif-popover-list" class="max-h-72 overflow-y-auto space-y-1.5 text-xs"></div>
              </div>
            </div>

            <button id="logout-btn" type="button" class="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-rose-600/80 text-xs font-bold transition">خروج</button>
          </div>
        </div>

        <!-- Desktop Navigation Bar -->
        <nav class="hidden md:flex max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-2.5 pt-1 gap-1.5 overflow-x-auto">
          ${navItems
            .map((it) => {
              const isCur = state.route === it.id || (it.id.startsWith(activeNav) && activeNav !== "create-request");
              return `
                <button data-nav="${it.id}" class="px-3.5 py-2 rounded-xl text-xs font-extrabold whitespace-nowrap transition flex items-center gap-1.5 ${
                isCur ? "gold-shimmer text-burgundy-900 shadow-sm" : "bg-white/10 text-cream-100 hover:bg-white/20"
              }">
                  ${iconSvg(it.icon, "w-4 h-4")}
                  <span>${esc(it.label)}</span>
                </button>`;
            })
            .join("")}
        </nav>
      </header>

      <!-- Main Workspace -->
      <main id="view-container" class="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6"></main>

      <!-- Mobile Bottom Navigation -->
      <nav class="md:hidden fixed bottom-0 inset-x-0 bg-white border-t border-cream-300 z-30 flex items-center justify-around py-1.5 px-1 shadow-lg">
        ${navItems
          .slice(0, 5)
          .map((it) => {
            const isCur = state.route === it.id;
            return `
              <button data-nav="${it.id}" class="flex flex-col items-center gap-0.5 px-2 py-1 rounded-xl text-[10px] font-extrabold ${
              isCur ? "text-burgundy-800 bg-burgundy-50" : "text-stone-500"
            }">
                ${iconSvg(it.icon, "w-4 h-4")}
                <span>${esc(it.label)}</span>
              </button>`;
          })
          .join("")}
      </nav>
    </div>
  `;

  appRoot.querySelectorAll("[data-nav]").forEach((b) => {
    b.onclick = () => navigate(b.dataset.nav);
  });

  const bldSel = document.getElementById("active-bld-select");
  if (bldSel) {
    bldSel.onchange = () => {
      state.activeBuildingId = Number(bldSel.value);
      renderCurrentRoute();
    };
  }

  document.getElementById("logout-btn").onclick = logout;

  const bellBtn = document.getElementById("notif-bell-btn");
  const pop = document.getElementById("notif-popover");
  bellBtn.onclick = async () => {
    pop.classList.toggle("hidden");
    if (!pop.classList.contains("hidden")) {
      await refreshNotifications();
      const list = document.getElementById("notif-popover-list");
      list.innerHTML = state.notifications.length
        ? state.notifications
            .map(
              (n) => `
            <div class="p-2 rounded-xl ${n.is_read ? "bg-cream-50" : "bg-burgundy-50 border border-burgundy-200"}">
              <div class="font-bold text-burgundy-900">${esc(cleanUiText(n.title))}</div>
              <div class="text-stone-600">${esc(cleanUiText(n.body))}</div>
            </div>`
            )
            .join("")
        : `<div class="text-center text-stone-400 py-4">لا توجد تنبيهات</div>`;
    }
  };
  document.getElementById("mark-all-read-btn").onclick = async () => {
    await apiFetch("/notifications/read-all", { method: "POST" });
    await refreshNotifications();
    pop.classList.add("hidden");
  };

  renderContentFn(document.getElementById("view-container"));
}

function renderCurrentRoute() {
  if (!state.user) {
    if (state.route.startsWith("auth")) {
      const mode = state.route.split(":")[1] || "login";
      renderAuth(appRoot, {
        initialMode: mode,
        navigate,
        onAuthenticated: async () => {
          await refreshUser();
          initRealtime();
          navigate("dashboard");
        },
      });
    } else {
      renderLanding(appRoot, { categories: state.categories, navigate });
    }
    return;
  }

  renderShell((container) => {
    const r = state.route;
    if (r === "dashboard") {
      if (state.user.role === "provider") {
        renderProviderDashboard(container, state, navigate, refreshUser);
      } else if (state.user.role === "super_admin") {
        renderAdminDashboard(container, state, navigate);
      } else {
        renderResidentDashboard(container, state, navigate);
      }
    } else if (r.startsWith("create-request")) {
      const mode = r.split(":")[1] || "ai";
      renderRequestCreate(container, state, mode, navigate);
    } else if (r.startsWith("request:")) {
      const id = Number(r.split(":")[1]);
      renderRequestDetail(container, state, id, navigate);
    } else if (r === "chat") {
      renderChat(container, state);
    } else if (r === "wallet") {
      renderWallet(container, state, navigate);
    } else if (r === "building") {
      renderBuildingHub(container, state, navigate);
    } else if (r.startsWith("provider-profile:")) {
      const pid = Number(r.split(":")[1]);
      renderProviderProfile(container, state, pid, navigate);
    } else if (r === "admin") {
      renderAdminDashboard(container, state, navigate);
    } else if (r === "profile") {
      renderProfile(container, state, refreshUser);
    } else {
      navigate("dashboard");
    }
  });
}

(async function boot() {
  await loadBootstrapData();
  renderCurrentRoute();
})();
