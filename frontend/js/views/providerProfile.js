import { apiFetch } from "../api.js";
import { emptyState, esc, formatDateTime, showToast, skeletonCards } from "../ui.js";

export async function renderProviderProfile(container, state, providerId, navigate) {
  container.innerHTML = `<div class="space-y-4">${skeletonCards(2)}</div>`;

  try {
    const prov = await apiFetch(`/reviews/provider/${providerId}`);
    container.innerHTML = `
      <div class="space-y-6">
        <button id="back-bld-btn" class="text-xs sm:text-sm font-extrabold text-burgundy-800 hover:underline">← العودة لدليل العمارة</button>

        <div class="burgundy-grad text-white rounded-3xl p-6 sm:p-8 shadow-lg flex flex-col sm:flex-row sm:items-center sm:justify-between gap-5">
          <div class="flex items-center gap-4">
            <div class="w-16 h-16 rounded-2xl bg-gold-500 text-burgundy-900 flex items-center justify-center text-3xl font-black overflow-hidden">
              ${prov.avatar_url ? `<img src="${esc(prov.avatar_url)}" class="w-full h-full object-cover" alt="" />` : esc(prov.full_name?.charAt(0) || "")}
            </div>
            <div>
              <div class="flex items-center gap-2 flex-wrap">
                <h1 class="text-xl sm:text-2xl font-black">${esc(prov.full_name)}</h1>
                ${prov.is_verified ? `<span class="bg-emerald-500/20 border border-emerald-300/40 text-emerald-200 text-xs px-2.5 py-0.5 rounded-full font-bold">✓ مقدم خدمة موثق</span>` : ""}
              </div>
              <p class="text-xs sm:text-sm text-cream-200 mt-1">${esc(prov.bio_experience || "مقدم خدمات منزلية بالعمارة")}</p>
            </div>
          </div>
          <div class="grid grid-cols-3 gap-3 text-center bg-black/20 p-3 rounded-2xl border border-white/10 text-xs">
            <div><div class="text-xl font-black text-gold-400"><span>★</span> ${Number(prov.rating_avg || 5).toFixed(1)}</div><div class="text-cream-200">التقييم</div></div>
            <div><div class="text-xl font-black text-white">${prov.rating_count || 0}</div><div class="text-cream-200">مراجعة</div></div>
            <div><div class="text-xl font-black text-emerald-300">${prov.completed_jobs_count || 0}</div><div class="text-cream-200">عمل مكتمل</div></div>
          </div>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div class="lg:col-span-8 glass-card rounded-3xl p-5 space-y-4">
            <h2 class="font-black text-base text-burgundy-900">آراء وتقييمات السكان الموثقة</h2>
            <div class="space-y-3">
              ${
                prov.reviews?.length
                  ? prov.reviews
                      .map(
                        (r) => `
                      <div class="p-4 rounded-2xl bg-cream-50 border border-cream-200 space-y-1.5 text-xs">
                        <div class="flex items-center justify-between">
                          <strong class="text-sm text-stone-900">${esc(r.resident_name)}</strong>
                          <span class="text-gold-600 font-bold">${"★".repeat(r.rating)} (${r.rating}/5)</span>
                        </div>
                        <div class="text-burgundy-700 font-bold">الخدمة: ${esc(r.request_title)}</div>
                        <p class="text-stone-700">${esc(r.comment || "")}</p>
                        <div class="text-[10px] text-stone-400">${formatDateTime(r.created_at)}</div>
                      </div>`
                      )
                      .join("")
                  : emptyState("", "لا توجد تقييمات بعد", "تُضاف التقييمات فقط من السكان بعد إتمام الخدمة وتأكيدها.")
              }
            </div>
          </div>

          <div class="lg:col-span-4 space-y-4">
            <div class="glass-card rounded-3xl p-5 space-y-3 text-xs">
              <h3 class="font-black text-sm text-burgundy-900">الخدمات المقدمة</h3>
              <div class="flex flex-wrap gap-1.5">
                ${
                  prov.services_offered?.length
                    ? prov.services_offered.map((s) => `<span class="px-2.5 py-1 rounded-xl bg-burgundy-50 text-burgundy-800 font-bold border border-burgundy-200">${esc(s)}</span>`).join("")
                    : `<span class="text-stone-400">جميع خدمات العمارة الأساسية</span>`
                }
              </div>
            </div>

            <div class="glass-card rounded-3xl p-5 space-y-3 text-xs">
              <h3 class="font-black text-sm text-burgundy-900">الإبلاغ عن مشكلة</h3>
              <form id="prov-report-form" class="space-y-2.5">
                <input id="rep-subj" type="text" required placeholder="موضوع البلاغ" class="w-full rounded-xl border border-cream-300 px-3 py-2" />
                <textarea id="rep-det" rows="2" required placeholder="اشرح المشكلة للإدارة..." class="w-full rounded-xl border border-cream-300 px-3 py-2"></textarea>
                <button type="submit" class="w-full py-2 rounded-xl bg-rose-600 text-white font-bold">إرسال بلاغ للإدارة</button>
              </form>
            </div>
          </div>
        </div>
      </div>
    `;

    container.querySelector("#back-bld-btn").onclick = () => navigate("building");
    container.querySelector("#prov-report-form").onsubmit = async (e) => {
      e.preventDefault();
      try {
        await apiFetch("/reviews/reports", {
          method: "POST",
          body: JSON.stringify({
            building_id: state.activeBuildingId,
            target_user_id: Number(providerId),
            report_type: "provider_issue",
            subject: container.querySelector("#rep-subj").value,
            details: container.querySelector("#rep-det").value,
          }),
        });
        showToast("تم إرسال البلاغ للإدارة", "", "success");
        e.target.reset();
      } catch (err) {
        showToast("خطأ", err.message, "error");
      }
    };
  } catch (err) {
    container.innerHTML = emptyState("", "تعذر تحميل ملف مقدم الخدمة", err.message);
  }
}
