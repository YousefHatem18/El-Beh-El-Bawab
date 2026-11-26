import { apiFetch } from "../api.js";
import { emptyState, esc, formatDateTime, showConfirmDialog, showToast, skeletonCards } from "../ui.js";

export async function renderBuildingHub(container, state, navigate) {
  const { user, activeBuildingId } = state;
  if (!activeBuildingId) {
    container.innerHTML = emptyState("", "لا توجد عمارة محددة", "انضم إلى عمارة من خلال ملفك الشخصي باستخدام كود الدعوة.");
    return;
  }
  container.innerHTML = `<div class="space-y-4">${skeletonCards(3)}</div>`;

  const canManageAnn = ["super_admin", "building_admin", "provider"].includes(user.role);

  async function load() {
    try {
      const [building, announcements, directory] = await Promise.all([
        apiFetch(`/buildings/${activeBuildingId}/details`),
        apiFetch(`/buildings/${activeBuildingId}/announcements`),
        apiFetch(`/buildings/${activeBuildingId}/directory`),
      ]);

      const favIds = new Set(user.profile?.favorite_provider_ids || []);
      const providers = directory.filter((m) => m.role_in_building === "provider");
      const residents = directory.filter((m) => m.role_in_building !== "provider");

      container.innerHTML = `
        <div class="space-y-6">
          <!-- Building Info Header -->
          <div class="burgundy-grad text-white rounded-3xl p-6 shadow-lg flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div class="space-y-1.5">
              <div class="flex items-center gap-2 flex-wrap">
                <h1 class="text-xl sm:text-2xl font-black">${esc(building.name)}</h1>
                <span class="bg-gold-500 text-burgundy-900 text-xs font-black px-3 py-0.5 rounded-full font-mono">${esc(building.invite_code)}</span>
              </div>
              <p class="text-xs sm:text-sm text-cream-200">${esc(building.address)} • ${esc(building.city)} (${building.floors_count} طابق • ${building.units_count} وحدة)</p>
            </div>
            <div class="grid grid-cols-2 gap-3 text-xs">
              <div class="bg-white/10 rounded-2xl px-4 py-2.5">
                <div class="text-gold-200 font-bold">الأسانسير</div>
                <div class="font-extrabold mt-0.5">${esc(building.elevator_status)}</div>
              </div>
              <div class="bg-white/10 rounded-2xl px-4 py-2.5">
                <div class="text-gold-200 font-bold">موتور المياه</div>
                <div class="font-extrabold mt-0.5">${esc(building.water_pump_status)}</div>
              </div>
            </div>
          </div>

          <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <!-- Announcements -->
            <div class="lg:col-span-6 space-y-4">
              <h2 class="text-lg font-black text-burgundy-900">لوحة إعلانات العمارة</h2>

              ${
                canManageAnn
                  ? `<form id="new-ann-form" class="glass-card rounded-3xl p-5 space-y-3 text-xs">
                      <div class="font-extrabold text-burgundy-900">نشر إعلان جديد لسكان العمارة</div>
                      <input id="ann-title" type="text" required placeholder="عنوان الإعلان" class="w-full rounded-xl border border-cream-300 px-3 py-2" />
                      <textarea id="ann-content" rows="2" required placeholder="تفاصيل التنبيه..." class="w-full rounded-xl border border-cream-300 px-3 py-2"></textarea>
                      <div class="flex items-center justify-between gap-2">
                        <select id="ann-prio" class="rounded-xl border border-cream-300 px-3 py-2 bg-white">
                          <option value="normal">عادي</option>
                          <option value="important">مهم</option>
                          <option value="urgent">عاجل</option>
                        </select>
                        <label class="flex items-center gap-1.5 font-bold cursor-pointer">
                          <input id="ann-pin" type="checkbox" />
                          <span>تثبيت في الأعلى</span>
                        </label>
                        <button type="submit" class="px-4 py-2 rounded-xl burgundy-grad text-white font-extrabold">نشر الإعلان</button>
                      </div>
                    </form>`
                  : ""
              }

              <div class="space-y-3">
                ${
                  announcements.length
                    ? announcements
                        .map(
                          (a) => `
                        <div class="glass-card rounded-2xl p-4 ${a.is_pinned ? "border-gold-400 bg-gold-100/25" : ""} space-y-2 text-xs">
                          <div class="flex items-start justify-between gap-2">
                            <div class="font-black text-sm text-burgundy-900">${a.is_pinned ? '<span class="text-gold-700" aria-label="مثبت">◆</span> ' : ""}${esc(a.title)}</div>
                            <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${a.priority === "urgent" ? "bg-rose-100 text-rose-800" : "bg-cream-200 text-stone-700"}">${esc(a.priority)}</span>
                          </div>
                          <p class="text-stone-700 leading-relaxed">${esc(a.content)}</p>
                          <div class="flex items-center justify-between pt-2 border-t border-cream-200 text-[11px] text-stone-500">
                            <span>بواسطة: ${esc(a.author_name)} • ${formatDateTime(a.created_at)}</span>
                            ${
                              canManageAnn && (a.author_id === user.id || user.role !== "provider")
                                ? `<div class="flex gap-2">
                                    <button data-pin="${a.id}" data-cur="${a.is_pinned ? 1 : 0}" class="pin-ann text-gold-700 font-bold hover:underline">${a.is_pinned ? "إلغاء التثبيت" : "تثبيت"}</button>
                                    <button data-del="${a.id}" class="del-ann text-rose-700 font-bold hover:underline">حذف</button>
                                  </div>`
                                : ""
                            }
                          </div>
                        </div>`
                        )
                        .join("")
                    : emptyState("", "لا توجد إعلانات حالياً")
                }
              </div>
            </div>

            <!-- Directory -->
            <div class="lg:col-span-6 space-y-5">
              <div class="glass-card rounded-3xl p-5 space-y-3">
                <h2 class="text-base font-black text-burgundy-900">البوابون ومقدمو الخدمات بالعمارة (${providers.length})</h2>
                <div class="space-y-2.5">
                  ${
                    providers.length
                      ? providers
                          .map(
                            (p) => `
                          <div class="p-3.5 rounded-2xl bg-cream-50 border border-cream-300 flex items-center justify-between gap-3 text-xs">
                            <div>
                              <div class="flex items-center gap-1.5">
                                <strong class="text-sm text-burgundy-900">${esc(p.full_name)}</strong>
                                ${p.is_verified ? `<span class="text-[10px] bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full font-bold">✓ موثق</span>` : ""}
                              </div>
                              <div class="text-stone-500 mt-0.5"><span class="text-gold-600">★</span> ${Number(p.rating_avg || 5).toFixed(1)} • ${p.completed_jobs_count || 0} عمل مكتمل • ${esc(p.availability_status || "available")}</div>
                              ${p.bio_experience ? `<div class="text-stone-600 mt-1 line-clamp-1">${esc(p.bio_experience)}</div>` : ""}
                            </div>
                            <div class="flex items-center gap-1.5 shrink-0">
                              ${
                                user.role === "resident"
                                  ? `<button data-fav="${p.id}" class="fav-btn px-2.5 py-1.5 rounded-xl border ${favIds.has(p.id) ? "bg-gold-200 border-gold-400 text-burgundy-900" : "bg-white border-cream-300 text-stone-600"} font-bold">${favIds.has(p.id) ? "★ مفضل" : "☆ تفضيل"}</button>`
                                  : ""
                              }
                              <button data-pid="${p.id}" class="prov-prof-btn px-3 py-1.5 rounded-xl burgundy-grad text-white font-bold">الملف</button>
                            </div>
                          </div>`
                          )
                          .join("")
                      : `<div class="text-xs text-stone-400">لا يوجد مقدمو خدمات معتمدون بعد</div>`
                  }
                </div>
              </div>

              <div class="glass-card rounded-3xl p-5 space-y-3">
                <h2 class="text-base font-black text-burgundy-900">دليل السكان المصرح به (${residents.length})</h2>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  ${residents
                    .map(
                      (r) => `
                    <div class="p-3 rounded-2xl bg-cream-50 border border-cream-200 text-xs">
                      <div class="font-extrabold text-stone-900">${esc(r.full_name)}</div>
                      <div class="text-stone-500 mt-0.5">${esc(r.apartment_number || "-")} • الدور ${esc(r.floor_number ?? "-")}</div>
                      <div class="text-burgundy-700 font-mono mt-1" dir="ltr">${esc(r.phone)}</div>
                    </div>`
                    )
                    .join("")}
                </div>
              </div>
            </div>
          </div>
        </div>
      `;

      const annForm = container.querySelector("#new-ann-form");
      if (annForm) {
        annForm.onsubmit = async (e) => {
          e.preventDefault();
          try {
            await apiFetch(`/buildings/${activeBuildingId}/announcements`, {
              method: "POST",
              body: JSON.stringify({
                title: annForm.querySelector("#ann-title").value,
                content: annForm.querySelector("#ann-content").value,
                priority: annForm.querySelector("#ann-prio").value,
                is_pinned: annForm.querySelector("#ann-pin").checked,
              }),
            });
            showToast("تم نشر الإعلان لكل سكان العمارة", "", "success");
            load();
          } catch (err) {
            showToast("خطأ", err.message, "error");
          }
        };
      }

      container.querySelectorAll(".pin-ann").forEach((b) => {
        b.onclick = async () => {
          await apiFetch(`/buildings/${activeBuildingId}/announcements/${b.dataset.pin}`, {
            method: "PATCH",
            body: JSON.stringify({ is_pinned: b.dataset.cur !== "1" }),
          });
          load();
        };
      });

      container.querySelectorAll(".del-ann").forEach((b) => {
        b.onclick = async () => {
          const ok = await showConfirmDialog({ title: "حذف الإعلان", message: "هل تريد حذف هذا الإعلان؟", danger: true });
          if (!ok) return;
          await apiFetch(`/buildings/${activeBuildingId}/announcements/${b.dataset.del}`, { method: "DELETE" });
          load();
        };
      });

      container.querySelectorAll(".fav-btn").forEach((b) => {
        b.onclick = async () => {
          const res = await apiFetch(`/auth/favorites/${b.dataset.fav}`, { method: "POST" });
          state.user.profile.favorite_provider_ids = res.favorite_provider_ids;
          showToast(res.added ? "تمت الإضافة للمفضلين ★" : "تمت الإزالة من المفضلين", "", "info");
          load();
        };
      });

      container.querySelectorAll(".prov-prof-btn").forEach((b) => {
        b.onclick = () => navigate(`provider-profile:${b.dataset.pid}`);
      });
    } catch (err) {
      container.innerHTML = emptyState("", "تعذر تحميل بيانات العمارة", err.message);
    }
  }

  load();
}
