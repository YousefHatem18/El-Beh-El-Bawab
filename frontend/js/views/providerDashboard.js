import { apiFetch } from "../api.js";
import { emptyState, esc, formatCurrency, formatDateTime, iconSvg, showToast, skeletonCards, statusBadge, urgencyBadge } from "../ui.js";

const AVAIL_META = {
  available: { label: "متاح", cls: "bg-emerald-500 text-white" },
  busy: { label: "مشغول", cls: "bg-amber-500 text-stone-950" },
  offline: { label: "أوفلاين", cls: "bg-stone-500 text-white" },
};

export async function renderProviderDashboard(container, state, navigate, refreshUser) {
  const { user, buildings, categories } = state;
  let avail = user.profile?.availability_status || "available";
  let filters = {
    building_id: "",
    category_slug: "",
    urgency: "",
    status: "",
    tab: "available", // 'available' | 'my_jobs'
  };

  container.innerHTML = `
    <div class="space-y-6">
      <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 class="text-xl sm:text-2xl font-black text-burgundy-900">أهلاً ${esc(user.full_name)}</h1>
          <div class="text-xs text-stone-500 mt-0.5"><span class="text-gold-600">★</span> ${Number(user.profile?.rating_avg || 5).toFixed(1)} • ${user.profile?.completed_jobs_count || 0} مهمة ${user.is_verified ? "• موثق" : "• قيد المراجعة"}</div>
        </div>
        <div class="flex gap-1.5">
          ${Object.entries(AVAIL_META)
            .map(
              ([k, v]) => `
            <button type="button" data-avail="${k}" class="avail-btn px-3 py-1.5 rounded-xl text-xs font-extrabold ${avail === k ? v.cls : "bg-white border border-cream-300 text-stone-600"}">${esc(v.label)}</button>`
            )
            .join("")}
        </div>
      </div>

      <!-- KPIs -->
      <div id="prov-kpis" class="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">${skeletonCards(4)}</div>

      <div class="glass-card rounded-2xl p-5 space-y-4">
        <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div class="flex gap-2">
            <button data-ptab="available" class="prov-tab px-4 py-2 rounded-xl text-xs sm:text-sm font-extrabold bg-burgundy-700 text-white">المتاحة</button>
            <button data-ptab="my_jobs" class="prov-tab px-4 py-2 rounded-xl text-xs sm:text-sm font-extrabold bg-cream-100 text-stone-700">مهامي</button>
          </div>
          <div class="flex gap-2">
            <select id="pf-category" class="rounded-xl border border-cream-300 px-3 py-2 text-xs bg-white">
              <option value="">كل الفئات</option>
              ${categories.map((c) => `<option value="${esc(c.slug)}">${esc(c.name_ar)}</option>`).join("")}
            </select>
            <select id="pf-status" class="rounded-xl border border-cream-300 px-3 py-2 text-xs bg-white">
              <option value="">كل الحالات</option>
              <option value="published">منشور</option>
              <option value="offers_received">به عروض</option>
              <option value="provider_assigned">تم التعيين</option>
              <option value="provider_on_the_way">في الطريق</option>
              <option value="in_progress">جاري التنفيذ</option>
              <option value="completed_by_provider">بانتظار التأكيد</option>
              <option value="confirmed_by_resident">مكتمل</option>
            </select>
          </div>
        </div>

        <div id="prov-requests-list" class="space-y-3.5">${skeletonCards(3)}</div>
      </div>
    </div>
  `;

  // Availability toggle
  container.querySelectorAll(".avail-btn").forEach((btn) => {
    btn.onclick = async () => {
      try {
        await apiFetch("/auth/profile", {
          method: "PUT",
          body: JSON.stringify({ availability_status: btn.dataset.avail }),
        });
        avail = btn.dataset.avail;
        showToast("تم تحديث حالة التواجد", AVAIL_META[avail].label, "success");
        await refreshUser();
        renderProviderDashboard(container, state, navigate, refreshUser);
      } catch (err) {
        showToast("تعذر التحديث", err.message, "error");
      }
    };
  });

  async function loadData() {
    const params = new URLSearchParams();
    if (filters.building_id) params.set("building_id", filters.building_id);
    if (filters.category_slug) params.set("category_slug", filters.category_slug);
    if (filters.urgency) params.set("urgency", filters.urgency);
    if (filters.status) params.set("status", filters.status);
    if (filters.tab === "my_jobs") params.set("mine_only", "true");

    const [allReqs, walletSum] = await Promise.all([
      apiFetch(`/requests?${params.toString()}`),
      apiFetch(`/wallet/summary${state.activeBuildingId ? `?building_id=${state.activeBuildingId}` : ""}`).catch(() => ({
        total_verified_earnings: 0,
        outstanding_receivables: 0,
      })),
    ]);

    const openQueue = allReqs.filter((r) => ["published", "offers_received"].includes(r.status));
    const myActive = allReqs.filter((r) => r.assigned_provider_id === user.id && !["confirmed_by_resident", "cancelled"].includes(r.status));
    const myDone = allReqs.filter((r) => r.assigned_provider_id === user.id && r.status === "confirmed_by_resident");

    const kpi = (label, v) => `<div class="glass-card rounded-xl p-4"><div class="text-xs text-stone-500">${label}</div><div class="text-2xl font-black text-burgundy-800 mt-1">${v}</div></div>`;
    container.querySelector("#prov-kpis").innerHTML =
      kpi("متاحة للعروض", openQueue.length) + kpi("جارية", myActive.length) + kpi("مكتملة", myDone.length) + kpi("أرباحي", formatCurrency(walletSum.total_verified_earnings || 0));

    const visibleList =
      filters.tab === "available"
        ? allReqs.filter((r) => ["published", "offers_received"].includes(r.status))
        : allReqs.filter((r) => r.assigned_provider_id === user.id);

    const listEl = container.querySelector("#prov-requests-list");
    if (!visibleList.length) {
      listEl.innerHTML = emptyState(
        "",
        filters.tab === "available" ? "لا توجد طلبات" : "لا توجد مهام",
        ""
      );
      return;
    }

    listEl.innerHTML = visibleList
      .map(
        (r) => `
      <div class="rounded-xl border ${r.urgency === "urgent" ? "border-rose-300" : "border-cream-300"} bg-white p-4 space-y-2">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-2 flex-wrap">
            <h3 class="font-black text-sm text-stone-900">${esc(r.title)}</h3>
            ${urgencyBadge(r.urgency)}
          </div>
          ${statusBadge(r.status)}
        </div>
        <div class="text-xs text-stone-500">${esc(r.building_name)} • ${esc(r.apartment_number)} • ${esc(r.resident_name)}${r.estimated_budget > 0 ? ` • ${formatCurrency(r.estimated_budget)}` : ""}</div>
        <div class="flex items-center gap-2 pt-1 text-xs">
          ${
            ["published", "offers_received"].includes(r.status)
              ? `<button data-offer-req="${r.id}" class="open-offer-btn px-4 py-2 rounded-xl burgundy-grad text-white font-extrabold">تقديم عرض</button>`
              : ""
          }
          <button data-view-req="${r.id}" class="view-req-btn px-4 py-2 rounded-xl bg-cream-200 hover:bg-cream-300 text-stone-900 font-bold">التفاصيل</button>
        </div>
      </div>`
      )
      .join("");

    listEl.querySelectorAll(".view-req-btn").forEach((b) => {
      b.onclick = () => navigate(`request:${b.dataset.viewReq}`);
    });
    listEl.querySelectorAll(".open-offer-btn").forEach((b) => {
      b.onclick = () => openOfferModal(Number(b.dataset.offerReq));
    });
  }

  function openOfferModal(requestId) {
    const modal = document.getElementById("modal-root");
    modal.classList.remove("hidden");
    modal.innerHTML = `
      <div class="bg-white rounded-2xl max-w-lg w-full p-6 border border-cream-300 space-y-4">
        <div class="flex items-center justify-between border-b border-cream-200 pb-3">
          <h3 class="text-lg font-black text-burgundy-900">تقديم عرض</h3>
          <button id="close-offer-modal" type="button" class="text-stone-400 hover:text-stone-700 font-bold">✕</button>
        </div>
        <form id="submit-offer-form" class="space-y-3 text-xs sm:text-sm">
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-bold text-stone-700 mb-1">الأجرة (ج.م)</label>
              <input id="of-fee" type="number" min="0" step="1" required value="50" class="w-full rounded-xl border border-cream-300 px-3 py-2 font-bold" />
            </div>
            <div>
              <label class="block text-xs font-bold text-stone-700 mb-1">المشتريات (ج.م)</label>
              <input id="of-items" type="number" min="0" step="1" value="0" class="w-full rounded-xl border border-cream-300 px-3 py-2 font-bold" />
            </div>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-bold text-stone-700 mb-1">الوصول (دقائق)</label>
              <input id="of-mins" type="number" min="1" required value="25" class="w-full rounded-xl border border-cream-300 px-3 py-2" />
            </div>
          </div>
          <div>
            <label class="block text-xs font-bold text-stone-700 mb-1">ملاحظات</label>
            <textarea id="of-notes" rows="2" placeholder="اختياري" class="w-full rounded-xl border border-cream-300 px-3 py-2"></textarea>
          </div>
          <button type="submit" class="w-full py-3 rounded-xl burgundy-grad text-white font-extrabold">إرسال العرض</button>
        </form>
      </div>
    `;
    modal.querySelector("#close-offer-modal").onclick = () => {
      modal.classList.add("hidden");
      modal.innerHTML = "";
    };
    modal.querySelector("#submit-offer-form").onsubmit = async (e) => {
      e.preventDefault();
      const fee = Number(modal.querySelector("#of-fee").value || 0);
      const itemsCost = Number(modal.querySelector("#of-items").value || 0);
      try {
        await apiFetch(`/requests/${requestId}/offers`, {
          method: "POST",
          body: JSON.stringify({
            service_fee: fee,
            estimated_items_cost: itemsCost,
            estimated_arrival_minutes: Number(modal.querySelector("#of-mins").value || 30),
            availability_note: "متاح الآن",
            notes: modal.querySelector("#of-notes").value,
            cost_breakdown: [
              { label: "أجرة الخدمة", amount: fee },
              ...(itemsCost > 0 ? [{ label: "تقدير المشتريات/القطع", amount: itemsCost }] : []),
            ],
          }),
        });
        modal.classList.add("hidden");
        modal.innerHTML = "";
        showToast("تم إرسال العرض", "", "success");
        loadData();
      } catch (err) {
        showToast("تعذر إرسال العرض", err.message, "error");
      }
    };
  }

  // Filter events
  container.querySelectorAll(".prov-tab").forEach((b) => {
    b.onclick = () => {
      filters.tab = b.dataset.ptab;
      container.querySelectorAll(".prov-tab").forEach((x) => {
        x.className = "prov-tab px-4 py-2 rounded-xl text-xs sm:text-sm font-extrabold bg-cream-100 text-stone-700";
      });
      b.className = "prov-tab px-4 py-2 rounded-xl text-xs sm:text-sm font-extrabold bg-burgundy-700 text-white";
      loadData();
    };
  });
  ["category", "status"].forEach((k) => {
    const mapKey = k === "building" ? "building_id" : k === "category" ? "category_slug" : k;
    container.querySelector(`#pf-${k}`).onchange = (e) => {
      filters[mapKey] = e.target.value;
      loadData();
    };
  });

  loadData();
}
