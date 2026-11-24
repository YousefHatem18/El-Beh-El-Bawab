export function esc(val) {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function formatCurrency(num) {
  const n = Number(num || 0);
  return `${n.toLocaleString("en-US", { maximumFractionDigits: 2 })} ج.م`;
}

export function formatDateTime(ts) {
  if (!ts) return "الآن";
  try {
    const d = new Date(ts.replace(" ", "T") + (ts.includes("T") || ts.includes("Z") ? "" : "Z"));
    if (Number.isNaN(d.getTime())) return ts;
    return d.toLocaleString("ar-EG", { dateStyle: "medium", timeStyle: "short" });
  } catch {
    return ts;
  }
}

export function showToast(title, subtitle = "", type = "info") {
  const container = document.getElementById("toast-container");
  if (!container) return;
  const colors = {
    success: "bg-emerald-950 border-emerald-400/50 text-white",
    error: "bg-burgundy-900 border-rose-400/60 text-white",
    warning: "bg-amber-950 border-gold-400/60 text-white",
    info: "bg-burgundy-900 border-gold-500/60 text-white",
  };
  const icon = type === "success" ? "✅" : type === "error" ? "⚠️" : type === "warning" ? "🔔" : "🛎️";
  const toast = document.createElement("div");
  toast.className = `pointer-events-auto ${colors[type] || colors.info} border px-4 py-3 rounded-2xl shadow-xl flex items-start gap-3 transition-all`;
  toast.innerHTML = `
    <span class="text-lg shrink-0">${icon}</span>
    <div class="flex-1 min-w-0">
      <div class="text-xs font-extrabold text-gold-200">${esc(title)}</div>
      ${subtitle ? `<div class="text-xs text-cream-100/90 mt-0.5 leading-relaxed">${esc(subtitle)}</div>` : ""}
    </div>
  `;
  container.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = "0";
    setTimeout(() => toast.remove(), 250);
  }, 4200);
}

export function showConfirmDialog({ title, message, confirmLabel = "تأكيد", cancelLabel = "إلغاء", danger = false }) {
  return new Promise((resolve) => {
    const root = document.getElementById("modal-root");
    if (!root) return resolve(false);
    root.classList.remove("hidden");
    root.innerHTML = `
      <div class="bg-white rounded-3xl max-w-md w-full p-6 border border-cream-300 shadow-2xl space-y-4">
        <div class="flex items-center gap-3">
          <div class="w-11 h-11 rounded-2xl ${danger ? "bg-rose-100 text-rose-700" : "bg-burgundy-50 text-burgundy-700"} flex items-center justify-center text-xl">
            ${danger ? "⚠️" : "🛎️"}
          </div>
          <h3 class="text-lg font-black text-stone-900">${esc(title)}</h3>
        </div>
        <p class="text-sm text-stone-600 leading-relaxed">${esc(message)}</p>
        <div class="flex items-center gap-2 pt-2">
          <button id="dlg-confirm" type="button" class="flex-1 py-2.5 rounded-xl font-extrabold text-sm text-white ${danger ? "bg-rose-600 hover:bg-rose-700" : "bg-burgundy-700 hover:bg-burgundy-800"} transition">
            ${esc(confirmLabel)}
          </button>
          <button id="dlg-cancel" type="button" class="px-5 py-2.5 rounded-xl font-bold text-sm bg-cream-200 hover:bg-cream-300 text-stone-800 transition">
            ${esc(cancelLabel)}
          </button>
        </div>
      </div>
    `;
    const close = (ans) => {
      root.classList.add("hidden");
      root.innerHTML = "";
      resolve(ans);
    };
    root.querySelector("#dlg-confirm").onclick = () => close(true);
    root.querySelector("#dlg-cancel").onclick = () => close(false);
  });
}

export function skeletonCards(count = 3) {
  return Array.from({ length: count })
    .map(
      () => `
      <div class="bg-white rounded-2xl p-5 border border-cream-200 animate-pulse space-y-3">
        <div class="flex justify-between">
          <div class="h-4 bg-cream-200 rounded w-1/2"></div>
          <div class="h-5 bg-cream-200 rounded-full w-20"></div>
        </div>
        <div class="h-3 bg-cream-100 rounded w-5/6"></div>
        <div class="h-3 bg-cream-100 rounded w-2/3"></div>
      </div>`
    )
    .join("");
}

export function emptyState(icon, title, subtitle = "", actionHtml = "") {
  return `
    <div class="bg-white rounded-3xl border border-dashed border-cream-300 p-10 text-center space-y-2.5">
      <div class="text-4xl">${icon}</div>
      <div class="text-base font-extrabold text-stone-800">${esc(title)}</div>
      ${subtitle ? `<p class="text-xs sm:text-sm text-stone-500 max-w-md mx-auto">${esc(subtitle)}</p>` : ""}
      ${actionHtml ? `<div class="pt-2">${actionHtml}</div>` : ""}
    </div>
  `;
}

export const STATUS_META = {
  draft: { label: "مسودة", cls: "bg-stone-100 text-stone-700 border-stone-300" },
  published: { label: "منشور (بانتظار العروض)", cls: "bg-amber-50 text-amber-800 border-amber-300" },
  offers_received: { label: "تم استلام عروض", cls: "bg-gold-100 text-gold-700 border-gold-400" },
  offer_accepted: { label: "تم قبول العرض", cls: "bg-sky-50 text-sky-800 border-sky-300" },
  provider_assigned: { label: "تم تعيين مقدم الخدمة", cls: "bg-sky-100 text-sky-900 border-sky-300" },
  provider_on_the_way: { label: "مقدم الخدمة في الطريق", cls: "bg-indigo-100 text-indigo-800 border-indigo-300" },
  in_progress: { label: "جاري التنفيذ", cls: "bg-purple-100 text-purple-800 border-purple-300" },
  completed_by_provider: { label: "أُنهي (بانتظار تأكيد الساكن)", cls: "bg-teal-100 text-teal-800 border-teal-300" },
  confirmed_by_resident: { label: "مكتمل ومؤكد ✅", cls: "bg-emerald-100 text-emerald-800 border-emerald-300" },
  cancelled: { label: "ملغي", cls: "bg-rose-100 text-rose-800 border-rose-300" },
  disputed: { label: "قيد النزاع ⚠️", cls: "bg-orange-100 text-orange-900 border-orange-400" },
};

export const URGENCY_META = {
  urgent: { label: "🔥 مستعجل", cls: "bg-rose-100 text-burgundy-800 border-rose-300" },
  scheduled: { label: "⏰ بموعد محدد", cls: "bg-gold-100 text-gold-700 border-gold-400" },
  normal: { label: "🟢 عادي", cls: "bg-emerald-50 text-emerald-800 border-emerald-200" },
};

export const PAYMENT_LABELS = {
  cash: "💵 كاش",
  instapay: "📲 إنستا باي (InstaPay)",
  wallet: "👛 المحفظة الرقمية",
};

export const ROLE_LABELS = {
  resident: "ساكن",
  provider: "بواب / مقدم خدمة",
  building_admin: "مدير عمارة",
  super_admin: "مدير المنصة",
};

export function statusBadge(status) {
  const m = STATUS_META[status] || { label: status, cls: "bg-stone-100 text-stone-700 border-stone-300" };
  return `<span class="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-extrabold border ${m.cls}">${esc(m.label)}</span>`;
}

export function urgencyBadge(urgency) {
  const m = URGENCY_META[urgency] || URGENCY_META.normal;
  return `<span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold border ${m.cls}">${esc(m.label)}</span>`;
}
