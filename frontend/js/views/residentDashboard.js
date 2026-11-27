import { apiFetch } from "../api.js";
import { cleanUiText, emptyState, esc, formatCurrency, formatDateTime, iconSvg, skeletonCards, statusBadge, urgencyBadge } from "../ui.js";

export async function renderResidentDashboard(container, state, navigate) {
  const { user, activeBuildingId } = state;
  container.innerHTML = `
    <div class="space-y-6">
      <!-- Welcome Hero Card -->
      <div class="burgundy-grad text-white rounded-3xl p-6 sm:p-8 shadow-lg flex flex-col md:flex-row md:items-center md:justify-between gap-5">
        <div class="space-y-2">
          <div class="inline-flex items-center gap-2 bg-white/10 border border-gold-400/40 px-3 py-1 rounded-full text-xs font-bold text-gold-200">
            ${iconSvg("home", "w-4 h-4")}
            <span>${esc(user.profile?.apartment_number || "ساكن")} • الدور ${esc(user.profile?.floor_number ?? "-")}</span>
          </div>
          <h1 class="text-2xl sm:text-3xl font-black">أهلاً بك يا ${esc(user.full_name)}</h1>
          <p class="text-xs sm:text-sm text-cream-200">اطلب خدماتك اليومية في أقل من دقيقة وتابع العروض وحالة التنفيذ لحظة بلحظة.</p>
        </div>
        <div class="flex flex-wrap gap-2.5">
          <button data-nav="create-request:ai" class="px-5 py-3 rounded-2xl gold-shimmer text-burgundy-900 font-black text-sm shadow-lg hover:scale-[1.02] transition">
            اطلب بالذكاء الاصطناعي
          </button>
          <button data-nav="create-request:form" class="px-5 py-3 rounded-2xl bg-white/15 hover:bg-white/25 border border-white/25 text-white font-extrabold text-sm transition">
            طلب خدمة جديد
          </button>
        </div>
      </div>

      <div id="res-kpis" class="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        ${skeletonCards(4)}
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div class="lg:col-span-8 space-y-5">
          <div class="flex items-center justify-between">
            <h2 class="text-lg font-black text-burgundy-900">طلباتي النشطة والسابقة</h2>
            <div class="flex gap-1.5 text-xs">
              <button data-filter="all" class="res-filter px-3 py-1.5 rounded-xl font-bold bg-burgundy-700 text-white">الكل</button>
              <button data-filter="offers" class="res-filter px-3 py-1.5 rounded-xl font-bold bg-white border border-cream-300 text-stone-700">بها عروض</button>
              <button data-filter="ongoing" class="res-filter px-3 py-1.5 rounded-xl font-bold bg-white border border-cream-300 text-stone-700">جارية</button>
              <button data-filter="completed" class="res-filter px-3 py-1.5 rounded-xl font-bold bg-white border border-cream-300 text-stone-700">مكتملة</button>
            </div>
          </div>
          <div id="res-requests-list" class="space-y-3.5">${skeletonCards(3)}</div>
        </div>

        <div class="lg:col-span-4 space-y-5">
          <!-- Building Announcements Widget -->
          <div class="glass-card rounded-3xl p-5 space-y-3">
            <div class="flex items-center justify-between">
              <h3 class="font-black text-sm text-burgundy-900">إعلانات العمارة</h3>
              <button data-nav="building" class="text-xs font-bold text-burgundy-700 hover:underline">عرض الكل</button>
            </div>
            <div id="res-announcements" class="space-y-2.5 text-xs"></div>
          </div>

          <!-- Favorite Providers -->
          <div class="glass-card rounded-3xl p-5 space-y-3">
            <div class="flex items-center justify-between">
              <h3 class="font-black text-sm text-burgundy-900">مقدمو الخدمة المفضلون</h3>
              <button data-nav="building" class="text-xs font-bold text-burgundy-700 hover:underline">الدليل</button>
            </div>
            <div id="res-fav-providers" class="space-y-2.5 text-xs"></div>
          </div>

          <!-- Recent Notifications -->
          <div class="glass-card rounded-3xl p-5 space-y-3">
            <h3 class="font-black text-sm text-burgundy-900">أحدث التنبيهات</h3>
            <div id="res-notifs" class="space-y-2 text-xs"></div>
          </div>
        </div>
      </div>
    </div>
  `;

  container.querySelectorAll("[data-nav]").forEach((b) => {
    b.onclick = () => navigate(b.dataset.nav);
  });

  try {
    const [requests, announcements, directory, notifs] = await Promise.all([
      apiFetch(`/requests${activeBuildingId ? `?building_id=${activeBuildingId}` : ""}`),
      activeBuildingId ? apiFetch(`/buildings/${activeBuildingId}/announcements`) : Promise.resolve([]),
      activeBuildingId ? apiFetch(`/buildings/${activeBuildingId}/directory?role=provider`) : Promise.resolve([]),
      apiFetch("/notifications?limit=5"),
    ]);

    const activeCount = requests.filter((r) => ["published", "offers_received"].includes(r.status)).length;
    const offersCount = requests.reduce((sum, r) => sum + Number(r.pending_offers_count || 0), 0);
    const ongoingCount = requests.filter((r) => ["offer_accepted", "provider_assigned", "provider_on_the_way", "in_progress", "completed_by_provider"].includes(r.status)).length;
    const completedCount = requests.filter((r) => r.status === "confirmed_by_resident").length;

    container.querySelector("#res-kpis").innerHTML = `
      <div class="glass-card rounded-2xl p-4">
        <div class="text-xs font-bold text-stone-500">طلبات نشطة</div>
        <div class="text-2xl font-black text-burgundy-800 mt-1">${activeCount}</div>
        <div class="text-[11px] text-stone-500 mt-0.5">بانتظار اختيار عرض</div>
      </div>
      <div class="glass-card rounded-2xl p-4 border-gold-400/70 bg-gold-100/30">
        <div class="text-xs font-bold text-gold-700">عروض أسعار بانتظارك</div>
        <div class="text-2xl font-black text-burgundy-900 mt-1">${offersCount}</div>
        <div class="text-[11px] text-gold-700 mt-0.5">جاهزة للمراجعة والقبول</div>
      </div>
      <div class="glass-card rounded-2xl p-4">
        <div class="text-xs font-bold text-stone-500">خدمات جارية الآن</div>
        <div class="text-2xl font-black text-indigo-700 mt-1">${ongoingCount}</div>
        <div class="text-[11px] text-stone-500 mt-0.5">في الطريق أو قيد التنفيذ</div>
      </div>
      <div class="glass-card rounded-2xl p-4">
        <div class="text-xs font-bold text-stone-500">خدمات مكتملة</div>
        <div class="text-2xl font-black text-emerald-700 mt-1">${completedCount}</div>
        <div class="text-[11px] text-stone-500 mt-0.5">تم تأكيدها بنجاح</div>
      </div>
    `;

    let filter = "all";
    const renderReqList = () => {
      let list = [...requests];
      if (filter === "offers") list = list.filter((r) => r.status === "offers_received" || r.pending_offers_count > 0);
      if (filter === "ongoing") list = list.filter((r) => ["offer_accepted", "provider_assigned", "provider_on_the_way", "in_progress", "completed_by_provider"].includes(r.status));
      if (filter === "completed") list = list.filter((r) => r.status === "confirmed_by_resident");

      const listEl = container.querySelector("#res-requests-list");
      if (!list.length) {
        listEl.innerHTML = emptyState(
          "",
          "لا توجد طلبات في هذا التصنيف",
          "ابدأ بطلب خدمة جديدة بالذكاء الاصطناعي أو من النموذج المنظم.",
          `<button id="empty-create-btn" class="px-5 py-2.5 rounded-xl burgundy-grad text-white text-xs font-extrabold">جرب المساعد الذكي</button>`
        );
        const btn = listEl.querySelector("#empty-create-btn");
        if (btn) btn.onclick = () => navigate("create-request:ai");
        return;
      }

      listEl.innerHTML = list
        .map(
          (r) => `
          <div class="glass-card rounded-2xl p-4 sm:p-5 hover:border-burgundy-400 transition cursor-pointer req-card" data-id="${r.id}">
            <div class="flex flex-wrap items-start justify-between gap-2 mb-2">
              <div class="flex items-center gap-2.5">
                <span class="w-9 h-9 rounded-xl bg-burgundy-50 text-burgundy-700 flex items-center justify-center">${iconSvg("service", "w-5 h-5")}</span>
                <div>
                  <div class="flex items-center gap-2 flex-wrap">
                    <h3 class="font-extrabold text-sm sm:text-base text-stone-900">${esc(r.title)}</h3>
                    ${urgencyBadge(r.urgency)}
                  </div>
                  <div class="text-xs text-stone-500 mt-0.5">${esc(r.category_name_ar || r.category_slug)} • ${formatDateTime(r.created_at)}</div>
                </div>
              </div>
              ${statusBadge(r.status)}
            </div>
            <p class="text-xs sm:text-sm text-stone-700 bg-cream-50 rounded-xl p-3 border border-cream-200 line-clamp-2">${esc(r.description)}</p>
            <div class="flex flex-wrap items-center justify-between gap-2 mt-3 pt-2.5 border-t border-cream-200 text-xs">
              <div class="flex items-center gap-3">
                ${r.estimated_budget > 0 ? `<span>الميزانية: <strong>${formatCurrency(r.estimated_budget)}</strong></span>` : ""}
                <span class="font-bold text-burgundy-700">العروض: ${r.offers_count || 0}</span>
                ${r.assigned_provider_name ? `<span class="text-emerald-800 font-bold">${esc(r.assigned_provider_name)}</span>` : ""}
              </div>
              <span class="text-burgundy-700 font-extrabold">عرض التفاصيل والعروض ←</span>
            </div>
          </div>`
        )
        .join("");

      listEl.querySelectorAll(".req-card").forEach((c) => {
        c.onclick = () => navigate(`request:${c.dataset.id}`);
      });
    };

    renderReqList();
    container.querySelectorAll(".res-filter").forEach((b) => {
      b.onclick = () => {
        filter = b.dataset.filter;
        container.querySelectorAll(".res-filter").forEach((x) => {
          x.className = "res-filter px-3 py-1.5 rounded-xl font-bold bg-white border border-cream-300 text-stone-700";
        });
        b.className = "res-filter px-3 py-1.5 rounded-xl font-bold bg-burgundy-700 text-white";
        renderReqList();
      };
    });

    // Announcements
    const annEl = container.querySelector("#res-announcements");
    annEl.innerHTML = announcements.length
      ? announcements
          .slice(0, 3)
          .map(
            (a) => `
          <div class="p-3 rounded-2xl border ${a.is_pinned ? "bg-gold-100/50 border-gold-300" : "bg-cream-50 border-cream-200"}">
            <div class="font-extrabold text-burgundy-900">${a.is_pinned ? '<span class="text-gold-700" aria-label="مثبت">◆</span> ' : ""}${esc(a.title)}</div>
            <p class="text-stone-600 mt-1 line-clamp-2">${esc(a.content)}</p>
          </div>`
          )
          .join("")
      : `<div class="text-stone-400">لا توجد إعلانات حالياً</div>`;

    // Favorites
    const favIds = new Set(user.profile?.favorite_provider_ids || []);
    const favProviders = directory.filter((p) => favIds.has(p.id));
    const displayProviders = favProviders.length ? favProviders : directory.slice(0, 3);
    const favEl = container.querySelector("#res-fav-providers");
    favEl.innerHTML = displayProviders.length
      ? displayProviders
          .map(
            (p) => `
          <div class="flex items-center justify-between p-2.5 rounded-xl bg-cream-50 border border-cream-200">
            <div>
              <div class="font-extrabold text-stone-900">${esc(p.full_name)} ${p.is_verified ? "✓" : ""}</div>
              <div class="text-[11px] text-stone-500"><span class="text-gold-600">★</span> ${Number(p.rating_avg || 5).toFixed(1)} • ${p.completed_jobs_count || 0} خدمة</div>
            </div>
            <button data-provider="${p.id}" class="view-prov-btn text-[11px] font-bold px-2.5 py-1 rounded-lg bg-burgundy-50 text-burgundy-800 hover:bg-burgundy-100">الملف</button>
          </div>`
          )
          .join("")
      : `<div class="text-stone-400">لم تضف مقدمي خدمة مفضلين بعد</div>`;
    favEl.querySelectorAll(".view-prov-btn").forEach((b) => {
      b.onclick = () => navigate(`provider-profile:${b.dataset.provider}`);
    });

    // Notifications
    const notifEl = container.querySelector("#res-notifs");
    notifEl.innerHTML = notifs.items?.length
      ? notifs.items
          .map(
            (n) => `
          <div class="p-2.5 rounded-xl border ${n.is_read ? "bg-white border-cream-200" : "bg-burgundy-50 border-burgundy-200"}">
            <div class="font-bold text-burgundy-900">${esc(cleanUiText(n.title))}</div>
            <div class="text-stone-600 mt-0.5">${esc(cleanUiText(n.body))}</div>
          </div>`
          )
          .join("")
      : `<div class="text-stone-400">لا توجد تنبيهات جديدة</div>`;
  } catch (err) {
    container.querySelector("#res-requests-list").innerHTML = emptyState("", "تعذر تحميل البيانات", err.message);
  }
}
