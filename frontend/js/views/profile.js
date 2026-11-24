import { apiFetch, uploadFile } from "../api.js";
import { ROLE_LABELS, esc, showToast } from "../ui.js";

export function renderProfile(container, state, refreshUser) {
  const { user, categories } = state;
  const prof = user.profile || {};
  const isProv = user.role === "provider";

  container.innerHTML = `
    <div class="max-w-4xl mx-auto space-y-6">
      <div class="glass-card rounded-3xl p-6 flex flex-col sm:flex-row sm:items-center gap-5">
        <div class="relative w-20 h-20 rounded-3xl burgundy-grad text-gold-300 flex items-center justify-center text-3xl font-black overflow-hidden shrink-0 border-2 border-gold-400">
          ${user.avatar_url ? `<img src="${esc(user.avatar_url)}" class="w-full h-full object-cover" alt="" />` : esc(user.full_name?.charAt(0) || "👤")}
        </div>
        <div class="flex-1 space-y-1">
          <div class="flex items-center gap-2 flex-wrap">
            <h1 class="text-xl font-black text-burgundy-900">${esc(user.full_name)}</h1>
            <span class="px-2.5 py-0.5 rounded-full text-xs font-bold bg-burgundy-50 text-burgundy-800 border border-burgundy-200">${esc(ROLE_LABELS[user.role] || user.role)}</span>
            ${user.is_verified ? `<span class="text-xs font-bold text-emerald-700">✓ حساب موثق</span>` : ""}
          </div>
          <div class="text-xs text-stone-500">${esc(user.phone)} • ${esc(user.email || "لا يوجد بريد إلكتروني")}</div>
          <label class="inline-block mt-2 cursor-pointer text-xs font-extrabold text-burgundy-700 hover:underline">
            📷 تغيير الصورة الشخصية
            <input id="avatar-upload-inp" type="file" accept="image/*" class="hidden" />
          </label>
        </div>
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form id="profile-edit-form" class="lg:col-span-7 glass-card rounded-3xl p-6 space-y-4 text-xs sm:text-sm">
          <h2 class="font-black text-base text-burgundy-900">✏️ تعديل البيانات الشخصية</h2>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-bold text-stone-700 mb-1">الاسم بالكامل</label>
              <input id="pr-name" type="text" required value="${esc(user.full_name)}" class="w-full rounded-xl border border-cream-300 px-3 py-2" />
            </div>
            <div>
              <label class="block text-xs font-bold text-stone-700 mb-1">البريد الإلكتروني</label>
              <input id="pr-email" type="email" value="${esc(user.email || "")}" class="w-full rounded-xl border border-cream-300 px-3 py-2" />
            </div>
          </div>

          ${
            !isProv
              ? `<div class="grid grid-cols-2 gap-3">
                  <div>
                    <label class="block text-xs font-bold text-stone-700 mb-1">رقم الشقة</label>
                    <input id="pr-apt" type="text" value="${esc(prof.apartment_number || "")}" class="w-full rounded-xl border border-cream-300 px-3 py-2" />
                  </div>
                  <div>
                    <label class="block text-xs font-bold text-stone-700 mb-1">الدور</label>
                    <input id="pr-floor" type="number" min="0" value="${Number(prof.floor_number ?? 0)}" class="w-full rounded-xl border border-cream-300 px-3 py-2" />
                  </div>
                </div>`
              : `<div class="space-y-3">
                  <div>
                    <label class="block text-xs font-bold text-stone-700 mb-1">النبذة والخبرة</label>
                    <textarea id="pr-bio" rows="2" class="w-full rounded-xl border border-cream-300 px-3 py-2">${esc(prof.bio_experience || "")}</textarea>
                  </div>
                  <div>
                    <label class="block text-xs font-bold text-stone-700 mb-1">الخدمات التي تقدمها</label>
                    <div class="grid grid-cols-2 gap-1.5 bg-cream-50 p-3 rounded-2xl border border-cream-200 max-h-40 overflow-y-auto text-xs">
                      ${categories
                        .map(
                          (c) => `
                        <label class="flex items-center gap-1.5 cursor-pointer">
                          <input type="checkbox" class="pr-srv-chk" value="${esc(c.slug)}" ${(prof.services_offered || []).includes(c.slug) ? "checked" : ""} />
                          <span>${esc(c.icon)} ${esc(c.name_ar)}</span>
                        </label>`
                        )
                        .join("")}
                    </div>
                  </div>
                </div>`
          }

          <button type="submit" class="w-full py-2.5 rounded-xl burgundy-grad text-white font-extrabold">حفظ التغييرات</button>
        </form>

        <!-- Join Additional Building -->
        <div class="lg:col-span-5 space-y-5">
          <div class="glass-card rounded-3xl p-6 space-y-3 text-xs">
            <h2 class="font-black text-base text-burgundy-900">🏢 عماراتك المنضم إليها</h2>
            <div class="space-y-2">
              ${(user.memberships || [])
                .map(
                  (m) => `
                <div class="p-3 rounded-xl bg-cream-50 border border-cream-200 flex items-center justify-between">
                  <div>
                    <div class="font-extrabold text-stone-900">${esc(m.building_name)}</div>
                    <div class="text-stone-500">${esc(m.invite_code)} • ${esc(m.status)}</div>
                  </div>
                  <span class="px-2 py-0.5 rounded-full bg-white border border-cream-300 font-bold">${esc(ROLE_LABELS[m.role_in_building] || m.role_in_building)}</span>
                </div>`
                )
                .join("")}
            </div>
            <form id="join-bld-form" class="pt-3 border-t border-cream-200 space-y-2">
              <div class="font-bold text-burgundy-900">انضم لعمارة أخرى بكود الدعوة:</div>
              <input id="jb-code" type="text" required placeholder="مثال: MAADI-20" class="w-full rounded-xl border border-cream-300 px-3 py-2 font-mono uppercase" />
              <button type="submit" class="w-full py-2 rounded-xl gold-shimmer text-burgundy-900 font-black">انضمام للعمارة</button>
            </form>
          </div>
        </div>
      </div>
    </div>
  `;

  container.querySelector("#avatar-upload-inp").onchange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const fd = new FormData();
      fd.append("file", file);
      await uploadFile("/auth/profile/avatar", fd);
      showToast("تم تحديث الصورة الشخصية ✅", "", "success");
      await refreshUser();
      renderProfile(container, state, refreshUser);
    } catch (err) {
      showToast("خطأ", err.message, "error");
    }
  };

  container.querySelector("#profile-edit-form").onsubmit = async (e) => {
    e.preventDefault();
    const payload = {
      full_name: container.querySelector("#pr-name").value,
      email: container.querySelector("#pr-email").value || null,
    };
    if (!isProv) {
      payload.apartment_number = container.querySelector("#pr-apt").value;
      payload.floor_number = Number(container.querySelector("#pr-floor").value || 0);
    } else {
      payload.bio_experience = container.querySelector("#pr-bio").value;
      payload.services_offered = Array.from(container.querySelectorAll(".pr-srv-chk:checked")).map((c) => c.value);
    }
    try {
      await apiFetch("/auth/profile", { method: "PUT", body: JSON.stringify(payload) });
      showToast("تم حفظ الملف الشخصي ✅", "", "success");
      await refreshUser();
      renderProfile(container, state, refreshUser);
    } catch (err) {
      showToast("خطأ", err.message, "error");
    }
  };

  container.querySelector("#join-bld-form").onsubmit = async (e) => {
    e.preventDefault();
    try {
      const res = await apiFetch("/auth/join-building", {
        method: "POST",
        body: JSON.stringify({ invite_code: container.querySelector("#jb-code").value }),
      });
      showToast("طلب الانضمام", res.message, "success");
      await refreshUser();
      renderProfile(container, state, refreshUser);
    } catch (err) {
      showToast("تعذر الانضمام", err.message, "error");
    }
  };
}
