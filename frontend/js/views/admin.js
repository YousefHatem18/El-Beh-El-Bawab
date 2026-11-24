import { apiFetch } from "../api.js";
import { ROLE_LABELS, emptyState, esc, formatCurrency, formatDateTime, showToast, skeletonCards } from "../ui.js";

export async function renderAdminDashboard(container, state, navigate) {
  const { user, activeBuildingId } = state;
  const isSuper = user.role === "super_admin";
  let activeTab = isSuper ? "overview" : "building_mgmt";

  container.innerHTML = `<div class="space-y-4">${skeletonCards(3)}</div>`;

  async function load() {
    try {
      const bStats = activeBuildingId ? await apiFetch(`/admin/building/${activeBuildingId}/stats`) : null;
      const bDetails = activeBuildingId ? await apiFetch(`/buildings/${activeBuildingId}/details`) : null;
      const bDirectory = activeBuildingId ? await apiFetch(`/buildings/${activeBuildingId}/directory`) : [];
      const bReports = await apiFetch(`/admin/reports${!isSuper && activeBuildingId ? `?building_id=${activeBuildingId}` : ""}`);

      let superData = null;
      if (isSuper) {
        const [overview, buildings, users, logs] = await Promise.all([
          apiFetch("/admin/overview"),
          apiFetch("/admin/buildings"),
          apiFetch("/admin/users"),
          apiFetch("/admin/audit-logs?limit=25"),
        ]);
        superData = { overview, buildings, users, logs };
      }

      container.innerHTML = `
        <div class="space-y-6">
          <div class="burgundy-grad text-white rounded-3xl p-6 shadow-lg flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <div class="text-xs font-black text-gold-300">${isSuper ? "👑 لوحة تحكم مدير المنصة (Super Admin)" : "🏢 لوحة إدارة العمارة (Building Admin)"}</div>
              <h1 class="text-2xl font-black mt-1">${esc(user.full_name)}</h1>
            </div>
            <div class="flex flex-wrap gap-2 text-xs font-extrabold">
              ${isSuper ? `<button data-atab="overview" class="adm-tab px-3.5 py-2 rounded-xl ${activeTab === "overview" ? "gold-shimmer text-burgundy-900" : "bg-white/10 text-white"}">📊 المنصة</button>` : ""}
              ${isSuper ? `<button data-atab="buildings" class="adm-tab px-3.5 py-2 rounded-xl ${activeTab === "buildings" ? "gold-shimmer text-burgundy-900" : "bg-white/10 text-white"}">🏢 العمارات والاشتراكات</button>` : ""}
              ${isSuper ? `<button data-atab="users" class="adm-tab px-3.5 py-2 rounded-xl ${activeTab === "users" ? "gold-shimmer text-burgundy-900" : "bg-white/10 text-white"}">👥 المستخدمون</button>` : ""}
              ${activeBuildingId ? `<button data-atab="building_mgmt" class="adm-tab px-3.5 py-2 rounded-xl ${activeTab === "building_mgmt" ? "gold-shimmer text-burgundy-900" : "bg-white/10 text-white"}">🔑 إدارة العمارة</button>` : ""}
              <button data-atab="reports" class="adm-tab px-3.5 py-2 rounded-xl ${activeTab === "reports" ? "gold-shimmer text-burgundy-900" : "bg-white/10 text-white"}">⚠️ البلاغات (${bReports.length})</button>
              ${isSuper ? `<button data-atab="logs" class="adm-tab px-3.5 py-2 rounded-xl ${activeTab === "logs" ? "gold-shimmer text-burgundy-900" : "bg-white/10 text-white"}">📜 سجل التدقيق</button>` : ""}
            </div>
          </div>

          <div id="admin-tab-body"></div>
        </div>
      `;

      container.querySelectorAll(".adm-tab").forEach((b) => {
        b.onclick = () => {
          activeTab = b.dataset.atab;
          load();
        };
      });

      const body = container.querySelector("#admin-tab-body");
      if (activeTab === "overview" && superData) renderOverview(body, superData);
      else if (activeTab === "buildings" && superData) renderBuildingsTab(body, superData);
      else if (activeTab === "users" && superData) renderUsersTab(body, superData);
      else if (activeTab === "logs" && superData) renderLogsTab(body, superData);
      else if (activeTab === "reports") renderReportsTab(body, bReports);
      else renderBuildingMgmt(body, bDetails, bStats, bDirectory);
    } catch (err) {
      container.innerHTML = emptyState("⚠️", "تعذر تحميل لوحة الإدارة", err.message);
    }
  }

  function renderOverview(el, { overview }) {
    el.innerHTML = `
      <div class="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div class="glass-card rounded-2xl p-4"><div class="text-xs text-stone-500 font-bold">إجمالي العمارات</div><div class="text-2xl font-black text-burgundy-900 mt-1">${overview.total_buildings}</div></div>
        <div class="glass-card rounded-2xl p-4"><div class="text-xs text-stone-500 font-bold">إجمالي المستخدمين</div><div class="text-2xl font-black text-stone-900 mt-1">${overview.total_users}</div></div>
        <div class="glass-card rounded-2xl p-4"><div class="text-xs text-stone-500 font-bold">مقدمو خدمة بانتظار التوثيق</div><div class="text-2xl font-black text-amber-700 mt-1">${overview.unverified_providers}</div></div>
        <div class="glass-card rounded-2xl p-4 bg-gold-100/35 border-gold-400"><div class="text-xs text-gold-700 font-bold">إجمالي المدفوعات الموثقة</div><div class="text-2xl font-black text-burgundy-900 mt-1">${formatCurrency(overview.total_gmv)}</div></div>
        <div class="glass-card rounded-2xl p-4"><div class="text-xs text-stone-500 font-bold">إجمالي الطلبات</div><div class="text-2xl font-black text-stone-900 mt-1">${overview.total_requests}</div></div>
        <div class="glass-card rounded-2xl p-4"><div class="text-xs text-stone-500 font-bold">الطلبات المكتملة</div><div class="text-2xl font-black text-emerald-700 mt-1">${overview.completed_requests}</div></div>
        <div class="glass-card rounded-2xl p-4"><div class="text-xs text-stone-500 font-bold">بلاغات ونزاعات مفتوحة</div><div class="text-2xl font-black text-rose-700 mt-1">${overview.open_reports}</div></div>
      </div>
    `;
  }

  function renderBuildingsTab(el, { buildings }) {
    el.innerHTML = `
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form id="adm-new-bld" class="lg:col-span-4 glass-card rounded-3xl p-5 space-y-3 text-xs h-fit">
          <h3 class="font-black text-sm text-burgundy-900">➕ إضافة عمارة / كمبوند جديد</h3>
          <input id="nb-name" type="text" required placeholder="اسم العمارة أو الكمبوند" class="w-full rounded-xl border border-cream-300 px-3 py-2" />
          <input id="nb-addr" type="text" required placeholder="العنوان" class="w-full rounded-xl border border-cream-300 px-3 py-2" />
          <div class="grid grid-cols-2 gap-2">
            <input id="nb-city" type="text" value="القاهرة" placeholder="المدينة" class="rounded-xl border border-cream-300 px-3 py-2" />
            <input id="nb-code" type="text" placeholder="كود دعوة (اختياري)" class="rounded-xl border border-cream-300 px-3 py-2 uppercase font-mono" />
          </div>
          <button type="submit" class="w-full py-2.5 rounded-xl burgundy-grad text-white font-extrabold">إنشاء العمارة</button>
        </form>

        <div class="lg:col-span-8 space-y-3">
          ${buildings
            .map(
              (b) => `
            <div class="glass-card rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs">
              <div>
                <div class="flex items-center gap-2">
                  <strong class="text-sm text-burgundy-900">${esc(b.name)}</strong>
                  <span class="bg-gold-100 text-gold-700 border border-gold-300 px-2 py-0.5 rounded-full font-mono font-bold">${esc(b.invite_code)}</span>
                </div>
                <div class="text-stone-500 mt-0.5">${esc(b.address)} • السكان: ${b.residents_count} • مقدمو الخدمة: ${b.providers_count} • الطلبات: ${b.requests_count}</div>
                <div class="text-burgundy-700 font-bold mt-1">الباقة: ${esc(b.plan_name_ar || b.plan_code || "مجانية")} (${formatCurrency(b.monthly_price_egp || 0)}/شهر)</div>
              </div>
              <select data-sub-bld="${b.id}" class="sub-plan-sel rounded-xl border border-cream-300 px-3 py-1.5 bg-white font-bold">
                <option value="free" ${b.plan_code === "free" ? "selected" : ""}>Free (50 ساكن)</option>
                <option value="pro" ${b.plan_code === "pro" ? "selected" : ""}>Pro (100 ساكن - 499 ج.م)</option>
                <option value="enterprise" ${b.plan_code === "enterprise" ? "selected" : ""}>Enterprise (500 ساكن - 1499 ج.م)</option>
              </select>
            </div>`
            )
            .join("")}
        </div>
      </div>
    `;

    el.querySelector("#adm-new-bld").onsubmit = async (e) => {
      e.preventDefault();
      try {
        await apiFetch("/admin/buildings", {
          method: "POST",
          body: JSON.stringify({
            name: el.querySelector("#nb-name").value,
            address: el.querySelector("#nb-addr").value,
            city: el.querySelector("#nb-city").value,
            invite_code: el.querySelector("#nb-code").value || null,
          }),
        });
        showToast("تم إنشاء العمارة بنجاح 🏢", "", "success");
        load();
      } catch (err) {
        showToast("خطأ", err.message, "error");
      }
    };

    el.querySelectorAll(".sub-plan-sel").forEach((sel) => {
      sel.onchange = async () => {
        const plan = sel.value;
        const cfg = {
          free: { max_residents: 50, max_providers: 10, monthly_price_egp: 0 },
          pro: { max_residents: 100, max_providers: 20, monthly_price_egp: 499 },
          enterprise: { max_residents: 500, max_providers: 100, monthly_price_egp: 1499 },
        }[plan];
        await apiFetch(`/admin/subscriptions/${sel.dataset.subBld}`, {
          method: "PUT",
          body: JSON.stringify({ plan_code: plan, ...cfg, status: "active" }),
        });
        showToast("تم تحديث باقة الاشتراك ✅", "", "success");
        load();
      };
    });
  }

  function renderUsersTab(el, { users }) {
    el.innerHTML = `
      <div class="glass-card rounded-3xl p-5 space-y-3">
        <h3 class="font-black text-base text-burgundy-900">👥 إدارة المستخدمين والتوثيق والإيقاف</h3>
        <div class="space-y-2.5">
          ${users
            .map(
              (u) => `
            <div class="p-3.5 rounded-2xl bg-cream-50 border border-cream-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs">
              <div>
                <div class="flex items-center gap-2 flex-wrap">
                  <strong class="text-sm text-stone-900">${esc(u.full_name)}</strong>
                  <span class="px-2 py-0.5 rounded-full bg-white border border-cream-300 font-bold">${esc(ROLE_LABELS[u.role] || u.role)}</span>
                  ${u.is_verified ? `<span class="text-emerald-700 font-bold">✓ موثق</span>` : `<span class="text-amber-700 font-bold">⏳ غير موثق</span>`}
                  ${u.is_suspended ? `<span class="text-rose-700 font-black">🚫 موقوف</span>` : ""}
                </div>
                <div class="text-stone-500 mt-0.5">${esc(u.phone)} • ${esc(u.buildings_list || "—")}</div>
              </div>
              <div class="flex gap-2">
                <button data-ver="${u.id}" data-cur="${u.is_verified ? 1 : 0}" class="adm-ver px-3 py-1.5 rounded-xl bg-emerald-100 text-emerald-800 font-bold">${u.is_verified ? "إلغاء التوثيق" : "توثيق الحساب"}</button>
                ${
                  u.id !== user.id
                    ? `<button data-sus="${u.id}" data-cur="${u.is_suspended ? 1 : 0}" class="adm-sus px-3 py-1.5 rounded-xl bg-rose-100 text-rose-800 font-bold">${u.is_suspended ? "إلغاء الإيقاف" : "إيقاف الحساب"}</button>`
                    : ""
                }
              </div>
            </div>`
            )
            .join("")}
        </div>
      </div>
    `;
    el.querySelectorAll(".adm-ver").forEach((b) => {
      b.onclick = async () => {
        await apiFetch(`/admin/users/${b.dataset.ver}/verify?verified=${b.dataset.cur !== "1"}`, { method: "PATCH" });
        load();
      };
    });
    el.querySelectorAll(".adm-sus").forEach((b) => {
      b.onclick = async () => {
        await apiFetch(`/admin/users/${b.dataset.sus}/suspend?suspended=${b.dataset.cur !== "1"}`, { method: "PATCH" });
        load();
      };
    });
  }

  function renderBuildingMgmt(el, bDetails, bStats, bDirectory) {
    if (!bDetails) return;
    el.innerHTML = `
      <div class="space-y-5">
        ${
          bStats
            ? `<div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div class="glass-card rounded-2xl p-4"><div class="text-xs text-stone-500 font-bold">السكان المعتمدون</div><div class="text-2xl font-black text-burgundy-900 mt-1">${bStats.residents_count}</div></div>
                <div class="glass-card rounded-2xl p-4"><div class="text-xs text-stone-500 font-bold">مقدمو الخدمة</div><div class="text-2xl font-black text-stone-900 mt-1">${bStats.providers_count}</div></div>
                <div class="glass-card rounded-2xl p-4"><div class="text-xs text-stone-500 font-bold">طلبات نشطة</div><div class="text-2xl font-black text-amber-700 mt-1">${bStats.active_requests}</div></div>
                <div class="glass-card rounded-2xl p-4"><div class="text-xs text-stone-500 font-bold">مدفوعات العمارة</div><div class="text-2xl font-black text-emerald-700 mt-1">${formatCurrency(bStats.total_verified_payments)}</div></div>
              </div>`
            : ""
        }

        <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div class="lg:col-span-5 glass-card rounded-3xl p-5 space-y-4 text-xs">
            <div class="flex items-center justify-between">
              <h3 class="font-black text-sm text-burgundy-900">🔑 كود دعوة العمارة</h3>
              <button id="rotate-code-btn" class="px-3 py-1.5 rounded-xl bg-gold-200 text-burgundy-900 font-extrabold">توليد كود جديد</button>
            </div>
            <div class="bg-cream-50 border border-cream-300 rounded-2xl p-3 text-center font-mono text-lg font-black text-burgundy-900">${esc(bDetails.invite_code)}</div>
            <form id="bld-edit-form" class="space-y-2.5 pt-2 border-t border-cream-200">
              <input id="be-name" type="text" value="${esc(bDetails.name)}" class="w-full rounded-xl border border-cream-300 px-3 py-2 font-bold" />
              <input id="be-elev" type="text" value="${esc(bDetails.elevator_status)}" placeholder="حالة الأسانسير" class="w-full rounded-xl border border-cream-300 px-3 py-2" />
              <input id="be-pump" type="text" value="${esc(bDetails.water_pump_status)}" placeholder="حالة موتور المياه" class="w-full rounded-xl border border-cream-300 px-3 py-2" />
              <button type="submit" class="w-full py-2.5 rounded-xl burgundy-grad text-white font-extrabold">حفظ معلومات العمارة</button>
            </form>
          </div>

          <div class="lg:col-span-7 glass-card rounded-3xl p-5 space-y-3 text-xs">
            <h3 class="font-black text-sm text-burgundy-900">📋 أعضاء العمارة وطلبات الانضمام</h3>
            <div class="space-y-2 max-h-[360px] overflow-y-auto">
              ${bDirectory
                .map(
                  (m) => `
                <div class="p-3 rounded-2xl bg-cream-50 border border-cream-200 flex items-center justify-between gap-2">
                  <div>
                    <strong class="text-stone-900">${esc(m.full_name)}</strong>
                    <span class="text-stone-500">(${esc(ROLE_LABELS[m.role_in_building] || m.role_in_building)} • ${esc(m.apartment_number || "-")})</span>
                    <div class="text-[11px] font-bold mt-0.5">${esc(m.membership_status)}</div>
                  </div>
                  ${
                    m.id !== user.id
                      ? `<div class="flex gap-1.5">
                          <button data-muid="${m.id}" data-mst="approved" class="mem-act px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-800 font-bold">اعتماد</button>
                          <button data-muid="${m.id}" data-mst="suspended" class="mem-act px-2.5 py-1 rounded-lg bg-rose-100 text-rose-800 font-bold">إيقاف</button>
                        </div>`
                      : ""
                  }
                </div>`
                )
                .join("")}
            </div>
          </div>
        </div>
      </div>
    `;

    el.querySelector("#rotate-code-btn").onclick = async () => {
      const res = await apiFetch(`/buildings/${activeBuildingId}/rotate-invite-code`, { method: "POST" });
      showToast("تم إصدار كود دعوة جديد", res.invite_code, "success");
      load();
    };
    el.querySelector("#bld-edit-form").onsubmit = async (e) => {
      e.preventDefault();
      await apiFetch(`/buildings/${activeBuildingId}`, {
        method: "PUT",
        body: JSON.stringify({
          name: el.querySelector("#be-name").value,
          elevator_status: el.querySelector("#be-elev").value,
          water_pump_status: el.querySelector("#be-pump").value,
        }),
      });
      showToast("تم تحديث بيانات العمارة ✅", "", "success");
      load();
    };
    el.querySelectorAll(".mem-act").forEach((b) => {
      b.onclick = async () => {
        await apiFetch(`/buildings/${activeBuildingId}/memberships/${b.dataset.muid}?new_status=${b.dataset.mst}`, { method: "PATCH" });
        showToast("تم تحديث حالة العضوية", "", "success");
        load();
      };
    });
  }

  function renderReportsTab(el, reports) {
    el.innerHTML = reports.length
      ? `<div class="space-y-3">
          ${reports
            .map(
              (r) => `
            <div class="glass-card rounded-2xl p-4 space-y-2 text-xs">
              <div class="flex items-center justify-between">
                <strong class="text-sm text-burgundy-900">${esc(r.subject)}</strong>
                <span class="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 font-bold">${esc(r.status)}</span>
              </div>
              <p class="text-stone-700">${esc(r.details)}</p>
              <div class="text-stone-400">بواسطة: ${esc(r.reporter_name)} • ${esc(r.building_name || "")} • ${formatDateTime(r.created_at)}</div>
              ${
                r.status !== "resolved"
                  ? `<div class="flex gap-2 pt-1">
                      <button data-rid="${r.id}" data-rst="resolved" class="rep-res px-3 py-1.5 rounded-xl bg-emerald-700 text-white font-bold">تم الحل ✅</button>
                      <button data-rid="${r.id}" data-rst="dismissed" class="rep-res px-3 py-1.5 rounded-xl bg-stone-200 text-stone-700 font-bold">إغلاق</button>
                    </div>`
                  : `<div class="text-emerald-800 font-bold">الحل: ${esc(r.resolution_note)}</div>`
              }
            </div>`
            )
            .join("")}
        </div>`
      : emptyState("✅", "لا توجد بلاغات أو نزاعات مفتوحة");

    el.querySelectorAll(".rep-res").forEach((b) => {
      b.onclick = async () => {
        const note = window.prompt("أدخل ملاحظة الحل/القرار:") || "تمت المراجعة واتخاذ اللازم";
        await apiFetch(`/admin/reports/${b.dataset.rid}`, {
          method: "PATCH",
          body: JSON.stringify({ status: b.dataset.rst, resolution_note: note }),
        });
        showToast("تم تحديث البلاغ ✅", "", "success");
        load();
      };
    });
  }

  function renderLogsTab(el, { logs }) {
    el.innerHTML = `
      <div class="glass-card rounded-3xl p-5 space-y-2 text-xs">
        <h3 class="font-black text-sm text-burgundy-900 mb-3">📜 سجل تدقيق العمليات الحساسة</h3>
        ${logs
          .map(
            (l) => `
          <div class="p-2.5 rounded-xl bg-cream-50 border border-cream-200 flex items-center justify-between gap-2">
            <div><strong>${esc(l.action)}</strong> • ${esc(l.actor_name || "النظام")} • ${esc(l.building_name || "المنصة")}</div>
            <div class="text-stone-400">${formatDateTime(l.created_at)}</div>
          </div>`
          )
          .join("")}
      </div>
    `;
  }

  load();
}
