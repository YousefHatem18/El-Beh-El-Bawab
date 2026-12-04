import { esc } from "../ui.js";

export function renderLanding(container, { categories = [], navigate }) {
  container.innerHTML = `
    <div class="min-h-screen flex flex-col bg-cream-100">
      <section class="burgundy-grad text-white">
        <div class="max-w-5xl mx-auto px-4 py-4 flex items-center justify-between gap-4">
          <div class="flex items-center gap-2.5">
            <img src="/assets/logo.svg" alt="البيه البواب" class="w-10 h-10 rounded-xl border border-gold-400/50" />
            <span class="text-lg font-black">البيه البواب</span>
          </div>
          <button data-nav="auth:login" class="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-sm font-bold">تسجيل الدخول</button>
        </div>
        <div class="max-w-3xl mx-auto px-4 py-16 sm:py-20 text-center space-y-6">
          <h1 class="text-3xl sm:text-4xl font-black leading-relaxed">محتاج حاجة للبيت؟ <span class="text-gold-400">اطلبها والبيه البواب يظبطهالك</span></h1>
          <button data-nav="auth:register" class="px-8 py-3.5 rounded-2xl gold-shimmer text-burgundy-900 font-black">ابدأ الآن</button>
        </div>
      </section>

      <section class="max-w-5xl mx-auto px-4 py-12 w-full">
        <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          ${categories
            .map((c) => `<div class="rounded-xl bg-white border border-cream-300 p-4 text-sm font-extrabold text-burgundy-900">${esc(c.name_ar)}</div>`)
            .join("")}
        </div>
      </section>
    </div>
  `;

  container.querySelectorAll("[data-nav]").forEach((btn) => {
    btn.addEventListener("click", () => navigate(btn.dataset.nav));
  });
}
